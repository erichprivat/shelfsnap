import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { account, session as sessions } from "@/db/schema";
import { invalid } from "@/domain/errors";
import { MAX_PASSWORD, MIN_PASSWORD } from "@/lib/password";
import { auth } from "./auth";
import { limitPasswordTries } from "./sign-in-limit";

/** Someone who signed in this recently may replace a password they forgot. */
export const JUST_SIGNED_IN_MS = 15 * 60_000;

const passwordOf = async (userId: string) =>
  (await db.query.account.findFirst({ where: and(eq(account.userId, userId), eq(account.providerId, "credential")), columns: { password: true } }))?.password ?? null;

type Current = { user: { id: string; email: string }; session: { id: string; createdAt: Date } };

/** Whether the reader has a password, and has to type it to change it. */
export async function passwordState({ user, session }: Current, now = Date.now()) {
  const has = Boolean(await passwordOf(user.id));
  return { has, askCurrent: has && now - session.createdAt.getTime() > JUST_SIGNED_IN_MS };
}

/** Adds or changes the signed-in reader's password. A change signs out their other devices. */
export async function savePassword(current: Current, input: { password: string; currentPassword: string }, h: Headers) {
  const { user, session } = current;
  if (input.password.length < MIN_PASSWORD) throw invalid(`Use at least ${MIN_PASSWORD} characters`);
  if (input.password.length > MAX_PASSWORD) throw invalid(`Use at most ${MAX_PASSWORD} characters`);
  const ctx = await auth.$context;
  const { has, askCurrent } = await passwordState(current);
  if (!has) {
    await auth.api.setPassword({ body: { newPassword: input.password }, headers: h });
    return;
  }
  if (askCurrent) {
    limitPasswordTries(user.email, h);
    const right = input.currentPassword.length <= MAX_PASSWORD && (await ctx.password.verify({ hash: (await passwordOf(user.id))!, password: input.currentPassword }));
    if (!right) throw invalid("That isn't your current password. Forgot it? Sign out, sign in with an email link, and set a new one here.");
  }
  await ctx.internalAdapter.updatePassword(user.id, await ctx.password.hash(input.password));
  await db.delete(sessions).where(and(eq(sessions.userId, user.id), ne(sessions.id, session.id)));
}
