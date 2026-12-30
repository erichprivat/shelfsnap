import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/card";
import { safeNext, signInPath } from "@/lib/next-path";
import { SIGN_IN_EMAIL_COOKIE, signupsAreInviteOnly } from "@/server/access";
import { lastDevMagicLink } from "@/server/email";
import { ResendForm } from "../forms";

export const metadata: Metadata = { title: "Check your email" };

export default async function CheckEmail({ searchParams }: PageProps<"/sign-in/check-email">) {
  const { next: rawNext, again } = await searchParams;
  const next = safeNext(rawNext);
  const email = (await cookies()).get(SIGN_IN_EMAIL_COOKIE)?.value;
  if (!email) redirect(signInPath(next));
  const devLink = lastDevMagicLink(email);
  return (
    <Card>
      <h1 className="display text-[2rem]">Check your email</h1>
      <p className="mt-3" role="status">
        {again ? "We sent another sign-in link to " : "We sent a sign-in link to "}
        <strong className="break-words">{email}</strong>. It works once and expires in 15 minutes.
      </p>
      {signupsAreInviteOnly() && <p className="mt-3">Nothing there? Readmoth is invite-only during the beta, so links only go to readers and people with an invite.</p>}
      {devLink && (
        <p className="mt-5">
          <a href={devLink} className="link">
            Open the sign-in link
          </a>{" "}
          (development only)
        </p>
      )}
      <div className="mt-6 flex flex-col items-start gap-3">
        <ResendForm next={next} email={email} />
        <Link href={signInPath(next)} className="link py-2 text-[15px]">
          Use another address
        </Link>
      </div>
    </Card>
  );
}
