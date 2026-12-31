import { and, eq, or } from "drizzle-orm";
import type { DbLike as Db } from "@/db";
import { copies, editions, readingStatus, works } from "@/db/schema";
import type { VolumeDetails, VolumeQuery } from "@/sources/googlebooks";
import { invalid, notFound } from "./errors";

export type CoverSources = {
  openLibrary: { workCovers(workKey: string): Promise<string[]> };
  googleBooks: { lookup(query: VolumeQuery): Promise<VolumeDetails | null> };
};

const MAX_CHOICES = 8;

/** Google's thumbnails are tiny; this asks for the largest it has. */
export function largerCover(url: string): string {
  const u = new URL(url);
  if (u.hostname === "books.google.com") u.searchParams.set("fife", "w600");
  return u.toString();
}

/** The book and the edition whose cover shows, for someone who has the book. */
async function coverOfMine(db: Db, userId: string, workId: string, editionId: string) {
  const work = await db.query.works.findFirst({ where: eq(works.id, workId), with: { editions: true } });
  const edition = work?.editions.find((e) => e.id === editionId);
  if (!work || !edition) throw notFound("Book");
  const [owned] = await db
    .select({ id: copies.id })
    .from(copies)
    .innerJoin(editions, eq(copies.editionId, editions.id))
    .where(and(eq(copies.userId, userId), eq(editions.workId, workId)))
    .limit(1);
  const tracked = owned ?? (await db.query.readingStatus.findFirst({ where: and(eq(readingStatus.userId, userId), eq(readingStatus.workId, workId)) }));
  if (!tracked) throw invalid("Add the book to your library first");
  return { work, edition };
}

/**
 * Other covers the catalogues have for a book, this edition's own first. Catalogue covers are uploaded by
 * volunteers, so one can belong to another book. A source that's down is left out unless all of them are.
 */
export async function coverChoices(db: Db, sources: CoverSources, userId: string, workId: string, editionId: string): Promise<string[]> {
  const { work, edition } = await coverOfMine(db, userId, workId, editionId);
  const results = await Promise.allSettled([
    sources.googleBooks.lookup({ isbn: edition.isbn13 as VolumeQuery["isbn"], title: edition.title || work.title, author: work.authors[0] ?? null }).then((v) => (v?.coverUrl ? [largerCover(v.coverUrl)] : [])),
    work.openLibraryKey ? sources.openLibrary.workCovers(work.openLibraryKey) : [],
  ]);
  for (const r of results) if (r.status === "rejected") console.error("Cover lookup failed:", r.reason instanceof Error ? r.reason.message : r.reason);
  const known = work.editions.filter((e) => !e.addedBy || e.addedBy === userId).flatMap((e) => (e.coverUrl ? [e.coverUrl] : []));
  const found = [...results.flatMap((r) => (r.status === "fulfilled" ? r.value : [])), ...known];
  const choices = [...new Set(found)].filter((url) => url !== edition.coverUrl).slice(0, MAX_CHOICES);
  if (!choices.length && results.some((r) => r.status === "rejected")) throw invalid("The book catalogues aren't answering right now. Try again in a few minutes.");
  return choices;
}

/**
 * Puts another of the catalogues' covers on a book, for everyone who has it. Only covers on offer are taken,
 * so nobody can put a picture of their own on a shared book.
 */
export async function setCover(db: Db, sources: CoverSources, userId: string, workId: string, editionId: string, url: string) {
  const choices = await coverChoices(db, sources, userId, workId, editionId);
  if (!choices.includes(url)) throw invalid("That cover isn't available any more. Pick another one.");
  const { edition } = await coverOfMine(db, userId, workId, editionId);
  // The wrong cover may have been copied to the book's other editions, and lists show whichever comes first.
  const same = edition.coverUrl ? or(eq(editions.id, editionId), eq(editions.coverUrl, edition.coverUrl)) : eq(editions.id, editionId);
  await db.update(editions).set({ coverUrl: url }).where(and(eq(editions.workId, workId), same));
}
