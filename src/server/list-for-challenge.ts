import { db } from "@/db";
import { listBooks } from "@/domain/lists";
import { visibleList } from "@/domain/list-shares";
import { genreOf } from "@/lib/genre";

/** A list's books as the challenge builder shows them, with which ones the reader has read. */
export async function listForChallenge(userId: string, listId: string) {
  const { list } = await visibleList(db, userId, listId);
  const state = await listBooks(db, userId, list.items.map((i) => i.workId));
  return {
    name: list.name,
    books: list.items.map(({ workId, work: w }) => ({
      workId,
      title: w.title,
      author: w.authors[0] ?? null,
      coverUrl: w.editions.find((e) => e.coverUrl)?.coverUrl ?? null,
      genre: genreOf({ title: w.title, year: w.firstPublishYear, subjects: w.subjects }),
      read: Boolean(state.get(workId)?.read),
    })),
  };
}
