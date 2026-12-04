"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { db } from "@/db";
import { user as userTable } from "@/db/schema";
import { deleteAccount } from "@/domain/account";
import { submitFeedback } from "@/domain/feedback";
import { applyImport, type ImportReport } from "@/domain/import/apply";
import { parseKindleClippings } from "@/domain/import/kindle";
import { MAX_IMPORT_BYTES, parseImportCsv } from "@/domain/import/parse";
import { DomainError, invalid } from "@/domain/errors";
import { run } from "@/server/action";
import { auth, canSignUp, requireUser } from "@/server/auth";
import { sendFeedbackEmail } from "@/server/email";
import { enrichLibraryBooks } from "@/server/services";
import { deleteUploads } from "@/server/services";
import { headers } from "next/headers";
import { finishGuide } from "@/domain/onboarding";
import { HOME, inviteCodeFromPath, safeNext } from "@/lib/next-path";
import { inviteAdmits } from "@/domain/challenges";
import { INVITE_COOKIE } from "@/server/access";
import { cookies } from "next/headers";

export async function sendMagicLinkAction(_: unknown, form: FormData) {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const next = safeNext(form.get("next"));
  const result = await run(async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw invalid("Enter a valid email address");
    const invited = await inviteAdmits(db, inviteCodeFromPath(next));
    if (!canSignUp(email, invited) && !(await db.query.user.findFirst({ where: eq(userTable.email, email), columns: { id: true } }))) {
      throw new DomainError("forbidden", "Readmoth is invite-only during the beta. If you were invited, use the address the invite went to.");
    }
    await auth.api.signInMagicLink({ body: { email, callbackURL: next, newUserCallbackURL: next === HOME ? "/welcome" : next }, headers: await headers() });
  });
  if (!result.ok) return result;
  redirect(`/sign-in/check-email?email=${encodeURIComponent(email)}`);
}

/** Hides the getting-started guide: done with it, or not wanted. */
export async function finishGuideAction() {
  const user = await requireUser();
  return run(async () => {
    await finishGuide(db, user.id);
    revalidatePath("/home");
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
    revalidatePath("/library");
    after(enrichLibraryBooks);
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
    const row = await submitFeedback(db, user.id, { message, page });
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
  const code = inviteCodeFromPath(next);
  if (!code || !(await inviteAdmits(db, code))) return;
  (await cookies()).set(INVITE_COOKIE, code, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 30, path: "/" });
}

export async function setLoanRemindersAction(on: boolean) {
  const user = await requireUser();
  return run(async () => {
    await db.update(userTable).set({ loanReminders: Boolean(on) }).where(eq(userTable.id, user.id));
    revalidatePath("/account");
  });
}
