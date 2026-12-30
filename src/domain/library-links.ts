import { and, eq, inArray, or } from "drizzle-orm";
import type { DbLike } from "@/db";
import { copies, editions, readingStatus, sameBooks } from "@/db/schema";
import { invalid } from "./errors";

/**
 * Books a reader says are the same one, e.g. a German copy of an English title they want to read. Every pair in
 * such a group has a row, smaller id first, so reading the links never means walking a chain.
 */
const pair = (a: string, b: string) => (a < b ? { workA: a, workB: b } : { workA: b, workB: a });

/** For each linked book, the others it's the same as. */
export async function linksOf(db: DbLike, userId: string): Promise<Map<string, string[]>> {
  const rows = await db.query.sameBooks.findMany({ where: eq(sameBooks.userId, userId) });
  const out = new Map<string, string[]>();
  for (const { workA, workB } of rows) {
    out.set(workA, [...(out.get(workA) ?? []), workB]);
    out.set(workB, [...(out.get(workB) ?? []), workA]);
  }
  return out;
}

async function inLibrary(db: DbLike, userId: string, workId: string) {
  if (await db.query.readingStatus.findFirst({ where: and(eq(readingStatus.userId, userId), eq(readingStatus.workId, workId)) })) return true;
  const [copy] = await db.select({ id: copies.id }).from(copies).innerJoin(editions, eq(copies.editionId, editions.id)).where(and(eq(copies.userId, userId), eq(editions.workId, workId))).limit(1);
  return Boolean(copy);
}

/** Says two of the reader's books are the same one. Whatever either was linked to comes along. */
export async function linkBooks(db: DbLike, userId: string, a: string, b: string) {
  if (a === b) throw invalid("Pick a different book");
  await db.transaction(async (tx) => {
    if (!(await inLibrary(tx, userId, a)) || !(await inLibrary(tx, userId, b))) throw invalid("Both books have to be in your library first");
    const links = await linksOf(tx, userId);
    const left = [a, ...(links.get(a) ?? [])];
    const right = [b, ...(links.get(b) ?? [])];
    const rows = left.flatMap((x) => right.filter((y) => y !== x).map((y) => ({ userId, ...pair(x, y) })));
    await tx.insert(sameBooks).values(rows).onConflictDoNothing();
  });
}

/** Takes one book out of the group it was linked into; the rest stay linked to each other. */
export async function unlinkBook(db: DbLike, userId: string, workId: string) {
  await db.delete(sameBooks).where(and(eq(sameBooks.userId, userId), or(eq(sameBooks.workA, workId), eq(sameBooks.workB, workId))));
}

/** Which of these books the reader has a copy of, counting copies of linked books. */
export async function ownedThroughLinks(db: DbLike, userId: string, workIds: string[]) {
  const links = await linksOf(db, userId);
  const all = [...new Set(workIds.flatMap((w) => [w, ...(links.get(w) ?? [])]))];
  if (all.length === 0) return new Set<string>();
  const rows = await db
    .selectDistinct({ workId: editions.workId })
    .from(copies)
    .innerJoin(editions, eq(copies.editionId, editions.id))
    .where(and(eq(copies.userId, userId), inArray(editions.workId, all)));
  const owned = new Set(rows.map((r) => r.workId));
  return new Set(workIds.filter((w) => owned.has(w) || (links.get(w) ?? []).some((l) => owned.has(l))));
}
