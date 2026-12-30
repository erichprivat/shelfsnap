"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import {
  addMissedBook,
  correctSpine,
  type BookChoice,
  commitSnap,
  confirmAllMatched,
  confirmSpine,
  getOwnedSession,
  rejectSpine,
  rematchSnap,
  undoSpine,
} from "@/domain/snap";
import { run } from "@/server/action";
import { requireUser } from "@/server/auth";
import { catalogueSource, discardUploads, enrichLibraryBooks } from "@/server/services";
import { readSnapPhoto } from "@/server/snaps";

/**
 * Reads an uploaded snap's photo. The page calls this per photo after uploading, so it can show
 * "reading" separately from "uploading" and read several shelves in turn.
 */
export async function readSnapAction(sessionId: string) {
  const user = await requireUser();
  return run(async () => {
    const outcome = await readSnapPhoto(user, sessionId);
    revalidatePath("/snap");
    return outcome;
  });
}

export async function retrySnapAction(sessionId: string) {
  const user = await requireUser();
  return run(async () => {
    await readSnapPhoto(user, sessionId);
    revalidatePath(`/snap/${sessionId}`);
  });
}

/** Free: no photo read, so no snap limit or budget check. */
export async function rematchSnapAction(sessionId: string) {
  const user = await requireUser();
  return run(async () => {
    const result = await rematchSnap(db, catalogueSource, user.id, sessionId);
    revalidatePath(`/snap/${sessionId}`);
    return result;
  });
}

export async function confirmSpineAction(sessionId: string, spineId: string, editionId?: string) {
  const user = await requireUser();
  return run(async () => {
    await confirmSpine(db, user.id, spineId, editionId);
    revalidatePath(`/snap/${sessionId}`);
  });
}

export async function rejectSpineAction(sessionId: string, spineId: string) {
  const user = await requireUser();
  return run(async () => {
    await rejectSpine(db, user.id, spineId);
    revalidatePath(`/snap/${sessionId}`);
  });
}

export async function undoSpineAction(sessionId: string, spineId: string) {
  const user = await requireUser();
  return run(async () => {
    await undoSpine(db, user.id, spineId);
    revalidatePath(`/snap/${sessionId}`);
  });
}

/** Puts everything that's matched or confirmed on the shelf. Spines still to check stay out. */
export async function shelveSnapAction(sessionId: string) {
  const user = await requireUser();
  return run(async () => {
    const session = await getOwnedSession(db, user.id, sessionId);
    if (session.status === "ready") await confirmAllMatched(db, user.id, sessionId);
    const { added, skipped, photo } = await commitSnap(db, user.id, sessionId);
    if (photo) await discardUploads([photo]);
    revalidatePath(`/snap/${sessionId}`);
    revalidatePath("/library");
    revalidatePath("/home");
    revalidatePath("/snap");
    if (added > 0) after(enrichLibraryBooks);
    return { added, skipped };
  });
}

export async function correctSpineAction(sessionId: string, spineId: string, choice: BookChoice) {
  const user = await requireUser();
  return run(async () => {
    await correctSpine(db, user.id, spineId, choice);
    revalidatePath(`/snap/${sessionId}`);
  });
}

export async function addMissedBookAction(sessionId: string, choice: BookChoice, afterOrdinal: number | null) {
  const user = await requireUser();
  return run(async () => {
    await addMissedBook(db, user.id, sessionId, choice, afterOrdinal);
    revalidatePath(`/snap/${sessionId}`);
  });
}
