import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Bookplate } from "@/components/bookplate";
import { db } from "@/db";
import { inviteFor } from "@/domain/challenges";
import { inviteCodeFromPath, personalInviteFromPath, safeNext } from "@/lib/next-path";
import { invitesLeft, personalInvite } from "@/domain/personal-invites";
import { ReaderPlate } from "@/components/reader-plate";
import { isAdmin } from "@/server/access";
import { KIND_LABEL } from "@/app/(app)/challenges/parts";
import { signupsAreInviteOnly } from "@/server/access";
import { enabledSocialProviders, getSession } from "@/server/auth";
import { MagicLinkForm, SocialButtons } from "./forms";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  // ?next= brings people back where they were headed, e.g. a challenge invite.
  const { error, next: rawNext } = await searchParams;
  const next = safeNext(rawNext);
  if (await getSession()) redirect(next);
  // Providers send failed sign-ins back here with ?error=<code>; unable_to_create_user means invite-only refused a new account.
  const failed = typeof error === "string";
  const notConnected = error === "unable_to_create_user" && signupsAreInviteOnly();
  // Arriving from a friend's challenge link: say so, and say they can join without a separate invite.
  const invite = await inviteFor(db, inviteCodeFromPath(next));
  const welcomesNewcomers = invite && (invite.seatsLeft || !signupsAreInviteOnly());
  // Or from a reader's personal link.
  const personal = invite ? null : await personalInvite(db, personalInviteFromPath(next));
  const personalOpen = personal && (!signupsAreInviteOnly() || invitesLeft(personal, isAdmin(personal.inviterEmail)) > 0);
  return (
    <Bookplate>
      {personal ? (
        <div className="flex flex-col items-center gap-3 text-center">
          <ReaderPlate plate={personal.plate} size={56} />
          <p className="font-serif text-sm text-ink-3 italic">{personal.name} invited you</p>
          <h1 className="font-serif text-3xl leading-tight">Join Readmoth</h1>
          <p className="text-sm text-ink-2">
            {personalOpen
              ? "Enter your email and we'll send a link. It makes your account, and you'll start with a short guide."
              : `${personal.name}'s invites are all used for now. Already on Readmoth? Sign in as usual.`}
          </p>
        </div>
      ) : invite ? (
        <>
          <p className="text-center font-serif text-sm italic text-ink-3">{invite.inviter ? `${invite.inviter} invited you` : "You're invited"}</p>
          <p className="label mt-4 text-center">{KIND_LABEL[invite.kind]}</p>
          <h1 className="mt-1 text-center font-serif text-3xl leading-tight text-balance">{invite.title}</h1>
          <p className="mt-3 text-center text-sm text-ink-2">
            {welcomesNewcomers
              ? "Enter your email and we'll send a link. New to Readmoth? The same link makes your account, and you'll land right in the challenge."
              : "This challenge has brought in all the new readers it can for now. Already on Readmoth? Sign in to join."}
          </p>
        </>
      ) : (
        <>
          <p className="text-center font-serif text-sm italic text-ink-3">Ex libris</p>
          <h1 className="mt-2 text-center font-serif text-3xl leading-tight">Sign in to your library</h1>
          <p className="mt-3 text-center text-sm text-ink-2">
            {signupsAreInviteOnly() ? "Readmoth is invite-only during the beta. Invited? The same link creates your account." : "New here? The same link creates your account."}
          </p>
        </>
      )}
      {failed && (
        <p className="mt-6 border-l-2 border-accent pl-3 text-sm text-accent">
          {notConnected
            ? "That Google account isn't connected to a Readmoth account yet. Sign in with the email link, then connect Google on your account page. New to Readmoth? It's invite-only during the beta."
            : "That sign-in didn't work. Try again, or use the email link."}
        </p>
      )}
      <div className="mt-8 flex flex-col gap-5">
        <MagicLinkForm next={next} />
        {enabledSocialProviders.length > 0 && (
          <>
            <div className="flex items-center gap-3 text-xs text-ink-3">
              <span className="h-px flex-1 bg-rule" />
              or
              <span className="h-px flex-1 bg-rule" />
            </div>
            <SocialButtons providers={enabledSocialProviders} next={next} />
          </>
        )}
      </div>
    </Bookplate>
  );
}
