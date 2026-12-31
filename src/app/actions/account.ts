"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { db } from "@/db";
import { user as userTable } from "@/db/schema";
import { deleteAccount } from "@/domain/account";
import { submitFeedback } from "@/domain/feedback";
import { fillCards } from "@/domain/challenges";
import { applyImport, type ImportReport } from "@/domain/import/apply";
import { parseKindleClippings } from "@/domain/import/kindle";
import { MAX_IMPORT_BYTES, parseImportCsv } from "@/domain/import/parse";
import { invalid } from "@/domain/errors";
import { run } from "@/server/action";
import { auth, canSignUp, getSession, requireUser } from "@/server/auth";
import { APIError } from "better-auth/api";
import { sendFeedbackEmail } from "@/server/email";
import { lookUpNewBooks } from "@/server/services";
import { deleteUploads } from "@/server/services";
import { headers } from "next/headers";
import { finishGuide } from "@/domain/onboarding";
import { HOME, safeNext, signInPath } from "@/lib/next-path";
import { invitePathAdmits, isInvitePath } from "@/server/invites";
import { INVITE_COOKIE, SIGN_IN_EMAIL_COOKIE } from "@/server/access";
import { savePassword } from "@/server/passwords";
import { limitPasswordTries, limitSignInLinks } from "@/server/sign-in-limit";
import { cookies } from "next/headers";

export type SignInState = { ok: false; error: string; email: string } | undefined;

/**
 * Emails a sign-in link, or another one from the "check your email" page. The answer is the same
 * whether or not the address has an account, so the form can't be used to find out who is a reader.
 */
export async function sendMagicLinkAction(_: SignInState, form: FormData): Promise<SignInState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const next = safeNext(form.get("next"));
  const back = signInPath(next);
  const result = await run(async () => {
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw invalid("Enter a valid email address");
    const h = await headers();
    limitSignInLinks(email, h);
    const mayEnter = canSignUp(email, await invitePathAdmits(next)) || (await db.query.user.findFirst({ where: eq(userTable.email, email), columns: { id: true } }));
    if (mayEnter) await auth.api.signInMagicLink({ body: { email, callbackURL: next, newUserCallbackURL: next, errorCallbackURL: back }, headers: h });
  });
  if (!result.ok) return { ...result, email: String(form.get("email") ?? "") };
  (await cookies()).set(SIGN_IN_EMAIL_COOKIE, email, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 30, path: "/sign-in" });
  const params = new URLSearchParams({ ...(next === HOME ? {} : { next }), ...(form.get("again") ? { again: "1" } : {}) }).toString();
  redirect(`/sign-in/check-email${params && `?${params}`}`);
}

/** Signs in with a password. Says the same whether the address, the password or both are wrong. */
export async function passwordSignInAction(_: SignInState, form: FormData): Promise<SignInState> {
  const typed = String(form.get("email") ?? "").trim();
  const email = typed.toLowerCase();
  const password = String(form.get("password") ?? "");
  const result = await run(async () => {
    if (!email || !password) throw invalid("Enter your email and password");
    const h = await headers();
    limitPasswordTries(email, h);
    try {
      await auth.api.signInEmail({ body: { email, password }, headers: h });
    } catch (e) {
      if (e instanceof APIError && Number(e.statusCode) < 500) throw invalid("That email and password don't match.");
      throw e;
    }
  });
  if (!result.ok) return { ...result, email: typed };
  redirect(safeNext(form.get("next")));
}

export async function savePasswordAction(_: unknown, form: FormData) {
  await requireUser();
  return run(async () => {
    const current = await getSession();
    if (!current) throw invalid("Sign in again first");
    await savePassword(current, { password: String(form.get("password") ?? ""), currentPassword: String(form.get("current") ?? "") }, await headers());
    revalidatePath("/account");
  });
}

/** Hides the getting-started guide: done with it, or not wanted. */
export async function finishGuideAction() {
  const user = await requireUser();
  return run(async () => {
    await finishGuide(db, user.id);
    // Every page has a link back to the guide, so all of them change.
    revalidatePath("/", "layout");
  });
}

export async function importAction(_: unknown, form: FormData) {
  const user = await requireUser();
  return run(async (): Promise<ImportReport> => {
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw invalid("Choose your export file first");
    if (file.size > MAX_IMPORT_BYTES) throw invalid("That file is too large (15 MB max)");
    const text = await file.text();
    // Kindle's My Clippings.txt, or a Goodreads/StoryGraph CSV.
    const kindle = /\.txt$/i.test(file.name) || (/^={10}\s*$/m.test(text) && !/^\uFEFF?[^\n]*,/.test(text));
    const report = await applyImport(db, user.id, kindle ? parseKindleClippings(text) : parseImportCsv(text));
    await fillCards(db, user.id).catch((e) => console.error("bingo cards not updated", e));
    revalidatePath("/library");
    after(lookUpNewBooks);
    return report;
  });
}

export async function signOutAction() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/");
}

export async function sendFeedbackAction(message: string, page: string | null) {
  const user = await requireUser();
  return run(async () => {
    const row = await submitFeedback(db, user.id, { message: String(message ?? ""), page: page ? String(page) : null });
    if (row.repeated) return;
    // Stored either way; the email is only a convenience.
    await sendFeedbackEmail({ email: user.email, name: user.name }, row.message, row.page).catch((e) => console.error("feedback email failed", e));
  });
}

export async function deleteAccountAction(_: unknown, form: FormData) {
  const user = await requireUser();
  const result = await run(async () => {
    if (String(form.get("confirm") ?? "").trim().toLowerCase() !== "delete") throw invalid("Type delete to confirm");
    await auth.api.signOut({ headers: await headers() });
    await db.transaction((tx) => deleteAccount(tx, user.id));
    await deleteUploads(user.id);
  });
  if (!result.ok) return result;
  redirect("/?deleted=1");
}

/** Before a Google or Apple sign-in from an invite, so a brand-new account is let in on the way back. */
export async function rememberInviteAction(next: string) {
  const path = safeNext(next, "");
  if (!isInvitePath(path) || !(await invitePathAdmits(path))) return;
  (await cookies()).set(INVITE_COOKIE, path, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 30, path: "/" });
}

export async function setLoanRemindersAction(on: boolean) {
  const user = await requireUser();
  return run(async () => {
    await db.update(userTable).set({ loanReminders: Boolean(on) }).where(eq(userTable.id, user.id));
    revalidatePath("/account");
  });
}
