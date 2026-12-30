import type { Genre } from "@/lib/genre";

export type ListChoice = { id: string; name: string; count: number; from: string | null };
export type ListBookRow = { workId: string; title: string; author: string | null; coverUrl: string | null; genre: Genre; read: boolean };
export type ListDraft = {
  source: { list?: string; challenge?: string } | null;
  name: string;
  books: ListBookRow[];
  picked: string[];
  /** Null: all of them. */
  any: number | null;
};

/** Everything not read yet; when they've read it all, everything. */
export const draftOf = (source: ListDraft["source"], name: string, books: ListBookRow[]): ListDraft => {
  const unread = books.filter((b) => !b.read);
  return { source, name, books, picked: (unread.length ? unread : books).map((b) => b.workId), any: null };
};
