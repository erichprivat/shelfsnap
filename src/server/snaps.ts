import { db } from "@/db";
import { invalid } from "@/domain/errors";
import { createSnapSession, getOwnedSession, PHOTO_GONE, processSnap, validateSnapUpload } from "@/domain/snap";
import { getOwnedLocation } from "@/domain/locations";
import { claimRead } from "@/domain/snap-budget";
import { assertCanSnap, assertDailyBudget, dailyBudgetFromEnv, snapLimitFromEnv } from "@/domain/usage";
import { snapTally, type SnapTally } from "@/lib/snap-tally";
import { claudeLimits } from "./limits";
import { catalogueSource, discardUploads, readUpload, saveUpload, snapsAreMetered, spineReader } from "./services";
import { prepareImage } from "@/sources/spine-reader";

type Reader = { id: string; email: string };

/** A first check before uploading; the read itself takes its place in the limits (claimRead). Every model read checks the reader's monthly snaps and the day's budget across all readers. Admins have neither. */
export async function assertCanRead(user: Reader) {
  if (!snapsAreMetered) return;
  const { unlimited, except } = await claudeLimits(user);
  if (unlimited) return;
  await assertCanSnap(db, user.id, snapLimitFromEnv());
  await assertDailyBudget(db, dailyBudgetFromEnv(), new Date(), except);
}

/**
 * Stores a shelf photo and opens a snap for it, without reading it yet, so the reader sees the photo
 * arrive before the slow part starts. Checks the snap allowance first so nobody uploads a photo
 * that can't be read.
 */
export async function uploadSnap(user: Reader, file: File, locationId: string | null) {
  validateSnapUpload(file);
  if (locationId) await getOwnedLocation(db, user.id, locationId);
  await assertCanRead(user);
  // Normalise once on upload: fixes rotation and makes HEIC viewable in every browser.
  const { data } = await prepareImage(new Uint8Array(await file.arrayBuffer())).catch(() => {
    throw invalid("We couldn't open that image. Try a JPEG or PNG.");
  });
  const imagePath = await saveUpload(user.id, data, "jpg");
  try {
    return await createSnapSession(db, user.id, { imagePath, locationId });
  } catch (e) {
    // No snap points at the photo, so nothing would ever clean it up.
    await discardUploads([imagePath]);
    throw e;
  }
}

export type ReadOutcome = { status: "ready" | "failed"; tally: SnapTally; error: string | null };

/** Reads a stored snap's photo, then deletes the photo if the read decided it isn't worth keeping. */
export async function readSnapPhoto(user: Reader, sessionId: string): Promise<ReadOutcome> {
  const session = await getOwnedSession(db, user.id, sessionId);
  if (session.photoDeletedAt) throw invalid(PHOTO_GONE);
  if (session.status === "ready" || session.status === "committed") return outcomeOf(session);
  const image = await readUpload(session.imagePath).catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT") throw invalid(PHOTO_GONE);
    throw e;
  });
  const { unlimited, except } = await claudeLimits(user);
  const limits = unlimited ? { monthly: null, dailyMicros: null } : { monthly: snapLimitFromEnv(), dailyMicros: dailyBudgetFromEnv(), except };
  const claimId = snapsAreMetered ? await claimRead(db, user.id, sessionId, limits) : null;
  const done = await processSnap(db, spineReader, catalogueSource, user.id, sessionId, image, claimId);
  if (done.photoDeletedAt) await discardUploads([session.imagePath]);
  return outcomeOf(done);
}

async function outcomeOf(done: Awaited<ReturnType<typeof getOwnedSession>>): Promise<ReadOutcome> {
  const spines = await db.query.snapSpines.findMany({ where: (s, { eq }) => eq(s.sessionId, done.id), columns: { state: true } });
  return {
    status: done.status === "failed" ? "failed" : "ready",
    tally: snapTally(spines.map((s) => s.state)),
    error: done.status === "failed" ? done.error : null,
  };
}
