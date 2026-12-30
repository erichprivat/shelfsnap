import { and, asc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { DbLike as Db } from "@/db";
import { editions, works } from "@/db/schema";
import { DomainError } from "./errors";
import { parseIsbn, type Isbn13 } from "./isbn";
import { isSameTitle, mainTitle, normalizeText, stripSeries, subtitleOf, workMatchKey } from "./text";

export type Binding = (typeof editions.$inferSelect)["binding"];

export type EditionRecord = {
  isbn13?: Isbn13 | null;
  title?: string | null;
  publisher?: string | null;
  publishYear?: number | null;
  pageCount?: number | null;
  language?: string | null;
  binding?: Binding;
  coverUrl?: string | null;
  openLibraryKey?: string | null;
};

export type BookRecord = {
  title: string;
  subtitle?: string | null;
  authors: string[];
  firstPublishYear?: number | null;
  subjects?: string[];
  openLibraryKey?: string | null;
  edition?: EditionRecord;
};

export interface CatalogueSource {
  lookupIsbn(isbn: Isbn13): Promise<BookRecord | null>;
  search(query: string, limit: number): Promise<BookRecord[]>;
  /** Field search: finds titles that free-text search misses (apostrophes, very short titles). */
  searchByTitle(title: string, author: string | null, limit: number): Promise<BookRecord[]>;
}

export type CatalogueEntry = { workId: string; editionId: string };

const clean = (s: string | null | undefined) => {
  const t = s?.replace(/\s+/g, " ").trim();
  return t ? t : null;
};

const cleanAuthors = (authors: string[]) => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const a of authors) {
    const name = clean(a);
    if (!name) continue;
    const key = normalizeText(name);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
};

const plausibleYear = (y: number | null | undefined) =>
  y && Number.isInteger(y) && y > 0 && y <= new Date().getFullYear() + 2 ? y : null;
const plausiblePages = (p: number | null | undefined) => (p && Number.isInteger(p) && p > 0 && p < 20000 ? p : null);

/**
 * Who a book is looked up or stored for. Books typed in by hand are theirs alone (`typed`): nobody else finds
 * them or gets merged onto them, until a catalogue confirms the same book exists.
 */
export type ForReader = { id: string; typed?: boolean } | null;

const visibleWork = (reader: ForReader) => or(isNull(works.addedBy), isNotNull(works.openLibraryKey), reader ? eq(works.addedBy, reader.id) : undefined);
const canSeeEdition = (e: { addedBy: string | null; openLibraryKey: string | null }, reader: ForReader) => !e.addedBy || e.openLibraryKey !== null || e.addedBy === reader?.id;
const canSeeWork = canSeeEdition;

const fullTitle = (title: string, subtitle?: string | null) => (subtitle && !subtitleOf(title) ? `${title}: ${subtitle}` : title);

/**
 * The stored work this title and author name, if there is one. A work also answers to the titles of its editions,
 * so "The Plague" finds "La Peste" once a copy of the translation is known. Import, search and snap all match by this.
 */
async function findWork(db: Db, reader: ForReader, title: string, authors: string[]) {
  const matchKey = workMatchKey(title, authors);
  const [, surname] = matchKey.split("|") as [string, string];
  const start = mainTitle(title).replace(/[\\%_]/g, "\\$&");
  const viaEdition = await db
    .selectDistinct({ id: works.id })
    .from(editions)
    .innerJoin(works, eq(editions.workId, works.id))
    .where(sql`${editions.title} LIKE ${`${start}%`} ESCAPE '\\'`)
    .limit(50);
  const found = await db.query.works.findMany({
    where: and(visibleWork(reader), or(eq(works.matchKey, matchKey), viaEdition.length ? inArray(works.id, viaEdition.map((w) => w.id)) : undefined)),
    with: { editions: true },
    orderBy: [asc(works.createdAt)],
  });
  const named = found
    .filter((w) => w.matchKey === matchKey || (surname !== "" && w.authors.some((a) => workMatchKey("", [a]) === `|${surname}`)))
    .map((w) => ({ w, own: fullTitle(w.title, w.subtitle), others: w.editions.filter((e) => canSeeEdition(e, reader)).map((e) => e.title) }));
  const wanted = subtitleOf(title);
  const same = named.filter(({ own, others }) => {
    if (isSameTitle(own, title)) {
      // Its editions may already have settled which volume "Sandman" is.
      const settled = others.filter((t) => isSameTitle(t, own) && subtitleOf(t));
      return !wanted || subtitleOf(own) !== "" || settled.length === 0 || settled.some((t) => isSameTitle(t, title));
    }
    // An edition that only repeats the main title says nothing about which volume this is.
    return others.some((t) => isSameTitle(t, title) && (subtitleOf(t) || !isSameTitle(t, own)));
  });
  const exact = same.find(({ own, others }) => [own, ...others].some((t) => normalizeText(subtitleOf(t)) === normalizeText(wanted)));
  // "Sandman" alone could be any of several volumes: that's no match.
  return (exact ?? (same.length === 1 || wanted ? same[0] : undefined))?.w;
}

async function findOrCreateWork(db: Db, rec: BookRecord, reader: ForReader): Promise<string> {
  const title = clean(rec.title);
  if (!title) throw new DomainError("invalid_input", "A book needs a title");
  const authors = cleanAuthors(rec.authors);

  // Open Library carries duplicate work records for many books, so a different
  // key alone doesn't make it a different book: fall back to title + author.
  const existing =
    (rec.openLibraryKey ? await db.query.works.findFirst({ where: eq(works.openLibraryKey, rec.openLibraryKey) }) : undefined) ??
    (await findWork(db, reader, fullTitle(title, clean(rec.subtitle)), authors));
  if (existing) {
    const patch: Partial<typeof works.$inferInsert> = {};
    // The reader typed this one in and a catalogue has it after all: it stops being theirs alone, under the catalogue's name.
    if (existing.addedBy && !reader?.typed) Object.assign(patch, { addedBy: null, title: stripSeries(title), subtitle: clean(rec.subtitle), matchKey: workMatchKey(title, authors), ...(authors.length ? { authors } : {}) });
    if (!existing.openLibraryKey && rec.openLibraryKey) patch.openLibraryKey = rec.openLibraryKey;
    if (!existing.firstPublishYear && plausibleYear(rec.firstPublishYear)) patch.firstPublishYear = rec.firstPublishYear;
    if (existing.subjects.length === 0 && rec.subjects?.length) patch.subjects = rec.subjects.slice(0, 20);
    if (existing.authors.length === 0 && authors.length) patch.authors = authors;
    if (Object.keys(patch).length) await db.update(works).set(patch).where(eq(works.id, existing.id));
    return existing.id;
  }

  const [row] = await db
    .insert(works)
    .values({
      title: stripSeries(title),
      subtitle: clean(rec.subtitle),
      authors,
      firstPublishYear: plausibleYear(rec.firstPublishYear),
      subjects: (rec.subjects ?? []).slice(0, 20),
      openLibraryKey: rec.openLibraryKey ?? null,
      matchKey: workMatchKey(title, authors),
      addedBy: reader?.typed ? reader.id : null,
    })
    .returning({ id: works.id });
  return row!.id;
}

/** The edition with this ISBN, as far as this reader may know. */
async function editionByIsbn(db: Db, isbn: Isbn13, reader: ForReader) {
  const e = await db.query.editions.findFirst({ where: eq(editions.isbn13, isbn), with: { work: true } });
  return e ? { edition: e, visible: canSeeEdition(e, reader) && canSeeWork(e.work, reader) } : null;
}

/**
 * Stores a book in the shared catalogue, reusing what's already there.
 * Editions are deduped by ISBN-13; a book without an ISBN gets one placeholder
 * edition per binding so copies always point at something concrete.
 */
export async function upsertBook(db: Db, rec: BookRecord, reader: ForReader = null): Promise<CatalogueEntry> {
  // One transaction, so two of these at once can't both find nothing and store the book twice.
  return db.transaction((tx) => storeBook(tx, rec, reader));
}

async function storeBook(db: Db, rec: BookRecord, reader: ForReader): Promise<CatalogueEntry> {
  const ed = rec.edition ?? {};
  let isbn = ed.isbn13 ? parseIsbn(ed.isbn13) : null;

  if (isbn) {
    const known = await editionByIsbn(db, isbn, reader);
    if (known?.visible) {
      await fillEditionGaps(db, known.edition, ed);
      return { workId: known.edition.workId, editionId: known.edition.id };
    }
    // Another reader typed this number in for a book of their own. The catalogue's word beats theirs; a second typed one doesn't.
    if (known && !reader?.typed) await db.update(editions).set({ isbn13: null }).where(eq(editions.id, known.edition.id));
    else if (known) isbn = null;
  }
  if (ed.openLibraryKey) {
    const byKey = await db.query.editions.findFirst({ where: eq(editions.openLibraryKey, ed.openLibraryKey) });
    if (byKey) {
      await fillEditionGaps(db, byKey, { ...ed, isbn13: isbn });
      return { workId: byKey.workId, editionId: byKey.id };
    }
  }

  const workId = await findOrCreateWork(db, rec, reader);
  const binding = ed.binding ?? "unknown";
  const title = clean(ed.title) ?? stripSeries(clean(rec.title)!);

  if (!isbn && !ed.openLibraryKey) {
    const placeholders = await db.query.editions.findMany({
      where: and(
        eq(editions.workId, workId),
        isNull(editions.isbn13),
        isNull(editions.openLibraryKey),
        eq(editions.binding, binding),
      ),
    });
    // A translation without an ISBN is its own edition: it keeps the title on its cover.
    const placeholder = placeholders.find((e) => canSeeEdition(e, reader) && isSameTitle(e.title, title));
    if (placeholder) return { workId, editionId: placeholder.id };
  }

  const [row] = await db
    .insert(editions)
    .values({
      workId,
      isbn13: isbn,
      title,
      publisher: clean(ed.publisher),
      publishYear: plausibleYear(ed.publishYear),
      pageCount: plausiblePages(ed.pageCount),
      language: clean(ed.language),
      binding,
      coverUrl: clean(ed.coverUrl),
      openLibraryKey: ed.openLibraryKey ?? null,
      addedBy: reader?.typed ? reader.id : null,
    })
    .returning({ id: editions.id });
  return { workId, editionId: row!.id };
}

export async function fillEditionGaps(db: Db, existing: typeof editions.$inferSelect, ed: EditionRecord) {
  const patch: Partial<typeof editions.$inferInsert> = {};
  if (!existing.isbn13 && ed.isbn13 && !(await db.query.editions.findFirst({ where: eq(editions.isbn13, ed.isbn13), columns: { id: true } }))) patch.isbn13 = ed.isbn13;
  if (!existing.coverUrl && clean(ed.coverUrl)) patch.coverUrl = clean(ed.coverUrl);
  if (!existing.pageCount && plausiblePages(ed.pageCount)) patch.pageCount = ed.pageCount;
  if (!existing.publisher && clean(ed.publisher)) patch.publisher = clean(ed.publisher);
  if (!existing.publishYear && plausibleYear(ed.publishYear)) patch.publishYear = ed.publishYear;
  if (!existing.language && clean(ed.language)) patch.language = clean(ed.language);
  if (existing.binding === "unknown" && ed.binding && ed.binding !== "unknown") patch.binding = ed.binding;
  if (Object.keys(patch).length) await db.update(editions).set(patch).where(eq(editions.id, existing.id));
}

/** Local catalogue first; falls back to the external source and caches the result. */
export async function resolveIsbn(db: Db, source: CatalogueSource, raw: string, reader: ForReader = null): Promise<CatalogueEntry> {
  const isbn = parseIsbn(raw);
  if (!isbn) throw new DomainError("invalid_input", "That doesn't look like a valid ISBN");
  const local = await editionByIsbn(db, isbn, reader);
  if (local?.visible) return { workId: local.edition.workId, editionId: local.edition.id };

  let rec: BookRecord | null;
  try {
    rec = await source.lookupIsbn(isbn);
  } catch {
    throw new DomainError("upstream_unavailable", "The book catalogue is unreachable right now. Try again shortly.");
  }
  if (!rec) throw new DomainError("not_found", `No book found for ISBN ${isbn}`);
  return upsertBook(db, { ...rec, edition: { ...rec.edition, isbn13: isbn } }, reader);
}

export type SearchHit = {
  workId: string | null;
  title: string;
  authors: string[];
  year: number | null;
  coverUrl: string | null;
  record: BookRecord;
};

/** Stored books whose title, translated title or author contains the query. Books other readers typed in stay out of it. */
export async function searchLocal(db: Db, query: string, limit = 10, reader: ForReader = null) {
  const q = query.trim();
  if (q.length < 2) return [];
  const pattern = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const found = await db.query.works.findMany({
    where: and(
      visibleWork(reader),
      or(
        sql`${works.title} LIKE ${pattern} ESCAPE '\\'`,
        sql`${works.authors} LIKE ${pattern} ESCAPE '\\'`,
        inArray(works.id, db.select({ id: editions.workId }).from(editions).where(sql`${editions.title} LIKE ${pattern} ESCAPE '\\'`)),
      ),
    ),
    with: { editions: true },
    limit,
  });
  return found.map((w) => ({ ...w, editions: w.editions.filter((e) => canSeeEdition(e, reader)) }));
}

/** A book one reader typed in is theirs alone; nobody else can pick it by its id either. */
export async function getVisibleEdition(db: Db, editionId: string, reader: ForReader) {
  const e = await db.query.editions.findFirst({ where: eq(editions.id, editionId), with: { work: true } });
  if (!e || !canSeeEdition(e, reader) || !canSeeWork(e.work, reader)) throw new DomainError("not_found", "Edition not found");
  return e;
}

export const MAX_TITLE = 300;
export const MAX_AUTHOR = 200;

/** A book the reader typed in because the catalogue doesn't have it. Reuses an existing match if there is one. */
export async function createManualBook(db: Db, userId: string, input: { title: string; author?: string | null; isbn?: string | null }) {
  const title = clean(input.title);
  if (!title) throw new DomainError("invalid_input", "Give the book a title");
  if (title.length > MAX_TITLE) throw new DomainError("invalid_input", "That title is too long");
  const author = clean(input.author);
  if (author && author.length > MAX_AUTHOR) throw new DomainError("invalid_input", "That author name is too long");
  let isbn13: Isbn13 | null = null;
  if (clean(input.isbn)) {
    isbn13 = parseIsbn(input.isbn);
    if (!isbn13) throw new DomainError("invalid_input", "That ISBN doesn't look right. Leave it empty if you're not sure");
  }
  return upsertBook(db, { title, authors: author ? [author] : [], edition: { isbn13, binding: "unknown" } }, { id: userId, typed: true });
}
