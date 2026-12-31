import { and, eq, inArray } from "drizzle-orm";
import type { DbLike } from "@/db";
import { genreTags, readThroughs, works } from "@/db/schema";
import { languageCode } from "./book-check";
import { GENRES, genreOf, type Genre } from "@/lib/genre";
import { BLANK_MOTH, hashSeed, type MothSpec } from "@/lib/moth";

type Finished = { finishedOn: string; genre: Genre };

/** Another genre has to lead by this many books before the wings change shape. */
const LEAD_BY = 3;

/**
 * Which genre shapes the wings. Reads are replayed in the order they were finished, and a new genre only
 * takes over once it is clearly ahead, so a moth doesn't flip back and forth with every book.
 */
export function leadGenre(books: Finished[]): Genre | null {
  const counts = new Map<Genre, number>();
  let lead: Genre | null = null;
  for (const b of [...books].sort((a, z) => a.finishedOn.localeCompare(z.finishedOn))) {
    const n = (counts.get(b.genre) ?? 0) + 1;
    counts.set(b.genre, n);
    if (lead === null || (b.genre !== lead && n >= counts.get(lead)! + LEAD_BY)) lead = b.genre;
  }
  return lead;
}

export function mothFrom(userId: string, books: (Finished & { language: string | null })[]): MothSpec {
  const genres: MothSpec["genres"] = {};
  for (const b of books) genres[b.genre] = (genres[b.genre] ?? 0) + 1;
  const languages = new Set(books.map((b) => languageCode(b.language) ?? b.language).filter(Boolean));
  return {
    genres,
    lead: leadGenre(books),
    languages: Math.min(4, Math.max(1, languages.size)),
    read: books.length,
    seed: (hashSeed(userId) % 997) + 1,
  };
}

/** The moths of several readers at once, from everything each has finished. */
export async function mothsOf(db: DbLike, userIds: string[]): Promise<Map<string, MothSpec>> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return new Map();
  const [reads, tags] = await Promise.all([
    db
      .select({ userId: readThroughs.userId, workId: readThroughs.workId, finishedAt: readThroughs.finishedAt })
      .from(readThroughs)
      .where(and(inArray(readThroughs.userId, ids), eq(readThroughs.outcome, "finished"))),
    db.select().from(genreTags).where(inArray(genreTags.userId, ids)),
  ]);
  const workIds = [...new Set(reads.map((r) => r.workId))];
  const rows = workIds.length
    ? await db.query.works.findMany({
        where: inArray(works.id, workIds),
        columns: { id: true, title: true, subjects: true, firstPublishYear: true },
        with: { editions: { columns: { title: true, language: true } } },
      })
    : [];
  const byId = new Map(rows.map((w) => [w.id, w]));
  const tagsOf = new Map<string, Record<string, boolean>>();
  for (const t of tags) {
    const key = `${t.userId}:${t.workId}`;
    tagsOf.set(key, { ...tagsOf.get(key), [t.badgeId]: t.fits });
  }
  // One entry per reader and book, at its first finish.
  const first = new Map<string, Map<string, string>>(ids.map((id) => [id, new Map()]));
  for (const r of reads) {
    const mine = first.get(r.userId)!;
    const on = r.finishedAt ?? "0000-01-01";
    if (!mine.has(r.workId) || on < mine.get(r.workId)!) mine.set(r.workId, on);
  }
  return new Map(
    ids.map((id) => [
      id,
      mothFrom(
        id,
        [...first.get(id)!].flatMap(([workId, finishedOn]) => {
          const w = byId.get(workId);
          if (!w) return [];
          const genre = genreOf({ title: w.title, year: w.firstPublishYear, subjects: w.subjects }, tagsOf.get(`${id}:${workId}`));
          return [{ finishedOn, genre, language: w.editions.find((e) => e.language)?.language ?? null }];
        }),
      ),
    ]),
  );
}

export async function mothOf(db: DbLike, userId: string): Promise<MothSpec> {
  return (await mothsOf(db, [userId])).get(userId) ?? BLANK_MOTH;
}

/** One line under a moth: "58 books read, mostly fantasy, in 2 languages." */
export function mothCaption(m: MothSpec) {
  if (m.read === 0) return "No books read yet. The first one colours the wings.";
  const parts = [`${m.read} ${m.read === 1 ? "book" : "books"} read`];
  if (m.lead && m.read >= 5) parts.push(`mostly ${GENRES[m.lead].name.toLowerCase()}`);
  if (m.languages > 1) parts.push(`in ${m.languages === 4 ? "4 or more" : m.languages} languages`);
  return `${parts.join(", ")}.`;
}
