"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { invalid } from "@/domain/errors";
import { addNote, deleteNote, updateNote, type NoteInput } from "@/domain/notes";
import { run } from "@/server/action";
import { requireUser } from "@/server/auth";

function input(raw: NoteInput): NoteInput {
  if (typeof raw?.body !== "string") throw invalid("Write something first");
  const page = raw.page === null || raw.page === undefined ? null : Number(raw.page);
  return { body: raw.body, page };
}

export async function addNoteAction(workId: string, raw: NoteInput) {
  const user = await requireUser();
  return run(async () => {
    await addNote(db, user.id, workId, input(raw));
    revalidatePath(`/book/${workId}`);
  });
}

export async function updateNoteAction(id: string, raw: NoteInput) {
  const user = await requireUser();
  return run(async () => {
    const note = await updateNote(db, user.id, id, input(raw));
    revalidatePath(`/book/${note.workId}`);
  });
}

export async function deleteNoteAction(id: string) {
  const user = await requireUser();
  return run(async () => {
    revalidatePath(`/book/${await deleteNote(db, user.id, id)}`);
  });
}
