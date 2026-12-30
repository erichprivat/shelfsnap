import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/card";
import { ReaderMoth } from "@/components/reader-moth";
import { LinkButton } from "@/components/ui";
import { db } from "@/db";
import { acceptInvite, invitesLeft, personalInvite } from "@/domain/personal-invites";
import { isAdmin, signupsAreInviteOnly } from "@/server/access";
import { getSession } from "@/server/auth";

export const metadata: Metadata = { title: "You're invited", robots: { index: false } };

/**
 * A reader's personal invite. Signed out: who's inviting, and a way in. Back here after signing up:
 * the new account is credited to the inviter and goes on to the welcome page.
 */
export default async function PersonalInvitePage({ params }: PageProps<"/i/[code]">) {
  const { code } = await params;
  const invite = await personalInvite(db, code);
  const session = await getSession();

  if (invite && session) {
    const outcome = await acceptInvite(db, session.user.id, invite);
    if (outcome === "accepted") redirect("/welcome");
    if (outcome === "own") redirect("/invite");
  }

  if (!invite) {
    return (
      <Card>
        <p className="text-center text-sm text-ink-2">Ex libris</p>
        <h1 className="display mt-2 text-center text-3xl">This invite link doesn&apos;t work</h1>
        <p className="mt-3 text-center text-sm text-ink-2">Check the link with whoever sent it. Already on Readmoth? Sign in as usual.</p>
        <div className="mt-8 flex justify-center">
          <LinkButton href="/sign-in" variant="line">
            Sign in
          </LinkButton>
        </div>
      </Card>
    );
  }

  const full = signupsAreInviteOnly() && invitesLeft(invite, isAdmin(invite.inviterEmail)) === 0;
  const path = `/i/${code.toLowerCase()}`;
  return (
    <Card>
      <div className="flex flex-col items-center gap-4 text-center">
        <ReaderMoth moth={invite.moth} size={72} />
        <p className="text-sm text-ink-2">{invite.name} invited you</p>
        <h1 className="display text-3xl">Your library, catalogued in a snap</h1>
        <p className="text-sm text-ink-2">
          {session
            ? `You're already on Readmoth, so there's nothing to accept.${invite.handle ? ` Say hello on ${invite.name}'s profile.` : ""}`
            : full
              ? `${invite.name}'s invites are all used for now. Ask them for a challenge link instead, or sign in if you're already on Readmoth.`
              : "Photograph your shelves, track what you read, and play reading challenges with friends. Enter your email and the link we send makes your account."}
        </p>
      </div>
      <div className="mt-8 flex flex-col items-stretch gap-3">
        {session ? (
          <LinkButton href={invite.handle ? `/u/${invite.handle}` : "/home"} size="lg">
            {invite.handle ? `See ${invite.name}'s profile` : "Go to Readmoth"}
          </LinkButton>
        ) : (
          <LinkButton href={`/sign-in?next=${encodeURIComponent(path)}`} size="lg">
            {full ? "Sign in" : "Accept the invitation"}
          </LinkButton>
        )}
        <Link href="/" className="text-center text-sm text-ink-2 hover:text-ink">
          What is Readmoth?
        </Link>
      </div>
    </Card>
  );
}
