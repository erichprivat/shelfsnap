import { and, asc, eq, gt, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import type { Db, DbLike } from "@/db";
import { copies, editions, snapSessions, snapSpines, type SpineCandidate } from "@/db/schema";
import type { DetectedSpine, SpineReader } from "@/sources/spine-reader";
import { SpineReaderError } from "@/sources/spine-reader";
import { createManualBook, getVisibleEdition, searchLocal, upsertBook, type BookRecord, type CatalogueSource } from "./catalogue";
import { conflict, invalid, notFound } from "./errors";
import { getOwnedLocation } from "./locations";
import { settleRead } from "./snap-budget";
import { recordUsage, type TokenUsage } from "./usage";
import { positionBetween } from "./ordering";
import { isSameTitle, mainTitle, normalizeText, stripSeries, subtitleOf, tokenCoverage, tokens, workMatchKey } from "./text";

export const MAX_SNAP_BYTES = 20 * 1024 * 1024;
const ACCEPTED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);

export const CONFIDENT = 0.8;
export const MARGIN = 0.15;
export const PLAUSIBLE = 0.45;
/** Author evidence when the spine shows the surname but not the full name. */
const SURNAME_ONLY = 0.9;
const CANDIDATES_PER_SPINE = 4;
/** Photos of snaps nobody finished reviewing are deleted after this long. */
export const PHOTO_RETENTION_MS = 7 * 24 * 3_600_000;
export const PHOTO_GONE = "This photo is no longer stored. Take a new one.";
export const NOT_A_SHELF = "That doesn't look like a bookshelf. Snap the spines of your books, close enough to read the titles.";

type Session = typeof snapSessions.$inferSelect;

export function validateSnapUpload(file: { size: number; type: string }) {
  if (file.size === 0) throw invalid("That photo is empty");
  if (file.size > MAX_SNAP_BYTES) throw invalid("That photo is too large (20 MB max)");
  if (!ACCEPTED_TYPES.has(file.type)) throw invalid("Upload a JPEG, PNG, WebP or HEIC photo");
}

export async function getOwnedSession(db: DbLike, userId: string, id: string): Promise<Session> {
  const s = await db.query.snapSessions.findFirst({ where: and(eq(snapSessions.id, id), eq(snapSessions.userId, userId)) });
  if (!s) throw notFound("Snap");
  return s;
}

export async function createSnapSession(db: DbLike, userId: string, input: { imagePath: string; locationId: string | null }) {
  if (input.locationId) await getOwnedLocation(db, userId, input.locationId);
  const [row] = await db
    .insert(snapSessions)
    .values({ userId, locationId: input.locationId, imagePath: input.imagePath, status: "processing" })
    .returning();
  return row!;
}

/** `book` names it for grouping: candidates that are the same book under different catalogue records count once. */
type Scored = { editionId: string; workId: string; score: number; book: BookName };
type BookName = { title: string; key: string };
/** A confirmed candidate marked `again` is a copy the reader asked for on top of one they own. */
type Candidate = SpineCandidate & { again?: boolean };

/**
 * Scores a candidate against what's printed on the spine. The title carries
 * most of the weight; the author confirms it. A truncated spine ("THE REMAINS
 * OF THE") can reach "ambiguous" but never "confident" on its own.
 */
export function scoreCandidate(
  spine: Pick<DetectedSpine, "text" | "title" | "author">,
  cand: { title: string; authors: string[]; editionTitles?: string[] },
) {
  // A translated edition ("The Plague") sits under a work titled in the original ("La Peste").
  const titles = [cand.title, ...(cand.editionTitles ?? [])];
  return Math.max(...titles.map((t) => scoreTitle(spine, mainTitle(t), cand.authors) * volumeFit(spine, t, cand.authors)));
}

/**
 * Books of a series share a main title, so the rest decides: with more title on the spine than the main title, a
 * candidate whose own subtitle isn't there is probably another volume.
 */
function volumeFit(spine: Pick<DetectedSpine, "title">, title: string, authors: string[]) {
  const rest = subtitleOf(title);
  if (!rest || !spine.title) return 1;
  const known = new Set([...tokens(mainTitle(title)), ...authors.flatMap(tokens)]);
  const extra = tokens(spine.title).filter((t) => !known.has(t));
  return extra.length > 0 && tokenCoverage(extra.join(" "), rest) < 0.5 && tokenCoverage(rest, extra.join(" ")) < 0.5 ? 0.7 : 1;
}

function scoreTitle(spine: Pick<DetectedSpine, "text" | "title" | "author">, title: string, authors: string[]) {
  // A record titled after its author ("Stefan Zweig", a collected volume) can't be matched by the byline.
  const authorWords = new Set(authors.flatMap(tokens));
  if (tokens(title).every((t) => authorWords.has(t))) return 0;
  const observed = [spine.text, spine.title, spine.author].filter(Boolean).join(" ");
  const recall = tokenCoverage(observed, title);
  if (recall === 0) return 0;
  const precision = tokenCoverage(title, spine.title ?? spine.text);
  const titleScore = recall >= 0.5 ? Math.max(recall, 0.6 * precision) : recall;

  const titleWords = new Set(tokens(title));
  const leftover = tokens(observed).filter((t) => !titleWords.has(t));
  // Nothing on the spine besides the title: the author is unknown, not contradicted.
  if (authors.length === 0 || (leftover.length === 0 && !spine.author)) return titleScore * 0.85;
  // Records often list a co-author, editor or translator first; any of them on the spine counts.
  // Spines usually print only the surname ("SCHACHNOVELLE ZWEIG"): that's nearly as good as the full name,
  // as long as it's printed beside the title rather than being a word of it.
  const besideTitle = leftover.join(" ");
  const authorScore = Math.max(
    ...authors.map((a) => {
      const surname = tokens(a).at(-1);
      const onSpine = surname && surname.length >= 3 && tokenCoverage(besideTitle, surname) === 1 ? SURNAME_ONLY : 0;
      return Math.max(tokenCoverage(observed, a), onSpine);
    }),
  );
  // A one-word title ("Sult") is weak evidence alone; let the author decide.
  const titleWeight = titleWords.size <= 1 ? 0.55 : 0.75;
  return titleScore * titleWeight + authorScore * (1 - titleWeight);
}

export type SpineState = (typeof snapSpines.$inferSelect)["state"];

export function classify(scored: { score: number }[], ownsTop: boolean): SpineState {
  const [best, second] = scored;
  if (!best || best.score < PLAUSIBLE) return "unmatched";
  const clear = best.score >= CONFIDENT && best.score - (second?.score ?? 0) >= MARGIN;
  if (!clear) return "ambiguous";
  return ownsTop ? "duplicate" : "matched";
}

type RemoteHit = { rec: BookRecord; score: number };

/** Thrown inside matching when the catalogue is down, so the rest of the shelf doesn't wait on it too. */
class CatalogueUnreachable extends Error {}

/**
 * Asks the catalogue in up to three ways, stopping once a hit is confident:
 * free text, then title + author fields, then title alone. Free text misses
 * punctuation-heavy titles; the structured search finds them.
 */
async function remoteCandidates(catalogue: CatalogueSource, spine: DetectedSpine): Promise<RemoteHit[]> {
  const freeText = spine.title ? [spine.title, spine.author].filter(Boolean).join(" ") : spine.text;
  const attempts: (() => Promise<BookRecord[]>)[] = [() => catalogue.search(freeText, 6)];
  if (spine.title) {
    if (spine.author) attempts.push(() => catalogue.searchByTitle(spine.title!, spine.author, 6));
    attempts.push(() => catalogue.searchByTitle(spine.title!, null, 6));
  }
  const hits: RemoteHit[] = [];
  for (const attempt of attempts) {
    let recs: BookRecord[];
    try {
      recs = await attempt();
    } catch (e) {
      // The source already retried; report the outage instead of passing it off as "no match".
      console.error("Catalogue lookup failed", e);
      throw new CatalogueUnreachable();
    }
    for (const rec of recs) {
      const score = scoreCandidate(spine, { ...rec, editionTitles: rec.edition?.title ? [rec.edition.title] : [] });
      if (score >= PLAUSIBLE / 2) hits.push({ rec, score });
    }
    if (hits.some((h) => h.score >= CONFIDENT)) break;
  }
  return hits;
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const authorPrefix = (author: string) =>
  new RegExp(`^${author.trim().split(/[\s.]+/).filter(Boolean).map(escapeRegExp).join("[\\s.]+")}[\\s.,:–—-]+`, "i");

/** A candidate's title and the author actually printed on the spine (records order co-authors differently). */
function bookName(spine: DetectedSpine, title: string, authors: string[]): BookName {
  const observed = [spine.text, spine.title, spine.author].filter(Boolean).join(" ");
  const onSpine = authors.find((a) => tokenCoverage(observed, a) > 0) ?? authors[0] ?? "";
  // Some records bake the author into the title: "Stefan Zweig - Sternstunden der Menschheit".
  const bare = stripSeries(authors.reduce((t, a) => t.replace(authorPrefix(a), ""), title).trim() || title);
  return { title: bare, key: workMatchKey(bare, [onSpine]) };
}

const isSameName = (a: BookName, b: BookName) => a.key === b.key && isSameTitle(a.title, b.title);

/** Among volumes of one series, the ones whose subtitle the spine shows beat the ones it doesn't. */
function preferVolume(spine: DetectedSpine, scored: Scored[]) {
  const observed = [spine.text, spine.title].filter(Boolean).join(" ");
  const shown = scored.map((c) => (subtitleOf(c.book.title) ? tokenCoverage(observed, subtitleOf(c.book.title)) : 0));
  return scored.map((c, i) => {
    const best = Math.max(...scored.map((o, j) => (o.book.key === c.book.key ? shown[j]! : 0)));
    return best >= 0.5 && shown[i]! < best - 0.25 ? { ...c, score: c.score * 0.8 } : c;
  });
}

async function localCandidates(db: Db, userId: string, spine: DetectedSpine): Promise<Scored[]> {
  const local = await searchLocal(db, spine.title ?? spine.text, 8, { id: userId });
  return local.flatMap((w) => {
    const edition = w.editions.find((e) => e.isbn13) ?? w.editions[0];
    if (!edition) return [];
    const score = scoreCandidate(spine, { ...w, editionTitles: w.editions.map((e) => e.title) });
    return [{ editionId: edition.id, workId: w.id, score, book: bookName(spine, subtitleOf(edition.title) || !w.subtitle ? edition.title : `${edition.title}: ${w.subtitle}`, w.authors) }];
  });
}

/** `unreachable`: the catalogue was down, so some spines were only matched against books already stored. */
async function candidatesFor(
  db: Db,
  userId: string,
  catalogue: CatalogueSource,
  spines: DetectedSpine[],
): Promise<{ results: Scored[][]; unreachable: boolean }> {
  let unreachable = false;
  // Reads and network calls run two at a time (Open Library throttles bursts);
  // catalogue writes stay sequential so dedupe can't race.
  const gathered = await mapLimit(spines, 2, async (spine) => {
    if (tokens(spine.title ?? spine.text).length === 0) return { local: [], remote: [] };
    // A letter or two off a half-hidden spine would "match" whatever book is called that.
    if (!spine.title && spine.text.trim().length < 3) return { local: [], remote: [] };
    const local = await localCandidates(db, userId, spine);
    if (unreachable || local.some((c) => c.score >= CONFIDENT)) return { local, remote: [] };
    try {
      return { local, remote: await remoteCandidates(catalogue, spine) };
    } catch (e) {
      if (!(e instanceof CatalogueUnreachable)) throw e;
      unreachable = true;
      return { local, remote: [] };
    }
  });
  const results: Scored[][] = [];
  for (const [i, { local, remote }] of gathered.entries()) {
    const spine = spines[i]!;
    const books: Scored[] = [];
    const keep = (c: Scored) => {
      const at = books.findIndex((b) => b.workId === c.workId || isSameName(b.book, c.book));
      if (at < 0) books.push(c);
      else if (books[at]!.score < c.score) books[at] = c;
    };
    local.forEach(keep);
    for (const { rec, score } of remote) {
      const entry = await upsertBook(db, rec, { id: userId });
      keep({ ...entry, score, book: bookName(spine, rec.edition?.title ?? (rec.subtitle ? `${rec.title}: ${rec.subtitle}` : rec.title), rec.authors) });
    }
    results.push(preferVolume(spine, books).sort((a, b) => b.score - a.score).slice(0, CANDIDATES_PER_SPINE));
  }
  return { results, unreachable };
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** Of these works, the ones the reader owns — or, with `since`, added to their library after that moment. */
async function ownedWorkIds(db: DbLike, userId: string, workIds: string[], since?: Date) {
  if (workIds.length === 0) return new Set<string>();
  const rows = await db
    .selectDistinct({ workId: editions.workId })
    .from(copies)
    .innerJoin(editions, eq(copies.editionId, editions.id))
    .where(and(eq(copies.userId, userId), inArray(editions.workId, workIds), since ? gt(copies.createdAt, since) : undefined));
  return new Set(rows.map((r) => r.workId));
}

async function workIdsOf(db: DbLike, editionIds: string[]) {
  if (editionIds.length === 0) return new Map<string, string>();
  const rows = await db.select({ id: editions.id, workId: editions.workId }).from(editions).where(inArray(editions.id, editionIds));
  return new Map(rows.map((r) => [r.id, r.workId]));
}

/**
 * Matches that need a decision after all: the book was added from another photo of the shelf since this one was read,
 * or it stands twice in this photo. They become duplicates and wait for the reader. Returns how many changed.
 */
export async function markNewDuplicates(db: DbLike, userId: string, sessionId: string) {
  const session = await getOwnedSession(db, userId, sessionId);
  if (session.status !== "ready") return 0;
  const chosen = await db.query.snapSpines.findMany({
    where: and(eq(snapSpines.sessionId, sessionId), inArray(snapSpines.state, ["matched", "confirmed"])),
    orderBy: [asc(snapSpines.ordinal)],
  });
  const works = await workIdsOf(db, chosen.flatMap((s) => (s.chosenEditionId ? [s.chosenEditionId] : [])));
  const taken = await ownedWorkIds(db, userId, [...new Set(works.values())]);
  // What the reader already confirmed comes first, wherever it stands; then the first of two identical spines.
  for (const s of chosen) if (s.state === "confirmed" && s.chosenEditionId) taken.add(works.get(s.chosenEditionId)!);
  const now: string[] = [];
  for (const s of chosen) {
    if (s.state !== "matched" || !s.chosenEditionId) continue;
    const work = works.get(s.chosenEditionId)!;
    if (taken.has(work)) now.push(s.id);
    taken.add(work);
  }
  if (now.length) await db.update(snapSpines).set({ state: "duplicate" }).where(inArray(snapSpines.id, now));
  return now.length;
}

/** Reads the photo and stores one row per spine with ranked candidates. Never throws for reader failures: the session records them. */
export async function processSnap(
  db: Db,
  reader: SpineReader,
  catalogue: CatalogueSource,
  userId: string,
  sessionId: string,
  image: Uint8Array,
  /** The place this read holds in the limits (see claimRead); its real cost replaces the assumed one. */
  claimId: string | null = null,
) {
  let settled = false;
  const settle = async (usage: TokenUsage | null) => {
    settled = true;
    if (claimId) await settleRead(db, claimId, usage);
    else if (usage) await recordUsage(db, userId, sessionId, usage);
  };
  try {
    return await readAndMatch(db, reader, catalogue, userId, sessionId, image, settle);
  } finally {
    if (claimId && !settled) await settle(null);
  }
}

async function readAndMatch(
  db: Db,
  reader: SpineReader,
  catalogue: CatalogueSource,
  userId: string,
  sessionId: string,
  image: Uint8Array,
  settle: (usage: TokenUsage | null) => Promise<void>,
) {
  const session = await getOwnedSession(db, userId, sessionId);
  if (session.status !== "processing" && session.status !== "failed") return session;
  if (session.photoDeletedAt) throw invalid(PHOTO_GONE);

  let detected: DetectedSpine[];
  try {
    const result = await reader.read(image);
    await settle(result.usage);
    if (!result.isShelf) {
      // Reading the same photo again won't change the answer, so it isn't kept for a retry.
      const failed = { status: "failed" as const, error: NOT_A_SHELF, photoDeletedAt: new Date() };
      await db.update(snapSessions).set(failed).where(eq(snapSessions.id, sessionId));
      return { ...session, ...failed };
    }
    detected = result.spines;
  } catch (e) {
    console.error(`Reading snap ${sessionId} failed:`, e instanceof Error ? e.message : e, e instanceof Error && e.cause instanceof Error ? `(${e.cause.message})` : "");
    await settle(e instanceof SpineReaderError ? e.usage : null);
    const error = e instanceof SpineReaderError ? e.message : "Something went wrong reading the photo. Try again.";
    await db.update(snapSessions).set({ status: "failed", error }).where(eq(snapSessions.id, sessionId));
    return { ...session, status: "failed" as const, error };
  }

  const usable = detected.filter((d) => normalizeText(d.text).length > 0 || d.title);
  const { results: candidates, unreachable } = await candidatesFor(db, userId, catalogue, usable);
  const results = usable.map((spine, i) => ({ spine, scored: candidates[i]! }));
  const owned = await ownedWorkIds(db, userId, results.flatMap((r) => r.scored.slice(0, 1).map((s) => s.workId)));

  await db.transaction(async (tx) => {
    // The same photo read twice at once: the first result stands, along with anything the reader did to it since.
    const now = await getOwnedSession(tx, userId, sessionId);
    if (now.status !== "processing" && now.status !== "failed") return;
    await tx.delete(snapSpines).where(eq(snapSpines.sessionId, sessionId));
    for (const [ordinal, { spine, scored }] of results.entries()) {
      const state = classify(scored, scored[0] ? owned.has(scored[0].workId) : false);
      const candidates: SpineCandidate[] = scored.map((s) => ({ editionId: s.editionId, score: Math.round(s.score * 100) / 100 }));
      await tx.insert(snapSpines).values({
        sessionId,
        ordinal,
        rawText: spine.text || [spine.title, spine.author].filter(Boolean).join(" "),
        title: spine.title,
        author: spine.author,
        box: spine.box,
        state,
        candidates,
        chosenEditionId: state === "matched" || state === "duplicate" ? scored[0]!.editionId : null,
      });
    }
    await tx.update(snapSessions).set({ status: "ready", error: null, catalogueError: unreachable, matchedAt: new Date() }).where(eq(snapSessions.id, sessionId));
    await markNewDuplicates(tx, userId, sessionId);
  });
  return getOwnedSession(db, userId, sessionId);
}

/** Matching should run again by itself: the catalogue was down, or the snap predates proper matching. */
export const needsRematch = (session: Pick<Session, "status" | "catalogueError" | "matchedAt">) =>
  session.status === "ready" && (session.catalogueError || !session.matchedAt);

/** Spines the reader hasn't decided on yet; confirmed and rejected ones are left alone. */
const OPEN_STATES: SpineState[] = ["matched", "ambiguous", "unmatched", "duplicate"];

/**
 * Looks the stored spine text up in the catalogue again, without reading the photo:
 * free, and possible after the photo is deleted. For when the catalogue was down, or has learnt a book since.
 * Returns how many spines now have a confident match.
 */
export async function rematchSnap(db: Db, catalogue: CatalogueSource, userId: string, sessionId: string) {
  const session = await getOwnedSession(db, userId, sessionId);
  if (session.status === "committed") throw conflict("This shelf has already been added to your library");
  if (session.status !== "ready") throw invalid("This photo hasn't been read yet");

  const open = await db.query.snapSpines.findMany({
    where: and(eq(snapSpines.sessionId, sessionId), inArray(snapSpines.state, OPEN_STATES)),
    orderBy: [asc(snapSpines.ordinal)],
  });
  const rows = open.filter((s) => normalizeText(s.rawText).length > 0 || s.title);
  const spines: DetectedSpine[] = rows.map((s) => ({ text: s.rawText, title: s.title, author: s.author, box: s.box }));
  const { results, unreachable } = await candidatesFor(db, userId, catalogue, spines);
  const owned = await ownedWorkIds(db, userId, results.flatMap((scored) => scored.slice(0, 1).map((s) => s.workId)));

  let matched = 0;
  await db.transaction(async (tx) => {
    for (const [i, row] of rows.entries()) {
      const scored = results[i]!;
      const state = classify(scored, scored[0] ? owned.has(scored[0].workId) : false);
      if (state === "matched") matched++;
      await tx
        .update(snapSpines)
        .set({
          state,
          candidates: scored.map((s) => ({ editionId: s.editionId, score: Math.round(s.score * 100) / 100 })),
          chosenEditionId: state === "matched" || state === "duplicate" ? scored[0]!.editionId : null,
        })
        .where(and(eq(snapSpines.id, row.id), inArray(snapSpines.state, OPEN_STATES)));
    }
    matched -= await markNewDuplicates(tx, userId, sessionId);
    await tx.update(snapSessions).set({ catalogueError: unreachable, matchedAt: new Date() }).where(eq(snapSessions.id, sessionId));
  });
  return { matched, unreachable };
}

async function getOwnedSpine(db: DbLike, userId: string, spineId: string) {
  const spine = await db.query.snapSpines.findFirst({ where: eq(snapSpines.id, spineId), with: { session: true } });
  if (!spine || spine.session.userId !== userId) throw notFound("Spine");
  if (spine.session.status === "committed") throw conflict("This shelf has already been added to your library");
  if (spine.session.status !== "ready") throw invalid("This photo hasn't been read yet");
  return spine;
}

/** Confirms a spine as a specific edition: a listed candidate, or any edition the reader found by searching. */
export async function confirmSpine(db: DbLike, userId: string, spineId: string, editionId?: string) {
  await db.transaction(async (tx) => {
    const spine = await getOwnedSpine(tx, userId, spineId);
    const chosen = editionId ?? spine.chosenEditionId;
    if (!chosen) throw invalid("Pick which book this is first");
    const edition = await getVisibleEdition(tx, chosen, { id: userId });
    // The reader can see they own it and says yes anyway: that's a second copy, not a slip.
    const again = (await ownedWorkIds(tx, userId, [edition.workId])).size > 0;
    const candidates: Candidate[] = spine.candidates.map((c) => ({ editionId: c.editionId, score: c.score }));
    const own = candidates.find((c) => c.editionId === chosen);
    if (own) own.again = again;
    else if (again) candidates.push({ editionId: chosen, score: 0, again });
    await tx.update(snapSpines).set({ state: "confirmed", chosenEditionId: chosen, candidates }).where(eq(snapSpines.id, spineId));
  });
}

export async function rejectSpine(db: DbLike, userId: string, spineId: string) {
  await getOwnedSpine(db, userId, spineId);
  await db.update(snapSpines).set({ state: "rejected", chosenEditionId: null }).where(eq(snapSpines.id, spineId));
}

/** Takes a decision back: the spine is as it was when the photo had just been read. */
export async function undoSpine(db: DbLike, userId: string, spineId: string) {
  await db.transaction(async (tx) => {
    const spine = await getOwnedSpine(tx, userId, spineId);
    if (spine.state !== "rejected" && spine.state !== "confirmed") return;
    const scored = spine.candidates.map((c) => ({ editionId: c.editionId, score: c.score })).filter((c) => c.score > 0);
    const works = await workIdsOf(tx, scored.slice(0, 1).map((c) => c.editionId));
    const top = scored[0] ? works.get(scored[0].editionId) : undefined;
    const state = classify(scored, top ? (await ownedWorkIds(tx, userId, [top])).size > 0 : false);
    await tx
      .update(snapSpines)
      .set({ state, candidates: scored, chosenEditionId: state === "matched" || state === "duplicate" ? scored[0]!.editionId : null })
      .where(eq(snapSpines.id, spineId));
    await markNewDuplicates(tx, userId, spine.sessionId);
  });
}

/** One tap: confirm every confident match. Duplicates stay for an explicit decision. */
export async function confirmAllMatched(db: DbLike, userId: string, sessionId: string) {
  const session = await getOwnedSession(db, userId, sessionId);
  if (session.status !== "ready") throw invalid("This photo isn't ready for review");
  await markNewDuplicates(db, userId, sessionId);
  const res = await db
    .update(snapSpines)
    .set({ state: "confirmed" })
    .where(and(eq(snapSpines.sessionId, sessionId), eq(snapSpines.state, "matched")))
    .returning({ id: snapSpines.id });
  return res.length;
}

/**
 * Adds confirmed spines to the library as physical copies, in shelf order,
 * after whatever is already in the location. Safe to call twice.
 *
 * `skipped` counts confirmed books another photo added since; they go back to being duplicates, so the review shows
 * they weren't added. A book the reader confirmed knowing they own it is a deliberate second copy.
 * `photo` is the stored photo this commit made obsolete, for the caller to delete.
 */
export async function commitSnap(db: Db, userId: string, sessionId: string): Promise<{ added: number; skipped: number; photo: string | null }> {
  return db.transaction(async (tx) => {
    const session = await getOwnedSession(tx, userId, sessionId);
    if (session.status === "committed") return { added: 0, skipped: 0, photo: null };
    if (session.status !== "ready") throw invalid("This photo isn't ready for review");

    const confirmed = await tx.query.snapSpines.findMany({
      where: and(eq(snapSpines.sessionId, sessionId), eq(snapSpines.state, "confirmed")),
      orderBy: [asc(snapSpines.ordinal)],
    });
    const scope = and(
      eq(copies.userId, userId),
      session.locationId ? eq(copies.locationId, session.locationId) : isNull(copies.locationId),
    );
    const works = await workIdsOf(tx, confirmed.flatMap((s) => (s.chosenEditionId ? [s.chosenEditionId] : [])));
    const addedElsewhere = await ownedWorkIds(tx, userId, [...new Set(works.values())], session.createdAt);
    const wantsAgain = (s: (typeof confirmed)[number]) => (s.candidates as Candidate[]).some((c) => c.editionId === s.chosenEditionId && c.again);
    const toAdd = confirmed.filter((s) => s.chosenEditionId && (wantsAgain(s) || !addedElsewhere.has(works.get(s.chosenEditionId)!)));
    const left = confirmed.filter((s) => s.chosenEditionId && !toAdd.includes(s)).map((s) => s.id);
    if (left.length) await tx.update(snapSpines).set({ state: "duplicate" }).where(inArray(snapSpines.id, left));
    const [end] = await tx.select({ p: sql<number | null>`max(${copies.position})` }).from(copies).where(scope);
    let pos = end?.p ?? null;
    for (const spine of toAdd) {
      pos = positionBetween(pos, null);
      await tx.insert(copies).values({
        userId,
        editionId: spine.chosenEditionId!,
        format: "physical",
        locationId: session.locationId,
        position: pos,
      });
    }
    await tx.update(snapSessions).set({ status: "committed", photoDeletedAt: session.photoDeletedAt ?? new Date() }).where(eq(snapSessions.id, sessionId));
    return {
      added: toAdd.length,
      skipped: left.length,
      photo: session.photoDeletedAt ? null : session.imagePath,
    };
  });
}

/** Marks photos of snaps older than the retention window as deleted and returns their paths, for the caller to delete. */
export async function expireSnapPhotos(db: DbLike, now = new Date()) {
  const stale = and(isNull(snapSessions.photoDeletedAt), lt(snapSessions.createdAt, new Date(now.getTime() - PHOTO_RETENTION_MS)));
  const rows = await db.update(snapSessions).set({ photoDeletedAt: now }).where(stale).returning({ imagePath: snapSessions.imagePath });
  return rows.map((r) => r.imagePath);
}

export type BookChoice = { editionId: string } | { title: string; author?: string | null; isbn?: string | null };

async function resolveChoice(db: DbLike, userId: string, choice: BookChoice) {
  if ("editionId" in choice) {
    return (await getVisibleEdition(db, choice.editionId, { id: userId })).id;
  }
  return (await createManualBook(db, userId, choice)).editionId;
}

/** Confirms a spine as a different book: a search result, or one the user typed in. */
export async function correctSpine(db: Db, userId: string, spineId: string, choice: BookChoice) {
  await getOwnedSpine(db, userId, spineId);
  const editionId = await resolveChoice(db, userId, choice);
  await confirmSpine(db, userId, spineId, editionId);
}

/**
 * Adds a book the photo missed, right after spine `afterOrdinal` (or first when null),
 * so the shelf order on commit matches the real shelf.
 */
export async function addMissedBook(db: Db, userId: string, sessionId: string, choice: BookChoice, afterOrdinal: number | null) {
  return db.transaction(async (tx) => {
    const session = await getOwnedSession(tx, userId, sessionId);
    if (session.status === "committed") throw conflict("This shelf has already been added to your library");
    if (session.status !== "ready") throw invalid("This photo hasn't been read yet");
    const spines = await tx.query.snapSpines.findMany({ where: eq(snapSpines.sessionId, sessionId), columns: { ordinal: true } });
    const count = spines.length;
    if (afterOrdinal !== null && (!Number.isInteger(afterOrdinal) || afterOrdinal < 0 || afterOrdinal >= count)) {
      throw invalid("Pick where on the shelf it stands");
    }
    const editionId = await resolveChoice(tx, userId, choice);
    const ordinal = afterOrdinal === null ? 0 : afterOrdinal + 1;
    // Two steps so the unique (session, ordinal) index never sees a collision mid-shift.
    await tx.update(snapSpines).set({ ordinal: sql`${snapSpines.ordinal} + 100000` }).where(and(eq(snapSpines.sessionId, sessionId), gte(snapSpines.ordinal, ordinal)));
    await tx.update(snapSpines).set({ ordinal: sql`${snapSpines.ordinal} - 99999` }).where(and(eq(snapSpines.sessionId, sessionId), gte(snapSpines.ordinal, 100000)));
    const [row] = await tx
      .insert(snapSpines)
      .values({ sessionId, ordinal, rawText: "", box: null, state: "confirmed", candidates: [{ editionId, score: 1 }], chosenEditionId: editionId })
      .returning();
    return row!;
  });
}
