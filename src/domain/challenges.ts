import { and, asc, eq, gte, inArray, isNotNull, notInArray, lte, ne, or, sql } from "drizzle-orm";
import type { Db, DbLike } from "@/db";
import {
  bingoSkips,
  bingoSquares,
  bookChecks,
  challengeBooks,
  challengeCounts,
  challengeMembers,
  challenges,
  copies,
  editions,
  genreTags,
  readingStatus,
  readThroughs,
  sameBooks,
  snapSessions,
  snapSpines,
  user,
  verification,
  works,
  challengeKinds,
  type ChallengeKind,
} from "@/db/schema";
import {
  assignSquares,
  category,
  certainSquares,
  cardSize,
  completedLines,
  freeSquare,
  NO_HISTORY,
  squaresToFill,
  fittingSquares,
  isValidCard,
  randomCard,
  seededRng,
  theme as themeById,
  describeRule,
  judgeRule,
  tidyRule,
  type BookFacts,
  type Rule,
  type ThemeId,
} from "./bingo-categories";
import { CHECK_VERSION } from "./book-check";
import { BADGE_BY_ID, badgeMatches, genreTagsOf, monthlyFor, setGenreTag } from "./badges";
import { customTitle, goalTitle, MAX_LIST_BOOKS, MAX_TARGET, MAX_THEME, MAX_TITLE } from "./challenges-titles";
import { parseDate, todayUtc } from "./dates";
import { blockedAround } from "./friends";
import { visibleList } from "./list-shares";
import { listBooks } from "./lists";
import { mothsOf } from "./moths";
import { shortName } from "./profile";
import { normalizeText } from "./text";
import { genreOf, type Genre } from "@/lib/genre";
import { BLANK_MOTH, type MothSpec } from "@/lib/moth";
import { getStatus, setStatus, startReread } from "./reading";
import { conflict, DomainError, invalid, notFound } from "./errors";

export type Challenge = typeof challenges.$inferSelect;

/** How long a finished challenge keeps its place at the top of the page, and takes finishes logged late. */
export const GRACE_DAYS = 14;
/** Challenges one reader can have running at a time that they started themselves. */
export const MAX_STARTED = 50;
/** A challenge can't run longer than this. */
const MAX_DAYS = 731;
const DAY = 86_400_000;

// ─── Creating, joining, leaving ──────────────────────────────────────────────

/** Unambiguous characters only: easy to read aloud or type from a screenshot. */
function newJoinCode() {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

export type NewChallenge = {
  kind: ChallengeKind;
  title: string;
  startsOn: string;
  endsOn: string;
  target?: number | null;
  card?: string[] | null;
  /** Bingo: the theme the card was dealt from. Custom: what the books have in common, in the reader's words. */
  theme?: string | null;
  /** Custom: what those words mean, if that could be worked out. */
  rule?: Rule | null;
  /** List: which books, and the list or challenge they come from. */
  books?: string[] | null;
  from?: { list?: string; challenge?: string } | null;
};

const tidyText = (raw: unknown) => String(raw ?? "").replace(/[\p{Cc}\p{Cf}\s]+/gu, " ").trim();

function validated(input: NewChallenge) {
  if (!input || !(challengeKinds as readonly string[]).includes(input.kind)) throw invalid("Pick a kind of challenge");
  // Invisible characters would leave a name that looks empty.
  const title = tidyText(input.title);
  if (!title) throw invalid("Give the challenge a name");
  if (title.length > MAX_TITLE) throw invalid(`Keep the name under ${MAX_TITLE} characters`);
  const startsOn = parseDate(input.startsOn);
  const endsOn = parseDate(input.endsOn);
  if (!startsOn || !endsOn) throw invalid("Pick when the challenge starts and ends");
  if (endsOn < startsOn) throw invalid("The challenge has to end after it starts");
  if (Date.parse(endsOn) - Date.parse(startsOn) > MAX_DAYS * DAY) throw invalid("A challenge can run for two years at most");
  if (input.kind === "theme") throw invalid("Monthly challenges are Readmoth's own");
  if (input.kind === "bingo") {
    if (!isValidCard(input.card)) throw invalid("That bingo card isn't complete");
    return { kind: input.kind, title, startsOn, endsOn, target: null, card: input.card, theme: themeById(input.theme).id, rule: null };
  }
  const target = Number(input.target);
  if (!Number.isInteger(target) || target < 1 || target > MAX_TARGET) throw invalid(`Pick a goal between 1 and ${MAX_TARGET} books`);
  const plain = { kind: input.kind, title, startsOn, endsOn, target, card: null, theme: null, rule: null };
  if (input.kind === "custom") {
    const theme = tidyText(input.theme);
    if (!theme) throw invalid("Say which books count");
    if (theme.length > MAX_THEME) throw invalid(`Keep the description under ${MAX_THEME} characters`);
    return { ...plain, theme, rule: tidyRule(input.rule) };
  }
  return plain;
}

/** The books for a list challenge, in the order of the list they come from. Only books the reader can see there. */
async function booksToRead(db: DbLike, userId: string, input: NewChallenge): Promise<string[]> {
  const source = input.from?.challenge
    ? await challengeBookIds(db, (await visibleChallenge(db, userId, input.from.challenge)).challenge.id)
    : input.from?.list
      ? (await visibleList(db, userId, input.from.list)).list.items.map((i) => i.workId)
      : [];
  const picked = new Set(Array.isArray(input.books) ? input.books : []);
  const books = source.filter((w) => picked.has(w));
  if (books.length === 0) throw invalid("Pick at least one book from the list");
  if (books.length > MAX_LIST_BOOKS) throw invalid(`A challenge can have ${MAX_LIST_BOOKS} books at most`);
  return books;
}

async function challengeBookIds(db: DbLike, challengeId: string) {
  const rows = await db.select({ workId: challengeBooks.workId }).from(challengeBooks).where(eq(challengeBooks.challengeId, challengeId)).orderBy(asc(challengeBooks.position));
  return rows.map((r) => r.workId);
}

/** Creates a challenge and makes its creator the first member. */
export async function createChallenge(db: Db, userId: string, input: NewChallenge): Promise<Challenge> {
  const values = validated(input);
  // Checked and written in one go, so two quick taps can't both get through.
  return db.transaction(async (tx) => {
    if (values.kind === "books") {
      const goal = await yearGoal(tx, userId, values.startsOn.slice(0, 4));
      if (goal) throw conflict(`You already have a goal for ${values.startsOn.slice(0, 4)}: ${goal.title}. Change that one instead`);
    }
    if ((await tx.$count(challenges, and(eq(challenges.ownerId, userId), gte(challenges.endsOn, todayUtc())))) >= MAX_STARTED) {
      throw new DomainError("limit_reached", `You can have ${MAX_STARTED} challenges going at once. Delete one first`);
    }
    const books = values.kind === "list" ? await booksToRead(tx, userId, input) : [];
    if (values.kind === "list" && values.target! > books.length) throw invalid(`There ${books.length === 1 ? "is only 1 book" : `are only ${books.length} books`} to read. Pick a smaller number`);
    const c = await insertChallenge(tx, userId, values);
    for (let i = 0; i < books.length; i += 200) {
      await tx.insert(challengeBooks).values(books.slice(i, i + 200).map((workId, n) => ({ challengeId: c.id, workId, position: i + n })));
    }
    await fillCard(tx, userId, c);
    return c;
  });
}

async function insertChallenge(tx: DbLike, userId: string, values: ReturnType<typeof validated>, joinedAt?: Date) {
  const [row] = await tx
    .insert(challenges)
    .values({ ...values, ownerId: userId, joinCode: newJoinCode() })
    .returning();
  await tx.insert(challengeMembers).values({ challengeId: row!.id, userId, ...(joinedAt ? { joinedAt } : {}) });
  return row!;
}

/**
 * The reader's own number of books for a year: a goal they started, or Readmoth's that they joined.
 * There is one per year. A friend's challenge they joined is something else, and can run beside it.
 */
export async function yearGoal(db: DbLike, userId: string, year: string | number): Promise<Challenge | null> {
  const rows = await db
    .select({ c: challenges })
    .from(challengeMembers)
    .innerJoin(challenges, eq(challengeMembers.challengeId, challenges.id))
    .where(
      and(
        eq(challengeMembers.userId, userId),
        eq(challenges.kind, "books"),
        gte(challenges.startsOn, `${year}-01-01`),
        lte(challenges.startsOn, `${year}-12-31`),
        or(eq(challenges.ownerId, userId), isNotNull(challenges.featuredSlug)),
      ),
    );
  // Before there was one goal a year a reader could end up with both; their own comes first.
  return (rows.find((r) => r.c.ownerId === userId) ?? rows[0])?.c ?? null;
}

/**
 * Changes how many books a goal is for. The person who started it changes it for everyone in it.
 * Readmoth's own goals are shared by everybody, so there the reader moves to a goal of their own.
 */
export async function changeGoal(db: Db, userId: string, id: string, rawTarget: number): Promise<Challenge> {
  return db.transaction(async (tx) => {
    const { challenge: c, member } = await visibleChallenge(tx, userId, id);
    if (!member) throw invalid("Join the challenge first");
    if (c.kind === "bingo" || c.kind === "theme") throw invalid("Only reading goals have a number to change");
    if (c.kind === "list") {
      const books = (await challengeBookIds(tx, id)).length;
      if (Number(rawTarget) > books) throw invalid(`There ${books === 1 ? "is only 1 book" : `are only ${books} books`} to read. Pick a smaller number`);
    }
    const year = c.startsOn.slice(0, 4);
    const named = (n: number) => (c.kind === "list" ? c.title : c.kind === "custom" ? customTitle(n, c.theme ?? "") : goalTitle(c.kind, n, year));
    const title = !c.featuredSlug && c.title !== named(c.target ?? 0) ? c.title : named(Number(rawTarget));
    const values = validated({ kind: c.kind, title, startsOn: c.startsOn, endsOn: c.endsOn, target: rawTarget, theme: c.theme, rule: c.rule });
    if (!c.featuredSlug) {
      if (c.ownerId !== userId) throw new DomainError("forbidden", "Only the person who started a challenge can change its goal");
      const [row] = await tx.update(challenges).set({ target: values.target, title }).where(eq(challenges.id, id)).returning();
      return row!;
    }
    if (values.target === c.target) return c;
    const mine = and(eq(challengeMembers.challengeId, id), eq(challengeMembers.userId, userId));
    const joined = await tx.query.challengeMembers.findFirst({ where: mine });
    await tx.delete(challengeMembers).where(mine);
    if (c.kind === "books" && (await yearGoal(tx, userId, year))) throw conflict(`You already have a goal of your own for ${year}`);
    return insertChallenge(tx, userId, values, joined?.joinedAt);
  });
}

/**
 * For a reader who is leaving Readmoth: each challenge they started that others are in goes to whoever
 * joined it first. Challenges with nobody else in them are left to go with the account.
 */
export async function handOverChallenges(db: DbLike, userId: string) {
  const mine = await db.select({ id: challenges.id }).from(challenges).where(eq(challenges.ownerId, userId));
  for (const { id } of mine) {
    const [next] = await db
      .select({ userId: challengeMembers.userId })
      .from(challengeMembers)
      .where(and(eq(challengeMembers.challengeId, id), ne(challengeMembers.userId, userId)))
      .orderBy(asc(challengeMembers.joinedAt), sql`rowid`)
      .limit(1);
    if (next) await db.update(challenges).set({ ownerId: next.userId }).where(eq(challenges.id, id));
  }
}

export async function challengeByCode(db: DbLike, code: string) {
  const c = await db.query.challenges.findFirst({ where: eq(challenges.joinCode, code.trim().toLowerCase()) });
  if (!c) throw notFound("Challenge");
  return c;
}

/** Readers in one private challenge. Its invite link stops bringing in new accounts there too. */
export const INVITE_SEATS = 30;

export type Invite = { challengeId: string; title: string; kind: Challenge["kind"]; inviter: string | null; members: number; seatsLeft: boolean };

/**
 * What a challenge invite link is for, shown on sign-in. Featured and ended challenges aren't
 * invitations; a private one is, until it has INVITE_SEATS members.
 */
export async function inviteFor(db: DbLike, code: string | null | undefined, today: string = todayUtc()): Promise<Invite | null> {
  if (!code) return null;
  const c = await db.query.challenges.findFirst({ where: eq(challenges.joinCode, code.trim().toLowerCase()) });
  if (!c || c.featuredSlug || c.endsOn < today) return null;
  const [members, owner] = await Promise.all([
    db.$count(challengeMembers, eq(challengeMembers.challengeId, c.id)),
    c.ownerId ? db.query.user.findFirst({ where: eq(user.id, c.ownerId), columns: { name: true, handle: true } }) : undefined,
  ]);
  return { challengeId: c.id, title: c.title, kind: c.kind, inviter: owner && shortName(owner) !== "A reader" ? shortName(owner) : null, members, seatsLeft: members < INVITE_SEATS };
}

/** Whether an invite link lets someone new create an account. */
export async function inviteAdmits(db: DbLike, code: string | null | undefined, today: string = todayUtc()) {
  return Boolean((await inviteFor(db, code, today))?.seatsLeft);
}

/** How long a place waits for someone who has just made an account through the challenge's link. */
const PLACE_HELD_MS = 86_400_000;

/** Whether there is no place left for this reader: members count, and so do newcomers on their way in from the link. */
export async function isFull(db: DbLike, c: Pick<Challenge, "id" | "featuredSlug">, userId: string, now = new Date()) {
  if (c.featuredSlug) return false;
  const [members, arriving] = await Promise.all([
    db.select({ id: challengeMembers.userId }).from(challengeMembers).where(eq(challengeMembers.challengeId, c.id)),
    db
      .select({ id: verification.value })
      .from(verification)
      .where(and(eq(verification.identifier, `seat:challenge:${c.id}`), gte(verification.createdAt, new Date(now.getTime() - PLACE_HELD_MS)), gte(verification.expiresAt, now))),
  ]);
  const taken = new Set([...members, ...arriving].map((r) => r.id));
  taken.delete(userId);
  return taken.size >= INVITE_SEATS;
}

/** Joining twice is fine: it just lands you in the challenge again. */
export async function joinByCode(db: Db, userId: string, code: string, today: string = todayUtc()): Promise<Challenge> {
  return db.transaction(async (tx) => {
    const c = await challengeByCode(tx, code);
    if (await isMember(tx, userId, c.id)) return c;
    if (c.endsOn < today) throw conflict("That challenge has ended");
    if (c.featuredSlug) await oneGoalAYear(tx, userId, c);
    else if (await isFull(tx, c, userId)) {
      throw new DomainError("limit_reached", `That challenge is full. It has room for ${INVITE_SEATS} readers`);
    }
    await tx.insert(challengeMembers).values({ challengeId: c.id, userId });
    await fillCard(tx, userId, c, today);
    return c;
  });
}

/** Featured challenges have no code to share; anyone can join them from the challenges page. */
export async function joinFeatured(db: Db, userId: string, challengeId: string) {
  return db.transaction(async (tx) => {
    const c = await tx.query.challenges.findFirst({ where: and(eq(challenges.id, challengeId), isNotNull(challenges.featuredSlug)) });
    if (!c) throw notFound("Challenge");
    if (await isMember(tx, userId, c.id)) return c;
    await oneGoalAYear(tx, userId, c);
    await tx.insert(challengeMembers).values({ challengeId: c.id, userId });
    await fillCard(tx, userId, c);
    return c;
  });
}

async function oneGoalAYear(tx: DbLike, userId: string, c: Challenge) {
  if (c.kind !== "books") return;
  const year = c.startsOn.slice(0, 4);
  const goal = await yearGoal(tx, userId, year);
  if (goal && goal.id !== c.id) throw conflict(`You already have a goal for ${year}: ${goal.title}. Change that one instead`);
}

async function isMember(db: DbLike, userId: string, challengeId: string) {
  const m = await db.query.challengeMembers.findFirst({ where: and(eq(challengeMembers.challengeId, challengeId), eq(challengeMembers.userId, userId)) });
  return Boolean(m);
}

/** Members see a challenge; so does anyone, for a featured one. */
export async function visibleChallenge(db: DbLike, userId: string, id: string): Promise<{ challenge: Challenge; member: boolean }> {
  const c = await db.query.challenges.findFirst({ where: eq(challenges.id, id) });
  if (!c) throw notFound("Challenge");
  const member = await isMember(db, userId, id);
  if (!member && !c.featuredSlug) throw notFound("Challenge");
  return { challenge: c, member };
}

export async function leaveChallenge(db: DbLike, userId: string, id: string) {
  const c = await db.query.challenges.findFirst({ where: eq(challenges.id, id) });
  if (!c) throw notFound("Challenge");
  if (c.ownerId === userId) throw conflict("You started this challenge. Delete it instead, or keep it going.");
  await db.delete(bingoSquares).where(and(eq(bingoSquares.challengeId, id), eq(bingoSquares.userId, userId)));
  await db.delete(bingoSkips).where(and(eq(bingoSkips.challengeId, id), eq(bingoSkips.userId, userId)));
  await db.delete(challengeCounts).where(and(eq(challengeCounts.challengeId, id), eq(challengeCounts.userId, userId)));
  await db.delete(challengeMembers).where(and(eq(challengeMembers.challengeId, id), eq(challengeMembers.userId, userId)));
}

export async function deleteChallenge(db: DbLike, userId: string, id: string) {
  const c = await db.query.challenges.findFirst({ where: eq(challenges.id, id) });
  if (!c || c.ownerId !== userId) {
    if (c && (await isMember(db, userId, id))) throw new DomainError("forbidden", "Only the person who started a challenge can delete it");
    throw notFound("Challenge");
  }
  await db.delete(challenges).where(eq(challenges.id, id));
}

// ─── Progress ────────────────────────────────────────────────────────────────

/** Works the reader finished inside the window, with the date of their last finish there. */
export async function finishedIn(db: DbLike, userIds: string[], from: string, to: string) {
  if (userIds.length === 0) return new Map<string, Map<string, string>>();
  const rows = await db
    .select({ userId: readThroughs.userId, workId: readThroughs.workId, finishedAt: readThroughs.finishedAt })
    .from(readThroughs)
    .where(
      and(
        inArray(readThroughs.userId, userIds),
        eq(readThroughs.outcome, "finished"),
        gte(readThroughs.finishedAt, from),
        lte(readThroughs.finishedAt, to),
      ),
    );
  const out = new Map<string, Map<string, string>>();
  for (const r of rows) {
    const mine = out.get(r.userId) ?? new Map<string, string>();
    const prev = mine.get(r.workId);
    if (!prev || r.finishedAt! > prev) mine.set(r.workId, r.finishedAt!);
    out.set(r.userId, mine);
  }
  return out;
}

/** Books a new reader adds this soon after signing up were on their shelves already. */
const SETTLING_IN_DAYS = 30;

type OwnedCopy = { userId: string; workId: string; acquiredAt: string | null; addedAt: number };

async function copiesOf(db: DbLike, userIds: string[], workIds: string[]): Promise<OwnedCopy[]> {
  if (userIds.length === 0 || workIds.length === 0) return [];
  const rows = await db
    .select({ userId: copies.userId, workId: editions.workId, acquiredAt: copies.acquiredAt, createdAt: copies.createdAt })
    .from(copies)
    .innerJoin(editions, eq(copies.editionId, editions.id))
    .where(and(inArray(copies.userId, userIds), inArray(editions.workId, workIds)));
  return rows.map((r) => ({ userId: r.userId, workId: r.workId, acquiredAt: parseDate(r.acquiredAt), addedAt: r.createdAt.getTime() }));
}

/** When each reader first owned each work, in ms: the day they got it if they said so, else the day they added it. */
async function ownedSince(db: DbLike, userIds: string[], workIds: string[]) {
  const out = new Map<string, number>();
  for (const c of await copiesOf(db, userIds, workIds)) {
    const key = `${c.userId}:${c.workId}`;
    const t = c.acquiredAt ? startMs(c.acquiredAt) : c.addedAt;
    if (!out.has(key) || t < out.get(key)!) out.set(key, t);
  }
  return out;
}

/**
 * Which books each reader already owned when a challenge started, as `user:work` keys. The day they got a
 * book decides, if it's set. Otherwise it's the day they added it here, except that the books someone adds
 * while settling in were theirs before.
 */
async function ownedBefore(db: DbLike, userIds: string[], workIds: string[], startsOn: string) {
  const mine = await copiesOf(db, userIds, workIds);
  const joined = mine.length ? await db.select({ id: user.id, createdAt: user.createdAt }).from(user).where(inArray(user.id, userIds)) : [];
  const settled = new Map(joined.map((u) => [u.id, u.createdAt.getTime() + SETTLING_IN_DAYS * DAY]));
  return new Set(
    mine
      .filter((c) => (c.acquiredAt ? c.acquiredAt < startsOn : c.addedAt < startMs(startsOn) || c.addedAt <= (settled.get(c.userId) ?? 0)))
      .map((c) => `${c.userId}:${c.workId}`),
  );
}

const startMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const daysBefore = (iso: string, days: number) => new Date(startMs(iso) - days * DAY).toISOString().slice(0, 10);
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

export type Progress = {
  done: number;
  /** Books for "books"/"shelf"; squares to fill for bingo. */
  goal: number;
  /** Bingo only: complete rows, columns and diagonals. */
  lines: number;
};

export type MemberProgress = { userId: string; name: string; handle: string | null; moth: MothSpec; progress: Progress; joinedOn: string };


async function squaresFor(db: DbLike, challengeId: string, userIds: string[]) {
  if (userIds.length === 0) return [];
  return db.select().from(bingoSquares).where(and(eq(bingoSquares.challengeId, challengeId), inArray(bingoSquares.userId, userIds)));
}

/** Progress for each given member, from the reads they logged; nothing about it is stored. */
async function progressOf(db: DbLike, c: Challenge, userIds: string[]): Promise<Map<string, Progress>> {
  const finished = await finishedIn(db, userIds, c.startsOn, c.endsOn);
  const out = new Map<string, Progress>();
  if (c.kind === "bingo") {
    const squares = await squaresFor(db, c.id, userIds);
    for (const id of userIds) {
      const mine = finished.get(id) ?? new Map();
      const filled = new Set(squares.filter((s) => s.userId === id && mine.has(s.workId)).map((s) => s.square));
      out.set(id, { done: filled.size, goal: squaresToFill(c.card ?? []), lines: completedLines(filled, cardSize(c.card ?? [])).length });
    }
    return out;
  }
  if (c.kind === "list") {
    const read = await readFromList(db, await challengeBookIds(db, c.id), userIds, finished);
    for (const id of userIds) out.set(id, { done: Math.min(read.get(id)!.size, c.target ?? 0), goal: c.target ?? 0, lines: 0 });
    return out;
  }
  if (c.kind === "custom") {
    for (const id of userIds) {
      const mine = [...(finished.get(id)?.keys() ?? [])];
      const says = await customCounter(db, c, id, mine);
      out.set(id, { done: mine.filter((w) => says(w).counts).length, goal: c.target ?? 0, lines: 0 });
    }
    return out;
  }
  const allWorks = [...new Set([...finished.values()].flatMap((m) => [...m.keys()]))];
  if (c.kind === "theme") {
    const counts = await themeCounter(db, c, userIds, allWorks);
    for (const id of userIds) {
      const counted = [...(finished.get(id)?.keys() ?? [])].filter((w) => counts(id, w));
      out.set(id, { done: counted.length, goal: c.target ?? 0, lines: 0 });
    }
    return out;
  }
  const owned = c.kind === "shelf" ? await ownedBefore(db, userIds, allWorks, c.startsOn) : new Set<string>();
  for (const id of userIds) {
    const works = [...(finished.get(id)?.keys() ?? [])];
    const counted = c.kind === "shelf" ? works.filter((w) => owned.has(`${id}:${w}`)) : works;
    out.set(id, { done: counted.length, goal: c.target ?? 0, lines: 0 });
  }
  return out;
}

/** Which of a challenge's books each reader has finished. One they say is the same book, like a translation, counts too. */
async function readFromList(db: DbLike, books: string[], userIds: string[], finished: Map<string, Map<string, string>>) {
  const links = userIds.length ? await db.query.sameBooks.findMany({ where: inArray(sameBooks.userId, userIds) }) : [];
  return new Map(
    userIds.map((id) => {
      const done = new Set(finished.get(id)?.keys() ?? []);
      for (const l of links) {
        if (l.userId !== id) continue;
        if (finished.get(id)?.has(l.workA)) done.add(l.workB);
        if (finished.get(id)?.has(l.workB)) done.add(l.workA);
      }
      return [id, new Set(books.filter((b) => done.has(b)))];
    }),
  );
}

/**
 * Everyone in a challenge, furthest first, as `viewer` may see them: readers who blocked them, or whom
 * they blocked, are left out. Always pass the viewer when this ends up on a page.
 */
export async function membersWithProgress(db: DbLike, c: Challenge, viewer?: string): Promise<MemberProgress[]> {
  const hidden = viewer ? await blockedAround(db, viewer) : new Set<string>();
  const all = await db
    .select({ userId: challengeMembers.userId, name: user.name, handle: user.handle, joinedAt: challengeMembers.joinedAt })
    .from(challengeMembers)
    .innerJoin(user, eq(challengeMembers.userId, user.id))
    .where(eq(challengeMembers.challengeId, c.id))
    .orderBy(asc(challengeMembers.joinedAt));
  const rows = all.filter((r) => !hidden.has(r.userId));
  const ids = rows.map((r) => r.userId);
  const [progress, moths] = await Promise.all([progressOf(db, c, ids), mothsOf(db, ids)]);
  return rows
    .map((r) => {
      const name = shortName(r);
      return {
        userId: r.userId,
        name,
        handle: r.handle,
        moth: moths.get(r.userId) ?? BLANK_MOTH,
        progress: progress.get(r.userId)!,
        joinedOn: isoDay(r.joinedAt),
      };
    })
    .sort((a, b) => b.progress.lines - a.progress.lines || b.progress.done - a.progress.done);
}

/** How far along the reader should be by today to finish on time, as a count of books or squares. */
export function expectedByNow(c: Pick<Challenge, "startsOn" | "endsOn"> & { joinedOn?: string | null }, goal: number, today: string) {
  // Someone who joins late is paced from the day they joined, not from a start they missed.
  const start = startMs(c.joinedOn && c.joinedOn > c.startsOn ? c.joinedOn : c.startsOn);
  const end = startMs(c.endsOn) + 86_400_000;
  // Counted at the start of today, so nobody is behind on the day they begin.
  const now = Math.min(Math.max(startMs(today), start), end);
  return (goal * (now - start)) / (end - start);
}

export function daysLeft(c: Pick<Challenge, "endsOn">, today: string) {
  return Math.max(0, Math.round((startMs(c.endsOn) - startMs(today)) / 86_400_000) + 1);
}

export type ChallengeCard = Challenge & { progress: Progress; members: number; joined: boolean; joinedOn: string | null };

/** The reader's challenges, newest first, with their own progress. */
export async function challengesFor(db: DbLike, userId: string): Promise<ChallengeCard[]> {
  const rows = await db
    .select({ c: challenges, joinedAt: challengeMembers.joinedAt })
    .from(challengeMembers)
    .innerJoin(challenges, eq(challengeMembers.challengeId, challenges.id))
    .where(eq(challengeMembers.userId, userId))
    .orderBy(asc(challenges.endsOn));
  const hidden = [...(await blockedAround(db, userId))];
  return Promise.all(rows.map(async ({ c, joinedAt }) => ({ ...c, ...(await summary(db, c, userId, hidden)), joined: true, joinedOn: isoDay(joinedAt) })));
}

/** The count leaves out blocked readers too: "2 readers" beside one name would give the other away. */
async function summary(db: DbLike, c: Challenge, userId: string, hidden: string[]) {
  const [progress, members] = await Promise.all([
    progressOf(db, c, [userId]).then((m) => m.get(userId)!),
    db.$count(challengeMembers, and(eq(challengeMembers.challengeId, c.id), notInArray(challengeMembers.userId, hidden))),
  ]);
  return { progress, members };
}

/** Over, but recently enough that how it went still belongs at the top. */
export const justEnded = (c: Pick<Challenge, "endsOn">, today: string) => c.endsOn < today && c.endsOn >= daysBefore(today, GRACE_DAYS);

/** Too late to start: the last month of a year-long challenge, or the last days of a monthly one. */
const tooLate = (c: Challenge, today: string) => daysLeft(c, today) <= (c.kind === "theme" ? 5 : 31);

/**
 * Featured challenges to offer or show as joined. Ones that are nearly over are only listed for readers
 * already in them, and Readmoth's reading goal not at all for someone with a goal of their own that year.
 */
export async function featuredFor(db: DbLike, userId: string, today: string = todayUtc()): Promise<ChallengeCard[]> {
  const rows = await db.query.challenges.findMany({
    where: and(isNotNull(challenges.featuredSlug), gte(challenges.endsOn, today)),
    orderBy: [asc(challenges.startsOn), asc(challenges.kind)],
  });
  const hidden = [...(await blockedAround(db, userId))];
  const cards = await Promise.all(
    rows.map(async (c) => {
      const m = await db.query.challengeMembers.findFirst({ where: and(eq(challengeMembers.challengeId, c.id), eq(challengeMembers.userId, userId)) });
      return { ...c, ...(await summary(db, c, userId, hidden)), joined: Boolean(m), joinedOn: m ? isoDay(m.joinedAt) : null };
    }),
  );
  const offered = await Promise.all(
    cards.map(async (c) => c.joined || (!tooLate(c, today) && !(c.kind === "books" && (await yearGoal(db, userId, c.startsOn.slice(0, 4)))))),
  );
  return cards.filter((_, i) => offered[i]);
}

// ─── Bingo ───────────────────────────────────────────────────────────────────

/**
 * A book on a square. `counts` once the reader finishes it inside the challenge window;
 * until then it's planned.
 */
export type PlacedSquare = {
  square: number;
  workId: string;
  title: string;
  author: string | null;
  coverUrl: string | null;
  genre: Genre;
  counts: boolean;
  /** Readmoth put it here; the reader didn't choose the square. */
  auto: boolean;
  /** Open squares it could move to. */
  fits: number[];
};

type BookInfo = { workId: string; title: string; author: string | null; coverUrl: string | null; genre: Genre; facts: BookFacts; finished: boolean };

/**
 * What a reader's books look like to the bingo rules. Unfinished books are judged as if
 * finished today, so a planned book can be matched to squares before it's read.
 */
async function booksFor(db: DbLike, userId: string, c: Challenge, workIds: string[], today: string): Promise<BookInfo[]> {
  const ids = [...new Set(workIds)];
  if (ids.length === 0) return [];
  const finished = (await finishedIn(db, [userId], c.startsOn, c.endsOn)).get(userId) ?? new Map<string, string>();
  const [ws, owned, tags, history, checks, mine] = await Promise.all([
    db.query.works.findMany({ where: inArray(works.id, ids), with: { editions: true } }),
    ownedSince(db, [userId], ids),
    genreTagsOf(db, userId, ids),
    historyOf(db, userId, ids),
    db.select({ workId: bookChecks.workId, facts: bookChecks.facts }).from(bookChecks).where(inArray(bookChecks.workId, ids)),
    db
      .select({ workId: editions.workId, edition: editions, format: copies.format })
      .from(copies)
      .innerJoin(editions, eq(copies.editionId, editions.id))
      .where(and(eq(copies.userId, userId), inArray(editions.workId, ids))),
  ]);
  const checkOf = new Map(checks.map((k) => [k.workId, k.facts]));
  return ws.map((w) => {
    const copy = mine.find((m) => m.workId === w.id);
    const edition = copy?.edition ?? w.editions.find((e) => e.pageCount) ?? w.editions[0];
    const finishedOn = finished.get(w.id);
    return {
      workId: w.id,
      title: edition?.title || w.title,
      author: w.authors[0] ?? null,
      coverUrl: edition?.coverUrl ?? w.editions.find((e) => e.coverUrl)?.coverUrl ?? null,
      genre: genreOf({ title: w.title, year: w.firstPublishYear, subjects: w.subjects }, tags.get(w.id)),
      finished: Boolean(finishedOn),
      facts: {
        title: edition?.title || w.title,
        pages: edition?.pageCount ?? w.editions.find((e) => e.pageCount)?.pageCount ?? null,
        year: w.firstPublishYear,
        subjects: w.subjects,
        language: edition?.language ?? null,
        ownedSince: owned.get(`${userId}:${w.id}`) ?? null,
        finishedOn: finishedOn ?? today,
        authorCount: w.authors.length,
        // Only the reader's own copy says how they read it.
        binding: copy ? (copy.format === "physical" ? copy.edition.binding : copy.format) : "unknown",
        check: checkOf.get(w.id) ?? null,
        ...history(w.id, w.authors[0] ?? null, finishedOn ?? null),
      },
    };
  });
}

/** What the reader did before a given read, for the squares about rereads, new authors and the like. */
async function historyOf(db: DbLike, userId: string, workIds: string[]) {
  const [reads, lent, found] = await Promise.all([
    db
      .select({ workId: readThroughs.workId, outcome: readThroughs.outcome, startedAt: readThroughs.startedAt, finishedAt: readThroughs.finishedAt, rating: readThroughs.rating, authors: works.authors })
      .from(readThroughs)
      .innerJoin(works, eq(readThroughs.workId, works.id))
      .where(and(eq(readThroughs.userId, userId), ne(readThroughs.outcome, "in_progress"))),
    db.select({ workId: editions.workId }).from(copies).innerJoin(editions, eq(copies.editionId, editions.id)).where(eq(copies.lentToUser, userId)),
    db
      .select({ workId: editions.workId })
      .from(snapSpines)
      .innerJoin(snapSessions, eq(snapSpines.sessionId, snapSessions.id))
      .innerJoin(editions, eq(snapSpines.chosenEditionId, editions.id))
      .where(and(eq(snapSessions.userId, userId), eq(snapSpines.state, "confirmed"), inArray(editions.workId, workIds))),
  ]);
  const borrowed = new Set(lent.map((l) => l.workId));
  const fromPhoto = new Set(found.map((f) => f.workId));
  const nameOf = (a: string | null | undefined) => (a ? normalizeText(a) : "");
  const past = reads.map((r) => ({ ...r, by: nameOf(r.authors[0]) }));
  return (workId: string, author: string | null, finishedOn: string | null) => {
    // A read without a date was logged as "some time ago".
    const before = past.filter((r) => !r.finishedAt || !finishedOn || r.finishedAt < finishedOn);
    const others = before.filter((r) => r.workId !== workId && r.outcome === "finished");
    const by = nameOf(author);
    const same = by ? others.filter((r) => r.by === by) : [];
    const count = (rs: typeof others) => new Set(rs.map((r) => r.workId)).size;
    const read = past.find((r) => r.workId === workId && r.outcome === "finished" && r.finishedAt === finishedOn);
    return {
      readBefore: before.some((r) => r.workId === workId && r.outcome === "finished"),
      gaveUpBefore: before.some((r) => r.workId === workId && r.outcome === "dnf"),
      daysToRead: finishedOn && read?.startedAt ? Math.round((startMs(finishedOn) - startMs(read.startedAt)) / DAY) : null,
      borrowed: borrowed.has(workId),
      fromPhoto: fromPhoto.has(workId),
      // Without an author there is no telling whether they're new.
      byAuthor: by ? { read: count(same), loved: count(same.filter((r) => (r.rating ?? 0) >= 8)) } : { read: 1, loved: 0 },
      readSoFar: count(others),
    };
  };
}

export type BingoCandidate = { workId: string; title: string; author: string | null; coverUrl: string | null; genre: Genre; fits: number[] };

export type BingoBoard = {
  card: string[];
  size: number;
  placed: PlacedSquare[];
  lines: number[][];
  /** Finished in the window and not on the card yet: these count as soon as they're placed. */
  finished: BingoCandidate[];
  /** In the reader's library but not finished in the window: can be planned. */
  planned: BingoCandidate[];
  /** Books nobody has looked at yet, while the challenge runs: they may still turn out to fit a square. */
  waiting: number;
};

/** Reading now first, then what's next on the pile, then the rest of the library. */
const PLAN_ORDER: Record<string, number> = { reading: 0, paused: 1, want_to_read: 2 };

async function unreadLibrary(db: DbLike, userId: string, finished: Set<string>) {
  const [ownedRows, tracked] = await Promise.all([
    db.selectDistinct({ workId: editions.workId }).from(copies).innerJoin(editions, eq(copies.editionId, editions.id)).where(eq(copies.userId, userId)),
    db.select({ workId: readingStatus.workId, status: readingStatus.status }).from(readingStatus).where(eq(readingStatus.userId, userId)),
  ]);
  const statusOf = new Map(tracked.map((t) => [t.workId, t.status]));
  const libraryIds = [...new Set([...ownedRows.map((r) => r.workId), ...tracked.map((t) => t.workId)])].filter(
    (id) => !finished.has(id) && statusOf.get(id) !== "read" && statusOf.get(id) !== "dnf",
  );
  return { libraryIds, statusOf };
}

/** Whether a challenge has begun and still takes finishes, also ones logged a little late. */
const takesFinishes = (c: Challenge, today: string) => c.startsOn <= today && c.endsOn >= daysBefore(today, GRACE_DAYS);

/**
 * Brings a reader's card up to date with what they finished: each finished book goes on a square it certainly
 * fits. Squares the reader chose, and books they took off, are left alone. Safe to run at any time.
 */
export async function fillCard(db: DbLike, userId: string, c: Challenge, today: string = todayUtc()) {
  if (c.kind !== "bingo" || !c.card || !takesFinishes(c, today)) return;
  const card = c.card;
  const size = cardSize(card);
  const [rows, skips, done] = await Promise.all([
    squaresFor(db, c.id, [userId]),
    db.select({ workId: bingoSkips.workId }).from(bingoSkips).where(and(eq(bingoSkips.challengeId, c.id), eq(bingoSkips.userId, userId))),
    finishedIn(db, [userId], c.startsOn, c.endsOn),
  ]);
  const finished = done.get(userId) ?? new Map<string, string>();

  // A finish that was undone takes the book off again, if Readmoth put it on.
  const gone = rows.filter((r) => r.auto && !finished.has(r.workId));
  if (gone.length > 0) {
    await db.delete(bingoSquares).where(and(eq(bingoSquares.challengeId, c.id), eq(bingoSquares.userId, userId), eq(bingoSquares.auto, true), inArray(bingoSquares.workId, gone.map((r) => r.workId))));
  }
  const squares = rows.filter((r) => !gone.includes(r));
  const leave = new Set([...squares, ...skips].map((r) => r.workId));
  const loose = [...finished.keys()].filter((id) => !leave.has(id));
  const taken = new Set(squares.map((s) => s.square));
  if (loose.length === 0 || taken.size >= squaresToFill(card)) return;

  const open = (b: BookInfo) => certainSquares(card, b.facts).filter((i) => !taken.has(i));
  const books = (await booksFor(db, userId, c, loose, today))
    .map((b) => ({ workId: b.workId, squares: open(b), on: finished.get(b.workId)! }))
    .filter((b) => b.squares.length > 0)
    .sort((a, b) => a.on.localeCompare(b.on) || a.workId.localeCompare(b.workId));
  if (books.length === 0) return;

  // How many unread books could fill each square: only worth finding out when there's a choice to make.
  const demand = new Map<number, number>();
  if (books.some((b) => b.squares.length > 1)) {
    const { libraryIds } = await unreadLibrary(db, userId, new Set(finished.keys()));
    for (const b of await booksFor(db, userId, c, libraryIds, today)) for (const i of open(b)) demand.set(i, (demand.get(i) ?? 0) + 1);
  }
  const filled = new Set(squares.filter((s) => finished.has(s.workId)).map((s) => s.square));
  const values = [...assignSquares(size, filled, books, demand)].map(([workId, square]) => ({ challengeId: c.id, userId, square, workId, auto: true }));
  // Two pages opened at once can both get here; the first one's squares stand.
  await db.insert(bingoSquares).values(values).onConflictDoNothing();
}

/** Every running card the reader has. Call it after anything that changes what they've finished. */
export async function fillCards(db: DbLike, userId: string, today: string = todayUtc()) {
  const mine = await db
    .select({ c: challenges })
    .from(challengeMembers)
    .innerJoin(challenges, eq(challengeMembers.challengeId, challenges.id))
    .where(and(eq(challengeMembers.userId, userId), eq(challenges.kind, "bingo"), lte(challenges.startsOn, today), gte(challenges.endsOn, daysBefore(today, GRACE_DAYS))));
  for (const { c } of mine) await fillCard(db, userId, c, today);
}

export async function bingoBoard(db: DbLike, userId: string, c: Challenge, today: string = todayUtc()): Promise<BingoBoard> {
  if (c.kind !== "bingo" || !c.card) throw invalid("That isn't a bingo challenge");
  const card = c.card;
  const size = cardSize(card);
  const squares = await squaresFor(db, c.id, [userId]);
  const finishedIds = [...((await finishedIn(db, [userId], c.startsOn, c.endsOn)).get(userId)?.keys() ?? [])];

  // The library, for planning, minus what was read in the window.
  const { libraryIds, statusOf } = await unreadLibrary(db, userId, new Set(finishedIds));

  const books = await booksFor(db, userId, c, [...finishedIds, ...libraryIds, ...squares.map((s) => s.workId)], today);
  const byWork = new Map(books.map((b) => [b.workId, b]));
  const taken = new Set(squares.map((s) => s.square));
  const placed: PlacedSquare[] = squares.flatMap((s) => {
    const b = byWork.get(s.workId);
    if (!b) return [];
    const fits = fittingSquares(card, b.facts).filter((i) => !taken.has(i));
    return [{ square: s.square, workId: s.workId, title: b.title, author: b.author, coverUrl: b.coverUrl, genre: b.genre, counts: b.finished, auto: s.auto, fits }];
  });
  const onCard = new Set(squares.map((s) => s.workId));
  const candidate = (b: BookInfo): BingoCandidate => ({
    workId: b.workId,
    title: b.title,
    author: b.author,
    coverUrl: b.coverUrl,
    genre: b.genre,
    fits: fittingSquares(card, b.facts).filter((i) => !taken.has(i)),
  });
  const finished = finishedIds
    .flatMap((id) => (byWork.has(id) && !onCard.has(id) ? [candidate(byWork.get(id)!)] : []))
    .sort((a, b) => b.fits.length - a.fits.length || a.title.localeCompare(b.title));
  const planned = libraryIds
    .flatMap((id) => (byWork.has(id) && !onCard.has(id) ? [candidate(byWork.get(id)!)] : []))
    .sort(
      (a, b) =>
        (PLAN_ORDER[statusOf.get(a.workId) ?? ""] ?? 3) - (PLAN_ORDER[statusOf.get(b.workId) ?? ""] ?? 3) ||
        b.fits.length - a.fits.length ||
        a.title.localeCompare(b.title),
    );
  const filled = new Set(placed.filter((p) => p.counts).map((p) => p.square));
  const maybe = takesFinishes(c, today) ? [...finishedIds, ...libraryIds] : [];
  const looked = maybe.length ? await db.$count(bookChecks, and(inArray(bookChecks.workId, maybe), eq(bookChecks.version, CHECK_VERSION))) : 0;
  return { card, size, placed, lines: completedLines(filled, size), finished, planned, waiting: maybe.length - looked };
}

/**
 * Puts a book on a square. Any book will do: one finished in the window counts straight away,
 * anything else is planned until it's finished.
 */
export async function placeBook(db: DbLike, userId: string, challengeId: string, square: number, workId: string, opts: { readOn?: string | null; move?: boolean; now?: Date } = {}) {
  const { challenge: c, member } = await visibleChallenge(db, userId, challengeId);
  if (!member) throw invalid("Join the challenge first");
  if (c.kind !== "bingo" || !c.card) throw invalid("That isn't a bingo challenge");
  if (!Number.isInteger(square) || c.card[square] === undefined || square === freeSquare(cardSize(c.card))) throw invalid("Pick a square on the card");
  const work = await db.query.works.findFirst({ where: eq(works.id, workId), columns: { id: true } });
  if (!work) throw notFound("Book");
  const elsewhere = await db.query.bingoSquares.findFirst({
    where: and(eq(bingoSquares.challengeId, c.id), eq(bingoSquares.userId, userId), eq(bingoSquares.workId, workId)),
  });
  if (elsewhere && elsewhere.square !== square && !elsewhere.auto && !opts.move) throw conflict(`That book is already on “${category(c.card[elsewhere.square]!)?.label ?? "another square"}”`);
  if (opts.readOn) await recordReadIn(db, userId, c, workId, opts.readOn, opts.now);
  const mine = and(eq(bingoSquares.challengeId, c.id), eq(bingoSquares.userId, userId));
  await db.transaction(async (tx) => {
    // Off the square it was on, and whatever was on the new one makes way.
    await tx.delete(bingoSquares).where(and(mine, or(eq(bingoSquares.workId, workId), eq(bingoSquares.square, square))));
    await tx.insert(bingoSquares).values({ challengeId: c.id, userId, square, workId });
    await tx.delete(bingoSkips).where(and(eq(bingoSkips.challengeId, c.id), eq(bingoSkips.userId, userId), eq(bingoSkips.workId, workId)));
  });
}

/**
 * "I've read it already": logs a finished read on the given day so a book placed on the card counts.
 * A book already finished in the window is left alone; one read before gets a fresh read.
 */
async function recordReadIn(db: DbLike, userId: string, c: Challenge, workId: string, readOn: string, now = new Date()) {
  const day = parseDate(readOn);
  if (!day) throw invalid("Pick the day you finished it");
  if (day < c.startsOn || day > c.endsOn) throw invalid("Only books finished during the challenge count. Pick a day inside it, or plan the book instead");
  const already = (await finishedIn(db, [userId], c.startsOn, c.endsOn)).get(userId)?.has(workId);
  if (already) return;
  const status = await getStatus(db, userId, workId);
  if (status === "read" || status === "dnf") await startReread(db, userId, workId, { date: day, now });
  await setStatus(db, userId, workId, "read", { date: day, now });
}

export async function clearSquare(db: DbLike, userId: string, challengeId: string, square: number) {
  const here = and(eq(bingoSquares.challengeId, challengeId), eq(bingoSquares.userId, userId), eq(bingoSquares.square, square));
  await db.transaction(async (tx) => {
    const [off] = await tx.delete(bingoSquares).where(here).returning();
    const c = off && (await tx.query.challenges.findFirst({ where: eq(challenges.id, challengeId) }));
    if (!off || !c) return;
    // A plan dropped is only that; a book they read and took off shouldn't come straight back.
    const read = (await finishedIn(tx, [userId], c.startsOn, c.endsOn)).get(userId)?.has(off.workId);
    if (read) await tx.insert(bingoSkips).values({ challengeId, userId, workId: off.workId }).onConflictDoNothing();
  });
}

export type PlannedFromList = { placed: { square: number; title: string }[]; left: number };

/**
 * Plans the unread books of one of the reader's lists on the open squares of their card, as many as will fit.
 * Squares only the reader can judge are left for them.
 */
export async function planFromList(db: DbLike, userId: string, challengeId: string, listId: string, today: string = todayUtc()): Promise<PlannedFromList> {
  const { challenge: c, member } = await visibleChallenge(db, userId, challengeId);
  if (!member) throw invalid("Join the challenge first");
  if (c.kind !== "bingo" || !c.card) throw invalid("That isn't a bingo challenge");
  if (c.endsOn < today) throw conflict("That challenge has ended");
  const card = c.card;
  const { list } = await visibleList(db, userId, listId);
  const ids = list.items.map((i) => i.workId);
  const [squares, state] = await Promise.all([squaresFor(db, c.id, [userId]), listBooks(db, userId, ids)]);
  const taken = new Set(squares.map((s) => s.square));
  const onCard = new Set(squares.map((s) => s.workId));
  const unread = ids.filter((w) => !onCard.has(w) && !state.get(w)?.read && state.get(w)?.status !== "dnf");
  if (unread.length === 0) throw invalid(ids.length ? "You've read the books on that list, or they're on your card already" : "That list is empty");
  const infos = new Map((await booksFor(db, userId, c, unread, today)).map((b) => [b.workId, b]));
  const books = unread.flatMap((w) => {
    const b = infos.get(w);
    if (!b) return [];
    const sure = certainSquares(card, b.facts).filter((i) => !taken.has(i));
    const open = sure.length ? sure : fittingSquares(card, b.facts).filter((i) => !taken.has(i));
    return open.length ? [{ workId: w, squares: open }] : [];
  });
  const demand = new Map<number, number>();
  for (const b of books) for (const i of b.squares) demand.set(i, (demand.get(i) ?? 0) + 1);
  const put = [...assignSquares(cardSize(card), taken, books, demand)];
  if (put.length > 0) await db.insert(bingoSquares).values(put.map(([workId, square]) => ({ challengeId: c.id, userId, square, workId }))).onConflictDoNothing();
  return { placed: put.map(([w, square]) => ({ square, title: infos.get(w)!.title })), left: unread.length - put.length };
}

/** Takes planned books off again. Ones that count by now stay. */
export async function clearPlans(db: DbLike, userId: string, challengeId: string, squares: number[]) {
  const { challenge: c } = await visibleChallenge(db, userId, challengeId);
  const wanted = new Set(squares);
  const finished = (await finishedIn(db, [userId], c.startsOn, c.endsOn)).get(userId);
  for (const s of await squaresFor(db, c.id, [userId])) {
    if (wanted.has(s.square) && !finished?.has(s.workId)) {
      await db.delete(bingoSquares).where(and(eq(bingoSquares.challengeId, c.id), eq(bingoSquares.userId, userId), eq(bingoSquares.square, s.square)));
    }
  }
}

export type BookChallengeNote =
  | { kind: "counts"; challengeId: string; title: string }
  /** On a list challenge, or of the right kind, and not finished yet. */
  | { kind: "wanted"; challengeId: string; title: string }
  /** Finished, and it might be what the challenge asks for: the reader says. */
  | { kind: "ask"; challengeId: string; title: string; theme: string }
  | {
      kind: "bingo";
      challengeId: string;
      title: string;
      /** Finished in the window: placing it counts. Otherwise it would be planned. */
      finished: boolean;
      squares: { square: number; label: string }[];
      placedOn: string | null;
      /** The square it's on, and whether Readmoth chose it. */
      square: number | null;
      auto: boolean;
    };

/**
 * For the book page: the reader's running challenges this book counts toward, and bingo squares it
 * could fill, or be planned for if it isn't read yet.
 */
export async function bookInChallenges(db: DbLike, userId: string, workId: string, today: string = todayUtc()): Promise<BookChallengeNote[]> {
  const mine = await db
    .select({ c: challenges })
    .from(challengeMembers)
    .innerJoin(challenges, eq(challengeMembers.challengeId, challenges.id))
    .where(and(eq(challengeMembers.userId, userId), gte(challenges.endsOn, daysBefore(today, GRACE_DAYS))));
  const notes: BookChallengeNote[] = [];
  for (const { c } of mine) {
    const [book] = await booksFor(db, userId, c, [workId], today);
    // A challenge that has just ended still takes a finish logged late, but nothing new.
    if (!book || (c.endsOn < today && !book.finished)) continue;
    if (book.finished && c.kind === "books") notes.push({ kind: "counts", challengeId: c.id, title: c.title });
    if (book.finished && c.kind === "shelf" && (await ownedBefore(db, [userId], [workId], c.startsOn)).size > 0) {
      notes.push({ kind: "counts", challengeId: c.id, title: c.title });
    }
    if (book.finished && c.kind === "theme" && c.theme) {
      if ((await themeCounter(db, c, [userId], [workId]))(userId, workId)) notes.push({ kind: "counts", challengeId: c.id, title: c.title });
    }
    if (c.kind === "list") {
      const ids = await challengeBookIds(db, c.id);
      const finished = await finishedIn(db, [userId], c.startsOn, c.endsOn);
      if ((await linkedTo(db, userId, workId)).some((w) => ids.includes(w))) {
        const counts = book.finished || [...(await readFromList(db, ids, [userId], finished)).get(userId)!].includes(workId);
        notes.push({ kind: counts ? "counts" : "wanted", challengeId: c.id, title: c.title });
      }
    }
    if (c.kind === "custom") {
      const says = (await customCounter(db, c, userId, [workId]))(workId);
      if (book.finished && says.counts) notes.push({ kind: "counts", challengeId: c.id, title: c.title });
      else if (book.finished && !says.byReader && says.unsure) notes.push({ kind: "ask", challengeId: c.id, title: c.title, theme: c.theme ?? "" });
      else if (!book.finished && says.counts) notes.push({ kind: "wanted", challengeId: c.id, title: c.title });
    }
    if (c.kind === "bingo" && c.card) {
      const squares = await squaresFor(db, c.id, [userId]);
      const placed = squares.find((s) => s.workId === workId);
      const taken = new Set(squares.map((s) => s.square));
      const fits = fittingSquares(c.card, book.facts).filter((i) => !taken.has(i));
      // An unread book with no square to suggest and nothing placed isn't worth a mention.
      if (!book.finished && !placed && fits.length === 0) continue;
      notes.push({
        kind: "bingo",
        challengeId: c.id,
        title: c.title,
        finished: book.finished,
        squares: fits.map((i) => ({ square: i, label: category(c.card![i]!)?.label ?? "" })),
        placedOn: placed ? (category(c.card[placed.square]!)?.label ?? null) : null,
        square: placed?.square ?? null,
        auto: placed?.auto ?? false,
      });
    }
  }
  return notes;
}

/** A book and the ones this reader says are the same. */
async function linkedTo(db: DbLike, userId: string, workId: string) {
  const rows = await db.query.sameBooks.findMany({ where: and(eq(sameBooks.userId, userId), or(eq(sameBooks.workA, workId), eq(sameBooks.workB, workId))) });
  return [workId, ...rows.map((l) => (l.workA === workId ? l.workB : l.workA))];
}

/** What's on a reading list challenge, for someone deciding whether to join. */
export async function challengeTitles(db: DbLike, challengeId: string) {
  const rows = await db.select({ title: works.title }).from(challengeBooks).innerJoin(works, eq(challengeBooks.workId, works.id)).where(eq(challengeBooks.challengeId, challengeId)).orderBy(asc(challengeBooks.position));
  return rows.map((r) => r.title);
}

// ─── Reading list challenges ─────────────────────────────────────────────────

export type ListBoardBook = ThemeBook & {
  /** Finished during the challenge. */
  read: boolean;
  /** Finished some other time: it needs another read to count. */
  readBefore: boolean;
  reading: boolean;
  owned: boolean;
  /** Others in the challenge who've finished it. */
  readers: string[];
};

/** The challenge's books, with where the viewer stands on each and who else has read it. */
export async function listBoard(db: DbLike, viewer: string, c: Challenge): Promise<ListBoardBook[]> {
  if (c.kind !== "list") throw invalid("That isn't a reading list challenge");
  const ids = await challengeBookIds(db, c.id);
  if (ids.length === 0) return [];
  const hidden = await blockedAround(db, viewer);
  const members = (
    await db
      .select({ userId: challengeMembers.userId, name: user.name, handle: user.handle })
      .from(challengeMembers)
      .innerJoin(user, eq(challengeMembers.userId, user.id))
      .where(eq(challengeMembers.challengeId, c.id))
      .orderBy(asc(challengeMembers.joinedAt))
  ).filter((m) => !hidden.has(m.userId));
  const people = members.map((m) => m.userId);
  const [read, mine, ws, tags] = await Promise.all([
    finishedIn(db, people, c.startsOn, c.endsOn).then((f) => readFromList(db, ids, people, f)),
    listBooks(db, viewer, ids),
    db.query.works.findMany({ where: inArray(works.id, ids), with: { editions: true } }),
    genreTagsOf(db, viewer, ids),
  ]);
  const byId = new Map(ws.map((w) => [w.id, w]));
  return ids.flatMap((id) => {
    const w = byId.get(id);
    if (!w) return [];
    const done = read.get(viewer)?.has(id) ?? false;
    return [
      {
        workId: id,
        title: w.title,
        author: w.authors[0] ?? null,
        coverUrl: w.editions.find((e) => e.coverUrl)?.coverUrl ?? null,
        genre: genreOf({ title: w.title, year: w.firstPublishYear, subjects: w.subjects }, tags.get(id)),
        read: done,
        readBefore: !done && Boolean(mine.get(id)?.read),
        reading: mine.get(id)?.status === "reading",
        owned: Boolean(mine.get(id)?.owned),
        readers: members.filter((m) => m.userId !== viewer && read.get(m.userId)?.has(id)).map((m) => shortName(m)),
      },
    ];
  });
}

// ─── Challenges with a theme of the reader's own ─────────────────────────────

/** What counts, in words; null when everyone judges for themselves. */
export const whatCounts = (c: Pick<Challenge, "kind" | "rule">) => (c.kind === "custom" && c.rule ? describeRule(c.rule) : null);

/** Whether a book counts for one reader: their own say first, else what the challenge's words mean. */
async function customCounter(db: DbLike, c: Challenge, userId: string, workIds: string[], today: string = todayUtc()) {
  const [books, own] = await Promise.all([
    c.rule ? booksFor(db, userId, c, workIds, today) : Promise.resolve([] as BookInfo[]),
    workIds.length
      ? db.select().from(challengeCounts).where(and(eq(challengeCounts.challengeId, c.id), eq(challengeCounts.userId, userId), inArray(challengeCounts.workId, workIds)))
      : Promise.resolve([] as (typeof challengeCounts.$inferSelect)[]),
  ]);
  const said = new Map(own.map((o) => [o.workId, o.counts]));
  const facts = new Map(books.map((b) => [b.workId, b.facts]));
  return (workId: string) => {
    const b = facts.get(workId);
    // Without a rule nothing is ruled out; the reader is asked.
    const verdict = c.rule && b ? judgeRule(c.rule, b) : c.rule ? ("no" as const) : ("maybe" as const);
    const mine = said.get(workId);
    // Worth asking the reader about, once they've finished it: it may fit, or nobody knows the book.
    const unsure = !c.rule || (b !== undefined && judgeRule(c.rule, b, "maybe") === "maybe");
    return { counts: mine ?? verdict === "yes", byReader: mine !== undefined, verdict, unsure };
  };
}

async function customBoard(db: DbLike, userId: string, c: Challenge): Promise<ThemeBoard> {
  const finishedIds = [...((await finishedIn(db, [userId], c.startsOn, c.endsOn)).get(userId)?.keys() ?? [])];
  const { libraryIds } = await unreadLibrary(db, userId, new Set(finishedIds));
  const all = [...finishedIds, ...(c.rule ? libraryIds : [])];
  const [says, infos, looked] = await Promise.all([
    customCounter(db, c, userId, all),
    booksFor(db, userId, c, all, todayUtc()),
    c.rule && libraryIds.length ? db.select({ id: bookChecks.workId }).from(bookChecks).where(and(inArray(bookChecks.workId, libraryIds), eq(bookChecks.version, CHECK_VERSION))) : Promise.resolve([]),
  ]);
  const info = new Map(infos.map((b) => [b.workId, { workId: b.workId, title: b.title, author: b.author, coverUrl: b.coverUrl, genre: b.genre }]));
  const byTitle = (a: ThemeBook, b: ThemeBook) => a.title.localeCompare(b.title);
  const pick = (ids: string[], keep: (w: string) => boolean) => ids.filter((w) => info.has(w) && keep(w)).map((w) => info.get(w)!).sort(byTitle);
  return {
    counted: pick(finishedIds, (w) => says(w).counts).map((b) => ({ ...b, byReader: says(b.workId).byReader })),
    others: pick(finishedIds, (w) => !says(w).counts),
    // Sure ones first, then ones that might fit.
    suggestions: [...pick(libraryIds, (w) => says(w).verdict === "yes"), ...pick(libraryIds, (w) => c.rule !== null && says(w).verdict === "maybe")].slice(0, 8),
    waiting: c.rule ? libraryIds.length - looked.length : 0,
  };
}

// ─── Monthly (theme) challenges ──────────────────────────────────────────────

const themeBadge = (c: Challenge) => {
  const badge = c.theme ? BADGE_BY_ID.get(c.theme) : undefined;
  if (c.kind !== "theme" || !badge) throw invalid("That isn't a monthly challenge");
  return badge;
};

/** Which of these works fit the challenge's genre by their details, judged as finished today. */
async function worksFitting(db: DbLike, c: Challenge, workIds: string[]) {
  const badge = themeBadge(c);
  if (workIds.length === 0) return new Set<string>();
  const ws = await db.query.works.findMany({ where: inArray(works.id, workIds), with: { editions: true } });
  return new Set(
    ws
      .filter((w) => {
        const edition = w.editions.find((e) => e.pageCount) ?? w.editions[0];
        return badgeMatches(badge, {
          title: edition?.title || w.title,
          pages: edition?.pageCount ?? null,
          year: w.firstPublishYear,
          subjects: w.subjects,
          language: edition?.language ?? null,
          ownedSince: null, ...NO_HISTORY,
          finishedOn: c.startsOn,
        });
      })
      .map((w) => w.id),
  );
}

/**
 * Whether a book counts toward a monthly challenge for a reader: their own say on the book's genre
 * (from the book page or "It fits") wins; otherwise its details decide. Books counted with "It fits"
 * before genres could be set keep counting.
 */
async function themeCounter(db: DbLike, c: Challenge, userIds: string[], workIds: string[]) {
  const badge = themeBadge(c);
  const [fits, picks, tags] = await Promise.all([
    worksFitting(db, c, workIds),
    squaresFor(db, c.id, userIds),
    userIds.length && workIds.length
      ? db
          .select()
          .from(genreTags)
          .where(and(inArray(genreTags.userId, userIds), inArray(genreTags.workId, workIds), eq(genreTags.badgeId, badge.id)))
      : Promise.resolve([] as (typeof genreTags.$inferSelect)[]),
  ]);
  const tagOf = new Map(tags.map((t) => [`${t.userId}:${t.workId}`, t.fits]));
  const picked = new Set(picks.map((p) => `${p.userId}:${p.workId}`));
  const counts = (userId: string, workId: string) => tagOf.get(`${userId}:${workId}`) ?? (fits.has(workId) || picked.has(`${userId}:${workId}`));
  return Object.assign(counts, { auto: (workId: string) => fits.has(workId) });
}

export type ThemeBook = { workId: string; title: string; author: string | null; coverUrl: string | null; genre: Genre };

export type ThemeBoard = {
  /** Finished this month and counting: by genre, or because the reader said it fits. */
  counted: (ThemeBook & { byReader: boolean })[];
  /** Finished this month but not counted: the reader can say it fits. */
  others: ThemeBook[];
  /** Unread books in the library that fit the genre. */
  suggestions: ThemeBook[];
  /** Unread books nobody has looked at yet, so they may still turn out to fit. */
  waiting: number;
};

export async function themeBoard(db: DbLike, userId: string, c: Challenge): Promise<ThemeBoard> {
  if (c.kind === "custom") return customBoard(db, userId, c);
  themeBadge(c);
  const finishedIds = [...((await finishedIn(db, [userId], c.startsOn, c.endsOn)).get(userId)?.keys() ?? [])];
  const [ownedRows, statuses] = await Promise.all([
    db.selectDistinct({ workId: editions.workId }).from(copies).innerJoin(editions, eq(copies.editionId, editions.id)).where(eq(copies.userId, userId)),
    db.select({ workId: readingStatus.workId, status: readingStatus.status }).from(readingStatus).where(eq(readingStatus.userId, userId)),
  ]);
  const done = new Set(statuses.filter((s) => s.status === "read" || s.status === "dnf").map((s) => s.workId));
  const finishedSet = new Set(finishedIds);
  const unread = [...new Set([...ownedRows.map((r) => r.workId), ...statuses.filter((s) => s.status === "want_to_read" || s.status === "reading" || s.status === "paused").map((s) => s.workId)])].filter(
    (w) => !done.has(w) && !finishedSet.has(w),
  );
  const counts = await themeCounter(db, c, [userId], [...finishedIds, ...unread]);
  const fits = (w: string) => counts(userId, w);
  const ids = [...new Set([...finishedIds, ...unread.filter(fits)])];
  const ws = ids.length ? await db.query.works.findMany({ where: inArray(works.id, ids), with: { editions: true } }) : [];
  const tags = await genreTagsOf(db, userId, ids);
  const info = new Map(
    ws.map((w) => [
      w.id,
      { genre: genreOf({ title: w.title, year: w.firstPublishYear, subjects: w.subjects }, tags.get(w.id)), workId: w.id, title: w.title, author: w.authors[0] ?? null, coverUrl: w.editions.find((e) => e.coverUrl)?.coverUrl ?? null } satisfies ThemeBook,
    ]),
  );
  const byTitle = (a: ThemeBook, b: ThemeBook) => a.title.localeCompare(b.title);
  return {
    counted: finishedIds
      .filter((w) => info.has(w) && fits(w))
      .map((w) => ({ ...info.get(w)!, byReader: !counts.auto(w) }))
      .sort(byTitle),
    others: finishedIds.filter((w) => info.has(w) && !fits(w)).map((w) => info.get(w)!).sort(byTitle),
    suggestions: unread.filter((w) => fits(w) && info.has(w)).map((w) => info.get(w)!).sort(byTitle).slice(0, 8),
    waiting: 0,
  };
}

/** "It fits": counts a book finished this month that the genre rules missed. */
export async function countForTheme(db: DbLike, userId: string, challengeId: string, workId: string, fits: boolean) {
  const { challenge: c, member } = await visibleChallenge(db, userId, challengeId);
  if (!member) throw invalid("Join the challenge first");
  if (fits && !(await finishedIn(db, [userId], c.startsOn, c.endsOn)).get(userId)?.has(workId)) {
    throw invalid(c.kind === "theme" ? "Only books finished this month can count" : "Only books finished during the challenge can count");
  }
  if (c.kind === "custom") {
    const key = and(eq(challengeCounts.challengeId, c.id), eq(challengeCounts.userId, userId), eq(challengeCounts.workId, workId));
    await db.delete(challengeCounts).where(key);
    // Saying what Readmoth thinks anyway needs no exception.
    const { counts } = (await customCounter(db, c, userId, [workId]))(workId);
    if (counts !== fits || !c.rule) await db.insert(challengeCounts).values({ challengeId: c.id, userId, workId, counts: fits });
    return;
  }
  const badge = themeBadge(c);
  // "It fits" and "Doesn't fit" are the reader's say on the book's genre, the same as on the book
  // page, so the badge follows too. Saying what the details already say clears the override.
  const auto = (await worksFitting(db, c, [workId])).has(workId);
  await setGenreTag(db, userId, workId, badge.id, fits === auto ? null : fits);
  // Counts made before genres could be set are folded into the genre.
  await db.delete(bingoSquares).where(and(eq(bingoSquares.challengeId, c.id), eq(bingoSquares.userId, userId), eq(bingoSquares.workId, workId)));
}

// ─── Featured challenges ─────────────────────────────────────────────────────

/**
 * Readmoth's own challenges for the year, created on boot if missing. From November the
 * next year's appear too, so people can sign up before New Year.
 */
export async function ensureFeaturedChallenges(db: DbLike, today: string = todayUtc()) {
  const year = Number(today.slice(0, 4));
  const years = Number(today.slice(5, 7)) >= 11 ? [year, year + 1] : [year];
  for (const y of years) {
    const window = { startsOn: `${y}-01-01`, endsOn: `${y}-12-31` };
    const wanted = [
      { featuredSlug: `books-${y}`, kind: "books" as const, title: `Read 24 books in ${y}`, target: 24, card: null, theme: null },
      { featuredSlug: `shelf-${y}`, kind: "shelf" as const, title: `Read your shelf: 12 in ${y}`, target: 12, card: null, theme: null },
      // The same card every boot: seeded by year, so it never reshuffles under people.
      { featuredSlug: `bingo-${y}`, kind: "bingo" as const, title: `${y} Book Bingo`, target: null, card: randomCard("classic" as ThemeId, 5, seededRng(y)), theme: "classic" },
    ];
    for (const f of wanted) {
      await db
        .insert(challenges)
        .values({ ...f, ...window, ownerId: null, joinCode: newJoinCode() })
        .onConflictDoNothing({ target: challenges.featuredSlug });
    }
  }
  // This month's challenge, and from the 20th next month's, so people can sign up ahead.
  const month = today.slice(0, 7);
  const next = new Date(Date.UTC(year, Number(today.slice(5, 7)), 1)).toISOString().slice(0, 7);
  for (const ym of Number(today.slice(8, 10)) >= 20 ? [month, next] : [month]) {
    await db
      .insert(challenges)
      .values({ ...monthlyFor(ym), kind: "theme", card: null, ownerId: null, joinCode: newJoinCode() })
      .onConflictDoNothing({ target: challenges.featuredSlug });
  }
}

