import { and, desc, eq, sql } from "drizzle-orm";
import type { DbLike } from "@/db";
import { bookNotes, works } from "@/db/schema";
import { invalid, notFound } from "./errors";

export const MAX_NOTE = 5000;
export const MAX_NOTES_PER_BOOK = 200;

export type BookNote = typeof bookNotes.$inferSelect;
export type NoteInput = { body: string; page?: number | null };

function valid(input: NoteInput) {
  const body = input.body.replace(/\r\n/g, "\n").trim();
  if (!body) throw invalid("Write something first");
  if (body.length > MAX_NOTE) throw invalid(`Keep a note under ${MAX_NOTE.toLocaleString("en")} characters`);
  const page = input.page ?? null;
  if (page !== null && (!Number.isInteger(page) || page < 1 || page > 99_999)) throw invalid("That page number doesn't look right");
  return { body, page };
}

async function getOwnedNote(db: DbLike, userId: string, id: string) {
  const note = await db.query.bookNotes.findFirst({ where: and(eq(bookNotes.id, id), eq(bookNotes.userId, userId)) });
  if (!note) throw notFound("Note");
  return note;
}

/** A reader's notes on a book, newest first. */
export async function notesFor(db: DbLike, userId: string, workId: string) {
  return db.query.bookNotes.findMany({
    where: and(eq(bookNotes.userId, userId), eq(bookNotes.workId, workId)),
    orderBy: [desc(bookNotes.createdAt), sql`rowid desc`],
  });
}

export async function addNote(db: DbLike, userId: string, workId: string, input: NoteInput) {
  const values = valid(input);
  return db.transaction(async (tx) => {
    const work = await tx.query.works.findFirst({ where: eq(works.id, workId), columns: { id: true } });
    if (!work) throw notFound("Book");
    if ((await notesFor(tx, userId, workId)).length >= MAX_NOTES_PER_BOOK) throw invalid(`A book holds up to ${MAX_NOTES_PER_BOOK} notes`);
    const [row] = await tx.insert(bookNotes).values({ userId, workId, ...values }).returning();
    return row!;
  });
}

export async function updateNote(db: DbLike, userId: string, id: string, input: NoteInput) {
  await getOwnedNote(db, userId, id);
  const [row] = await db.update(bookNotes).set(valid(input)).where(eq(bookNotes.id, id)).returning();
  return row!;
}

export async function deleteNote(db: DbLike, userId: string, id: string) {
  const note = await getOwnedNote(db, userId, id);
  await db.delete(bookNotes).where(eq(bookNotes.id, id));
  return note.workId;
}
