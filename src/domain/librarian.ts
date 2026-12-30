import { and, desc, eq, gte, inArray, isNotNull, isNull, lte, notInArray, or, sql } from "drizzle-orm";
import type { Db, DbLike } from "@/db";
import { bookChecks, challengeMembers, challenges, copies, editions, librarianRuns, readingStatus, readThroughs, works } from "@/db/schema";
import { LibrarianError, type Answer, type Draft, type Librarian, type Understood } from "@/sources/librarian";
import { category, FREE, notLookedAt, ownSquare, tidyRule } from "./bingo-categories";
import { CHECK_VERSION } from "./book-check";
import { fillCards, GRACE_DAYS } from "./challenges";
import { MAX_THEME } from "./challenges-titles";
import { todayUtc } from "./dates";
import { DomainError, invalid } from "./errors";
import { type ClaudeLimits, costMicros, startOfDayUtc } from "./usage";

/** Books asked about in one go: enough to share the instructions' cost, few enough to answer quickly. */
const BATCH = 12;
/** Book checks run by themselves, so they stop here and leave the rest of the day's budget to readers who are waiting. */
const CHECKS_SHARE = 0.75;
/** Cards and themes one reader can have worked out per day. */
export const ASKS_A_DAY = 15;

/** LIBRARIAN_DAILY_BUDGET_USD: dollars a day for book checks and drafted cards, apart from shelf snaps. "unlimited", or $2. */
export function librarianBudgetFromEnv(raw = process.env.LIBRARIAN_DAILY_BUDGET_USD): number | null {
  if (raw?.trim().toLowerCase() === "unlimited") return null;
  const n = Number.parseFloat(raw ?? "");
  return Math.round((Number.isFinite(n) && n >= 0 ? n : 2) * 1_000_000);
}

async function spentOnBooks(db: DbLike, now: Date, except: string[] = []) {
  const [row] = await db.select({ micros: sql<number | null>`sum(${librarianRuns.costMicros})` }).from(librarianRuns).where(
    // Book checks belong to nobody, and do count.
    and(gte(librarianRuns.createdAt, startOfDayUtc(now)), except.length ? or(isNull(librarianRuns.userId), notInArray(librarianRuns.userId, except)) : undefined),
  );
  return row?.micros ?? 0;
}

type Purpose = (typeof librarianRuns.$inferSelect)["purpose"];

/** Asks, and writes down what it cost whether or not the answer was any good. */
async function ask<T>(db: DbLike, purpose: Purpose, userId: string | null, question: () => Promise<Answer<T>>): Promise<T> {
  const note = async (usage: Answer<T>["usage"]) => {
    if (usage) await db.insert(librarianRuns).values({ userId, purpose, ...usage, costMicros: costMicros(usage) });
  };
  try {
    const { data, usage } = await question();
    await note(usage);
    return data;
  } catch (e) {
    if (e instanceof LibrarianError) await note(e.usage);
    throw e;
  }
}

/**
 * Books worth asking about: ones that could fill a square or count toward a described theme for somebody in a
 * running challenge. That's what they finished during it and what they have yet to read; what they're
 * reading and just finished comes first.
 */
export async function worksToCheck(db: DbLike, limit: number, today: string = todayUtc()): Promise<string[]> {
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - GRACE_DAYS * 86_400_000).toISOString().slice(0, 10);
  const running = await db
    .select({ userId: challengeMembers.userId, from: sql<string>`min(${challenges.startsOn})` })
    .from(challengeMembers)
    .innerJoin(challenges, eq(challengeMembers.challengeId, challenges.id))
    .where(and(or(eq(challenges.kind, "bingo"), and(eq(challenges.kind, "custom"), isNotNull(challenges.rule))), lte(challenges.startsOn, today), gte(challenges.endsOn, since)))
    .groupBy(challengeMembers.userId);
  const order = new Map<string, number>();
  const want = (workId: string, rank: number) => order.set(workId, Math.min(rank, order.get(workId) ?? 9));
  for (const { userId, from } of running) {
    const [reads, tracked, owned] = await Promise.all([
      db.select({ workId: readThroughs.workId }).from(readThroughs).where(and(eq(readThroughs.userId, userId), eq(readThroughs.outcome, "finished"), gte(readThroughs.finishedAt, from))),
      db.select({ workId: readingStatus.workId, status: readingStatus.status }).from(readingStatus).where(eq(readingStatus.userId, userId)),
      db.selectDistinct({ workId: editions.workId }).from(copies).innerJoin(editions, eq(copies.editionId, editions.id)).where(eq(copies.userId, userId)),
    ]);
    const statusOf = new Map(tracked.map((t) => [t.workId, t.status]));
    for (const r of reads) want(r.workId, 0);
    for (const t of tracked) if (t.status === "reading" || t.status === "paused") want(t.workId, 1);
    for (const t of tracked) if (t.status === "want_to_read") want(t.workId, 2);
    for (const o of owned) if (!statusOf.has(o.workId)) want(o.workId, 3);
  }
  const ids = [...order.keys()];
  const done = new Set<string>();
  for (let i = 0; i < ids.length; i += 500) {
    const rows = await db.select({ id: bookChecks.workId }).from(bookChecks).where(and(inArray(bookChecks.workId, ids.slice(i, i + 500)), eq(bookChecks.version, CHECK_VERSION)));
    for (const r of rows) done.add(r.id);
  }
  return ids.filter((id) => !done.has(id)).sort((a, b) => order.get(a)! - order.get(b)!).slice(0, limit);
}

/** Asks about every book worth asking about, until they're done or the day's share of the budget is. Returns how many got an answer. */
export async function checkBooks(db: Db, librarian: Librarian, opts: { budget?: number | null; now?: Date; maxBatches?: number; except?: string[] } = {}): Promise<number> {
  const { budget = librarianBudgetFromEnv(), now = new Date(), maxBatches = 60, except } = opts;
  const today = now.toISOString().slice(0, 10);
  let checked = 0;
  for (let i = 0; i < maxBatches; i++) {
    if (budget !== null && (await spentOnBooks(db, now, except)) >= budget * CHECKS_SHARE) break;
    const ids = await worksToCheck(db, BATCH, today);
    if (ids.length === 0) break;
    const rows = await db.query.works.findMany({ where: inArray(works.id, ids) });
    const books = rows.map((w) => ({ title: w.title, author: w.authors[0] ?? null, year: w.firstPublishYear, subjects: w.subjects }));
    let answers;
    try {
      answers = await ask(db, "check", null, () => librarian.checkBooks(books));
    } catch (e) {
      // The next sweep tries again.
      console.error("Book check failed:", e instanceof Error ? e.message : e);
      break;
    }
    const values = rows.flatMap((w, n) => (answers[n] ? [{ workId: w.id, facts: answers[n]!, version: CHECK_VERSION, checkedAt: now }] : []));
    // Without a single answer another round would only ask the same again.
    if (values.length === 0) break;
    await db
      .insert(bookChecks)
      .values(values)
      .onConflictDoUpdate({ target: bookChecks.workId, set: { facts: sql`excluded.facts`, version: sql`excluded.version`, checkedAt: sql`excluded.created_at` } });
    checked += values.length;
  }
  if (checked > 0) {
    const readers = await db.selectDistinct({ id: challengeMembers.userId }).from(challengeMembers).innerJoin(challenges, eq(challengeMembers.challengeId, challenges.id)).where(eq(challenges.kind, "bingo"));
    for (const r of readers) await fillCards(db, r.id, today);
  }
  return checked;
}

async function assertCanAsk(db: DbLike, userId: string, budget: number | null, now: Date, limits?: ClaudeLimits) {
  if (limits?.unlimited) return;
  const used = await db.$count(librarianRuns, and(eq(librarianRuns.userId, userId), gte(librarianRuns.createdAt, startOfDayUtc(now))));
  if (used >= ASKS_A_DAY) throw new DomainError("limit_reached", "That's all Claude can work out for you today. Try again tomorrow, or go on without");
  if (budget !== null && (await spentOnBooks(db, now, limits?.except)) >= budget) throw new DomainError("limit_reached", "Claude is done for today. Try again tomorrow, or go on without");
}

const oneLine = (raw: unknown) => String(raw ?? "").replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();

function validTheme(raw: unknown) {
  const theme = oneLine(raw);
  if (theme.length < 3) throw invalid("Describe the theme in a few words");
  if (theme.length > MAX_THEME) throw invalid(`Keep it under ${MAX_THEME} characters`);
  return theme;
}

const meaning = (u: Understood) => tidyRule(u.square ? { squares: [u.square] } : u.rule);

/** One of Readmoth's squares keeps its own id, whatever the reader called it; anything else is kept in their words. */
const toSquare = (label: string, u: Understood) => (u.square && category(u.square)?.label.toLowerCase() === label.toLowerCase() ? u.square : ownSquare(label, meaning(u)));

/** Drafts squares for a theme: enough for the card, and a few to swap in. */
export async function draftCard(db: DbLike, librarian: Librarian, userId: string, rawTheme: string, squares: number, now = new Date(), budget = librarianBudgetFromEnv(), limits?: ClaudeLimits): Promise<{ name: string; squares: string[] }> {
  const theme = validTheme(rawTheme);
  const wanted = Math.max(8, Math.min(24, Math.floor(Number(squares)) || 24));
  await assertCanAsk(db, userId, budget, now, limits);
  let draft: Draft;
  try {
    draft = await ask(db, "draft", userId, () => librarian.draftCard(theme, wanted + 6));
  } catch (e) {
    console.error("Card draft failed:", e instanceof Error ? e.message : e);
    throw new DomainError("upstream_unavailable", "Claude couldn't draft that card. Try again, or put it another way");
  }
  const ids = [...new Set(draft.squares.map((s) => toSquare(s.label, s)))].filter((id) => category(id));
  if (ids.length < wanted) throw new DomainError("upstream_unavailable", "Claude couldn't think of enough squares for that. Try a broader theme");
  return { name: draft.name || theme.slice(0, 40), squares: ids };
}

/** What a described theme means. Null when only the reader can tell, or when Claude can't be asked: the challenge works either way. */
export async function understandTheme(db: DbLike, librarian: Librarian, userId: string, rawTheme: string, now = new Date(), budget = librarianBudgetFromEnv(), limits?: ClaudeLimits) {
  const theme = validTheme(rawTheme);
  await assertCanAsk(db, userId, budget, now, limits);
  try {
    const [u] = await ask(db, "understand", userId, () => librarian.understand([theme]));
    return u ? meaning(u) : null;
  } catch (e) {
    console.error("Theme not understood:", e instanceof Error ? e.message : e);
    throw new DomainError("upstream_unavailable", "Claude couldn't be reached. Try again, or count the books yourself");
  }
}

/** Works out the squares a reader typed, so books can land on them by themselves. If that fails they stay theirs to judge. */
export async function understandCard(db: DbLike, librarian: Librarian, userId: string, card: string[], now = new Date(), budget = librarianBudgetFromEnv(), limits?: ClaudeLimits): Promise<string[]> {
  const typed = card.flatMap((id, i) => (id !== FREE && notLookedAt(id) ? [{ i, label: category(id)?.label ?? "" }] : [])).filter((t) => t.label);
  if (typed.length === 0) return card;
  try {
    await assertCanAsk(db, userId, budget, now, limits);
    const answers = await ask(db, "understand", userId, () => librarian.understand(typed.map((t) => t.label)));
    const next = [...card];
    for (const [n, t] of typed.entries()) {
      const id = toSquare(t.label, answers[n] ?? { square: null, rule: null });
      if (!next.includes(id)) next[t.i] = id;
    }
    return next;
  } catch (e) {
    if (!(e instanceof DomainError)) console.error("Squares not understood:", e instanceof Error ? e.message : e);
    return card;
  }
}

/** What's been spent since a date, by purpose. */
export async function librarianSpend(db: DbLike, since: Date) {
  return db
    .select({ purpose: librarianRuns.purpose, runs: sql<number>`count(*)`, costMicros: sql<number>`sum(${librarianRuns.costMicros})` })
    .from(librarianRuns)
    .where(gte(librarianRuns.createdAt, since))
    .groupBy(librarianRuns.purpose)
    .orderBy(desc(sql`sum(${librarianRuns.costMicros})`));
}
