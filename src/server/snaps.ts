import { db } from "@/db";
import { invalid } from "@/domain/errors";
import { createSnapSession, getOwnedSession, PHOTO_GONE, processSnap, validateSnapUpload } from "@/domain/snap";
import { assertCanSnap, assertDailyBudget, dailyBudgetFromEnv, snapLimitFromEnv } from "@/domain/usage";
import { isAdmin } from "./auth";
import { catalogueSource, discardUploads, readUpload, saveUpload, snapsAreMetered, spineReader } from "./services";
import { prepareImage } from "@/sources/spine-reader";

type Reader = { id: string; email: string };

/** Every model read checks the reader's monthly snaps (admins have none) and the day's budget across all readers. */
export async function assertCanRead(user: Reader) {
  if (!snapsAreMetered) return;
  if (!isAdmin(user.email)) await assertCanSnap(db, user.id, snapLimitFromEnv());
  await assertDailyBudget(db, dailyBudgetFromEnv());
}

/**
 * Stores a shelf photo and opens a snap for it, without reading it yet, so the reader sees the photo
 * arrive before the slow part starts. Checks the snap allowance first so nobody uploads a photo
 * that can't be read.
 */
export async function uploadSnap(user: Reader, file: File, locationId: string | null) {
  validateSnapUpload(file);
  await assertCanRead(user);
  // Normalise once on upload: fixes rotation and makes HEIC viewable in every browser.
  const { data } = await prepareImage(new Uint8Array(await file.arrayBuffer())).catch(() => {
    throw invalid("We couldn't open that image. Try a JPEG or PNG.");
  });
  const imagePath = await saveUpload(user.id, data, "jpg");
  return createSnapSession(db, user.id, { imagePath, locationId });
}

export type ReadOutcome = { status: "ready" | "failed"; spines: number; recognised: number; error: string | null };

/** Reads a stored snap's photo, then deletes the photo if the read decided it isn't worth keeping. */
export async function readSnapPhoto(user: Reader, sessionId: string): Promise<ReadOutcome> {
  const session = await getOwnedSession(db, user.id, sessionId);
  if (session.photoDeletedAt) throw invalid(PHOTO_GONE);
  await assertCanRead(user);
  const done = await processSnap(db, spineReader, catalogueSource, user.id, sessionId, await readUpload(session.imagePath));
  if (done.photoDeletedAt) await discardUploads([session.imagePath]);
  const spines = await db.query.snapSpines.findMany({ where: (s, { eq }) => eq(s.sessionId, sessionId), columns: { state: true } });
  return {
    status: done.status === "failed" ? "failed" : "ready",
    spines: spines.length,
    recognised: spines.filter((s) => s.state === "matched" || s.state === "duplicate").length,
    error: done.status === "failed" ? done.error : null,
  };
}
