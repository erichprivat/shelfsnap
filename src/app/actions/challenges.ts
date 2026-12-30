"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { user as userTable } from "@/db/schema";
import { afterJoiningPath } from "@/lib/next-path";
import {
  changeGoal,
  clearSquare,
  countForTheme,
  createChallenge,
  deleteChallenge,
  fillCards,
  joinByCode,
  joinFeatured,
  leaveChallenge,
  placeBook,
  type NewChallenge,
} from "@/domain/challenges";
import { run } from "@/server/action";
import { requireUser } from "@/server/auth";

const touched = (id?: string) => {
  revalidatePath("/challenges");
  revalidatePath("/home");
  if (id) revalidatePath(`/challenges/${id}`);
};

export async function createChallengeAction(input: NewChallenge) {
  const user = await requireUser();
  const res = await run(async () => (await createChallenge(db, user.id, input)).id);
  if (!res.ok) return res;
  touched();
  redirect(`/challenges/${res.data}`);
}

/** Changing Readmoth's shared goal gives the reader one of their own, so this can lead to another page. */
export async function changeGoalAction(id: string, target: number) {
  const user = await requireUser();
  const res = await run(async () => (await changeGoal(db, user.id, id, target)).id);
  if (!res.ok) return res;
  touched(id);
  redirect(`/challenges/${res.data}`);
}

export async function joinByCodeAction(code: string) {
  const user = await requireUser();
  const res = await run(async () => (await joinByCode(db, user.id, code)).id);
  if (!res.ok) return res;
  touched(res.data);
  // Friends on the leaderboard should recognise a newcomer, so choosing a name comes first.
  const me = await db.query.user.findFirst({ where: eq(userTable.id, user.id), columns: { handle: true } });
  redirect(afterJoiningPath(res.data, Boolean(me?.handle)));
}

export async function joinFeaturedAction(id: string) {
  const user = await requireUser();
  return run(async () => {
    await joinFeatured(db, user.id, id);
    touched(id);
  });
}

export async function leaveChallengeAction(id: string) {
  const user = await requireUser();
  const res = await run(() => leaveChallenge(db, user.id, id));
  if (!res.ok) return res;
  touched(id);
  redirect("/challenges");
}

export async function deleteChallengeAction(id: string) {
  const user = await requireUser();
  const res = await run(() => deleteChallenge(db, user.id, id));
  if (!res.ok) return res;
  touched();
  redirect("/challenges");
}

/** Puts a book on a square, or moves it there; with readOn, also records that it was finished that day so it counts. */
export async function placeBookAction(challengeId: string, square: number, workId: string, opts: { readOn?: string | null; move?: boolean } = {}) {
  const user = await requireUser();
  return run(async () => {
    await placeBook(db, user.id, challengeId, square, workId, { readOn: opts.readOn, move: Boolean(opts.move) });
    // A read logged this way can fill the reader's other cards too.
    if (opts.readOn) await fillCards(db, user.id);
    touched(challengeId);
    revalidatePath(`/book/${workId}`);
    if (opts.readOn) revalidatePath("/library");
  });
}

export async function clearSquareAction(challengeId: string, square: number) {
  const user = await requireUser();
  return run(async () => {
    await clearSquare(db, user.id, challengeId, square);
    touched(challengeId);
  });
}

export async function countForThemeAction(challengeId: string, workId: string, fits: boolean) {
  const user = await requireUser();
  return run(async () => {
    await countForTheme(db, user.id, challengeId, workId, Boolean(fits));
    touched(challengeId);
    revalidatePath("/home");
    revalidatePath("/badges");
  });
}
