import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Card } from "@/components/card";
import { ReaderMoth } from "@/components/reader-moth";
import { ErrorText } from "@/components/ui";
import { db } from "@/db";
import { inviteFor } from "@/domain/challenges";
import { invitesLeft, personalInvite } from "@/domain/personal-invites";
import { inviteCodeFromPath, personalInviteFromPath, safeNext } from "@/lib/next-path";
import { isAdmin, SIGN_IN_EMAIL_COOKIE, signupsAreInviteOnly } from "@/server/access";
import { enabledSocialProviders, getSession } from "@/server/auth";
import { MagicLinkForm, SocialButtons } from "./forms";

export const metadata: Metadata = { title: "Sign in" };

/** What to say when a sign-in came back here with ?error=. */
function problem(error: string, inviteOnly: boolean) {
  if (error === "INVALID_TOKEN") return "That sign-in link has expired or was already used. Send yourself a new one.";
  if (error === "failed_to_create_user") return "We couldn't make an account. The invite may have no places left, so ask for another one.";
  if (error === "unable_to_create_user" && inviteOnly)
    return "That Google account isn't connected to Readmoth yet. Sign in with an email link first, then connect Google under You. New here? You need an invite during the beta.";
  return "That sign-in didn't work. Try again, or use an email link.";
}

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  // ?next= brings people back where they were headed, e.g. a challenge invite.
  const { error, next: rawNext } = await searchParams;
  const next = safeNext(rawNext);
  if (await getSession()) redirect(next);
  const inviteOnly = signupsAreInviteOnly();
  const email = (await cookies()).get(SIGN_IN_EMAIL_COOKIE)?.value ?? "";
  // From a friend's challenge link or a reader's own: say who it's from, and that it lets newcomers in.
  const invite = await inviteFor(db, inviteCodeFromPath(next));
  const personal = invite ? null : await personalInvite(db, personalInviteFromPath(next));
  const personalOpen = personal && (!inviteOnly || invitesLeft(personal, isAdmin(personal.inviterEmail)) > 0);
  const challengeOpen = invite && (!inviteOnly || invite.seatsLeft);

  let title = "Sign in";
  let text = inviteOnly ? "Enter your email and we'll send you a link. Readmoth is invite-only during the beta. If you're invited, the same link makes your account." : "Enter your email and we'll send you a link. New here? The same link makes your account.";
  if (personal) {
    title = "Join Readmoth";
    text = personalOpen ? `${personal.name} invited you. Enter your email and we'll send you a link that makes your account.` : `${personal.name}'s invites are all used. Already on Readmoth? Sign in as usual.`;
  } else if (invite) {
    title = `Join ${invite.title}`;
    text = `${invite.inviter ? `${invite.inviter} invited you to a reading challenge.` : "You're invited to a reading challenge."} ${
      challengeOpen ? "Enter your email and we'll send you a link. If you're new, it makes your account and brings you back here." : "This link can't bring in more new readers. Already on Readmoth? Sign in to join."
    }`;
  }

  return (
    <Card>
      {personal && <ReaderMoth moth={personal.moth} size={96} className="mb-4" />}
      <h1 className="display text-[2rem]">{title}</h1>
      <p className="mt-3">{text}</p>
      {typeof error === "string" && (
        <div className="mt-5">
          <ErrorText>{problem(error, inviteOnly)}</ErrorText>
        </div>
      )}
      <div className="mt-6 flex flex-col gap-4">
        <MagicLinkForm next={next} email={email} />
        {enabledSocialProviders.length > 0 && <SocialButtons providers={enabledSocialProviders} next={next} />}
      </div>
    </Card>
  );
}
