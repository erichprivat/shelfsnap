"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { user as userTable } from "@/db/schema";
import { describeRule, isValidCard } from "@/domain/bingo-categories";
import { afterJoiningPath } from "@/lib/next-path";
import {
  changeGoal,
  clearPlans,
  clearSquare,
  countForTheme,
  createChallenge,
  deleteChallenge,
  fillCards,
  joinByCode,
  joinFeatured,
  leaveChallenge,
  placeBook,
  planFromList,
  type NewChallenge,
} from "@/domain/challenges";
import { todayUtc } from "@/domain/dates";
import { invalid } from "@/domain/errors";
import { draftCard, understandCard, understandTheme } from "@/domain/librarian";
import { run } from "@/server/action";
import { requireUser } from "@/server/auth";
import { claudeLimits } from "@/server/limits";
import { listForChallenge } from "@/server/list-for-challenge";
import { checkLibraryBooks, librarian } from "@/server/services";

const touched = (id?: string) => {
  revalidatePath("/challenges");
  revalidatePath("/home");
  if (id) revalidatePath(`/challenges/${id}`);
};

export async function createChallengeAction(input: NewChallenge) {
  const user = await requireUser();
  const res = await run(async () => {
    if (String(input?.endsOn ?? "") < todayUtc()) throw invalid("Pick an end date from today on");
    // Squares the reader typed are worked out now, so the card can fill itself from the start.
    const card = input.kind === "bingo" && isValidCard(input.card) ? await understandCard(db, librarian, user.id, input.card, undefined, undefined, await claudeLimits(user)) : input.card;
    return (await createChallenge(db, user.id, { ...input, card })).id;
  });
  if (!res.ok) return res;
  after(checkLibraryBooks);
  touched();
  redirect(`/challenges/${res.data}`);
}

/** The books on a list, for picking which ones a challenge is about. */
export async function listForChallengeAction(listId: string) {
  const user = await requireUser();
  return run(() => listForChallenge(user.id, listId));
}

/** What a theme in the reader's words counts, or null when only they can tell. */
export async function understandThemeAction(theme: string) {
  const user = await requireUser();
  return run(async () => {
    const rule = await understandTheme(db, librarian, user.id, theme, undefined, undefined, await claudeLimits(user));
    return { rule, text: rule ? describeRule(rule) : null };
  });
}

/** A card's worth of squares for a theme, and a few spare. */
export async function draftCardAction(theme: string, squares: number) {
  const user = await requireUser();
  return run(async () => draftCard(db, librarian, user.id, theme, squares, undefined, undefined, await claudeLimits(user)));
}

export async function planFromListAction(challengeId: string, listId: string) {
  const user = await requireUser();
  return run(async () => {
    const res = await planFromList(db, user.id, challengeId, listId);
    touched(challengeId);
    return res;
  });
}

export async function clearPlansAction(challengeId: string, squares: number[]) {
  const user = await requireUser();
  return run(async () => {
    await clearPlans(db, user.id, challengeId, Array.isArray(squares) ? squares : []);
    touched(challengeId);
  });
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
  after(checkLibraryBooks);
  touched(res.data);
  // Friends on the leaderboard should recognise a newcomer, so choosing a name comes first.
  const me = await db.query.user.findFirst({ where: eq(userTable.id, user.id), columns: { handle: true } });
  redirect(afterJoiningPath(res.data, Boolean(me?.handle)));
}

export async function joinFeaturedAction(id: string) {
  const user = await requireUser();
  return run(async () => {
    await joinFeatured(db, user.id, id);
    after(checkLibraryBooks);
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
    revalidatePath(`/book/${workId}`);
    revalidatePath("/badges");
  });
}
