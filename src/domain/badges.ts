import { and, eq, inArray } from "drizzle-orm";
import type { DbLike } from "@/db";
import { genreTags, readThroughs, works } from "@/db/schema";
import { category, type BookFacts } from "./bingo-categories";
import { invalid, notFound } from "./errors";

/**
 * Badges: one per genre, each drawn in the style of an art movement that suits it. A badge
 * grows through three tiers as more of the genre is read. Nothing is stored: badges are worked
 * out from finished reads, so editing a read date or a book's details moves them too.
 */
export type BadgeDef = {
  id: string;
  /** The art movement the badge is drawn in. */
  art: string;
  /** The genre, as the reader thinks of it. */
  genre: string;
  /** The books, in a sentence: "Read 2 {reads} this month". */
  reads: string;
  /** Bingo categories whose rules decide what counts. */
  match: string[];
  /** One line on the pairing, shown on the badge page. */
  blurb: string;
};

export const BADGES: BadgeDef[] = [
  { id: "noir", art: "Noir", genre: "Crime & mystery", reads: "crime or mystery novels", match: ["crime"], blurb: "Venetian-blind shadows for a whodunnit." },
  { id: "constructivist", art: "Constructivism", genre: "Thrillers", reads: "thrillers", match: ["thriller"], blurb: "Red and black diagonals, all urgency." },
  { id: "gothic", art: "Gothic Revival", genre: "Horror", reads: "horror books", match: ["horror"], blurb: "A pointed arch and a full moon." },
  { id: "nouveau", art: "Art Nouveau", genre: "Fantasy", reads: "fantasy books", match: ["fantasy"], blurb: "Whiplash vines around another world." },
  { id: "retro", art: "Retro-futurism", genre: "Science fiction", reads: "science fiction books", match: ["science-fiction", "set-in-future"], blurb: "The future as the atomic age drew it." },
  { id: "rococo", art: "Rococo", genre: "Romance", reads: "romances", match: ["romance"], blurb: "Pastel flourishes and a sealed heart." },
  { id: "impressionist", art: "Impressionism", genre: "Poetry", reads: "books of poetry", match: ["poetry"], blurb: "Dabs of light on water." },
  { id: "ukiyoe", art: "Ukiyo-e", genre: "Stories of the sea", reads: "stories of the sea", match: ["at-sea"], blurb: "The great wave, in woodblock blue." },
  { id: "poster", art: "Travel poster", genre: "Travel writing", reads: "books of travel writing", match: ["travel-writing"], blurb: "Flat colour and far horizons." },
  { id: "nordic", art: "Nordic modern", genre: "Cold places", reads: "books set somewhere cold", match: ["cold-place", "scandinavia-setting"], blurb: "Aurora over a quiet line of pines." },
  { id: "bauhaus", art: "Bauhaus", genre: "Essays", reads: "books of essays", match: ["essays"], blurb: "Circle, square, triangle: ideas, built plainly." },
  { id: "popart", art: "Pop Art", genre: "Comics & graphic novels", reads: "comics or graphic novels", match: ["graphic-novel"], blurb: "Ben-Day dots and a speech bubble." },
  { id: "deco", art: "Art Deco", genre: "Books from 1900–1949", reads: "books written 1900–1949", match: ["1900-1929", "1930s-40s"], blurb: "Gold sunbursts from the jazz age." },
  { id: "neoclassical", art: "Neoclassicism", genre: "Classics before 1900", reads: "classics written before 1900", match: ["before-1700", "1700s", "1800-1849", "1850-1899"], blurb: "Laurel and marble for the old masters." },
];

export const BADGE_BY_ID = new Map(BADGES.map((b) => [b.id, b]));

/** Books of the genre needed for each tier. */
export const TIERS = [
  { name: "Sketch", books: 1 },
  { name: "Study", books: 5 },
  { name: "Masterpiece", books: 15 },
] as const;

export function badgeMatches(badge: BadgeDef, facts: BookFacts) {
  return badge.match.some((id) => category(id)?.rule?.(facts) ?? false);
}

export type BadgeProgress = {
  id: string;
  /** Distinct books of the genre finished. */
  count: number;
  /** 0 when not earned yet, else 1–3. */
  tier: number;
  /** The day each reached tier was reached. */
  tierDates: string[];
  /** Books needed for the next tier, or null at the top. */
  nextAt: number | null;
};

/** A finished book, what the badge rules look at, and the reader's own say on its genres (badge id → fits). */
export type FinishedBook = { workId: string; finishedOn: string; facts: BookFacts; tags: Record<string, boolean> };

/** The reader's say wins; otherwise the book's details decide. */
export function bookFits(badge: BadgeDef, book: Pick<FinishedBook, "facts" | "tags">) {
  return book.tags[badge.id] ?? badgeMatches(badge, book.facts);
}

/** The reader's genre overrides for these works. */
export async function genreTagsOf(db: DbLike, userId: string, workIds: string[]) {
  const out = new Map<string, Record<string, boolean>>();
  if (workIds.length === 0) return out;
  const rows = await db.select().from(genreTags).where(and(eq(genreTags.userId, userId), inArray(genreTags.workId, workIds)));
  for (const r of rows) out.set(r.workId, { ...(out.get(r.workId) ?? {}), [r.badgeId]: r.fits });
  return out;
}

/** Every work the reader finished, at its first finish, with what the badge rules look at. */
export async function finishedBooks(db: DbLike, userId: string, workIds?: string[]): Promise<FinishedBook[]> {
  const reads = await db
    .select({ workId: readThroughs.workId, finishedAt: readThroughs.finishedAt })
    .from(readThroughs)
    .where(and(eq(readThroughs.userId, userId), eq(readThroughs.outcome, "finished"), workIds ? inArray(readThroughs.workId, workIds) : undefined));
  const first = new Map<string, string>();
  for (const r of reads) {
    // A read with no date still counts; it sorts as if read long ago.
    const day = r.finishedAt ?? "0000-01-01";
    if (!first.has(r.workId) || day < first.get(r.workId)!) first.set(r.workId, day);
  }
  if (first.size === 0) return [];
  const [ws, tags] = await Promise.all([
    db.query.works.findMany({ where: inArray(works.id, [...first.keys()]), with: { editions: true } }),
    genreTagsOf(db, userId, [...first.keys()]),
  ]);
  return ws.map((w) => {
    const edition = w.editions.find((e) => e.pageCount) ?? w.editions[0];
    return {
      workId: w.id,
      finishedOn: first.get(w.id)!,
      facts: {
        title: edition?.title || w.title,
        pages: edition?.pageCount ?? null,
        year: w.firstPublishYear,
        subjects: w.subjects,
        language: edition?.language ?? null,
        ownedSince: null,
        finishedOn: first.get(w.id)!,
      },
      tags: tags.get(w.id) ?? {},
    };
  });
}

export function badgeProgress(books: FinishedBook[]): BadgeProgress[] {
  return BADGES.map((badge) => {
    const dates = books
      .filter((b) => bookFits(badge, b))
      .map((b) => b.finishedOn)
      .sort();
    const tierDates = TIERS.filter((t) => dates.length >= t.books).map((t) => dates[t.books - 1]!);
    const next = TIERS.find((t) => dates.length < t.books);
    return { id: badge.id, count: dates.length, tier: tierDates.length, tierDates, nextAt: next?.books ?? null };
  });
}

export async function badgesFor(db: DbLike, userId: string) {
  return badgeProgress(await finishedBooks(db, userId));
}

/**
 * Badges (or higher tiers) a just-finished book earned: the book fits the genre and the reader's
 * count landed exactly on a tier with it.
 */
export function newlyEarned(progress: BadgeProgress[], book: Pick<FinishedBook, "facts" | "tags">): { id: string; tier: number }[] {
  return progress.flatMap((p) => {
    const badge = BADGE_BY_ID.get(p.id)!;
    if (!bookFits(badge, book)) return [];
    const tier = TIERS.findIndex((t) => t.books === p.count);
    return tier >= 0 ? [{ id: p.id, tier: tier + 1 }] : [];
  });
}

// ─── Monthly challenge ───────────────────────────────────────────────────────

/** Each month's Readmoth challenge: a genre, its badge's art, and a name. */
export const MONTHLY: Record<number, { badge: string; name: string }> = {
  1: { badge: "nordic", name: "Deep winter" },
  2: { badge: "rococo", name: "Love letters" },
  3: { badge: "impressionist", name: "Verse in spring" },
  4: { badge: "noir", name: "Whodunnit" },
  5: { badge: "nouveau", name: "Other worlds" },
  6: { badge: "ukiyoe", name: "Sea fever" },
  7: { badge: "poster", name: "Far away" },
  8: { badge: "retro", name: "Tomorrow's summer" },
  9: { badge: "bauhaus", name: "Back to school" },
  10: { badge: "gothic", name: "Fright night" },
  11: { badge: "constructivist", name: "Page-turners" },
  12: { badge: "neoclassical", name: "Fireside classics" },
};

export const MONTHLY_TARGET = 2;

export function monthlyFor(yearMonth: string) {
  const [y, m] = yearMonth.split("-").map(Number) as [number, number];
  const theme = MONTHLY[m]!;
  const badge = BADGE_BY_ID.get(theme.badge)!;
  const monthName = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    featuredSlug: `month-${y}-${String(m).padStart(2, "0")}`,
    title: `${monthName}: ${theme.name}`,
    theme: badge.id,
    target: MONTHLY_TARGET,
    startsOn: `${y}-${String(m).padStart(2, "0")}-01`,
    endsOn: `${y}-${String(m).padStart(2, "0")}-${String(last).padStart(2, "0")}`,
  };
}

// ─── The reader's say on a book's genres ─────────────────────────────────────

export type BookGenre = { id: string; genre: string; art: string; auto: boolean; tag: boolean | null; counts: boolean };

/** Every badge genre for one book: whether its details match, the reader's override, and the result. */
export async function genresOfBook(db: DbLike, userId: string, workId: string): Promise<BookGenre[]> {
  const work = await db.query.works.findFirst({ where: eq(works.id, workId), with: { editions: true } });
  if (!work) throw notFound("Book");
  const edition = work.editions.find((e) => e.pageCount) ?? work.editions[0];
  const facts: BookFacts = {
    title: edition?.title || work.title,
    pages: edition?.pageCount ?? null,
    year: work.firstPublishYear,
    subjects: work.subjects,
    language: edition?.language ?? null,
    ownedSince: null,
    finishedOn: "2000-01-01",
  };
  const tags = (await genreTagsOf(db, userId, [workId])).get(workId) ?? {};
  return BADGES.map((b) => {
    const auto = badgeMatches(b, facts);
    const tag = tags[b.id] ?? null;
    return { id: b.id, genre: b.genre, art: b.art, auto, tag, counts: tag ?? auto };
  });
}

/** Says whether a book fits a genre; null goes back to what its details say. */
export async function setGenreTag(db: DbLike, userId: string, workId: string, badgeId: string, fits: boolean | null) {
  if (!BADGE_BY_ID.has(badgeId)) throw invalid("That isn't a badge genre");
  const work = await db.query.works.findFirst({ where: eq(works.id, workId), columns: { id: true } });
  if (!work) throw notFound("Book");
  const key = and(eq(genreTags.userId, userId), eq(genreTags.workId, workId), eq(genreTags.badgeId, badgeId));
  if (fits === null) {
    await db.delete(genreTags).where(key);
    return;
  }
  await db
    .insert(genreTags)
    .values({ userId, workId, badgeId, fits })
    .onConflictDoUpdate({ target: [genreTags.userId, genreTags.workId, genreTags.badgeId], set: { fits } });
}
