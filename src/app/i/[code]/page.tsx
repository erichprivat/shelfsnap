import type { Metadata } from "next";
import { cache } from "react";
import { redirect } from "next/navigation";
import { Card } from "@/components/card";
import { ReaderMoth } from "@/components/reader-moth";
import { LinkButton } from "@/components/ui";
import { db } from "@/db";
import { acceptInvite, invitesLeft, personalInvite } from "@/domain/personal-invites";
import { HOME, signInPath } from "@/lib/next-path";
import { isAdmin, signupsAreInviteOnly } from "@/server/access";
import { getSession } from "@/server/auth";

const inviteOf = cache((code: string) => personalInvite(db, code));

export async function generateMetadata({ params }: PageProps<"/i/[code]">): Promise<Metadata> {
  const invite = await inviteOf((await params).code);
  return { title: invite ? (invite.name === "A reader" ? "You're invited" : `${invite.name} invited you`) : "Invite link", robots: { index: false } };
}

/**
 * A reader's personal invite. Signed out: who's inviting, and a way in. Back here after signing up:
 * the new account is credited to the inviter and goes on to its profile, so the two recognise each other.
 */
export default async function PersonalInvitePage({ params }: PageProps<"/i/[code]">) {
  const { code } = await params;
  const [invite, session] = await Promise.all([inviteOf(code), getSession()]);

  if (!invite) {
    return (
      <Card>
        <h1 className="display text-[2rem]">This invite link doesn&apos;t work</h1>
        <p className="mt-3">It may be cut short. Check it with whoever sent it.</p>
        <LinkButton href={session ? HOME : "/sign-in"} className="mt-6">
          {session ? "Go to Readmoth" : "Sign in"}
        </LinkButton>
      </Card>
    );
  }

  if (session) {
    const outcome = await acceptInvite(db, session.user.id, invite);
    if (outcome === "accepted") redirect(`/profile?next=${encodeURIComponent(HOME)}`);
    if (outcome === "own") redirect("/invite");
    return (
      <Card>
        <ReaderMoth moth={invite.moth} size={96} />
        <h1 className="display mt-4 text-[2rem]">You already have an account</h1>
        <p className="mt-3">{invite.handle ? `So there's nothing to accept. You can add ${invite.name} as a friend on their page.` : "So there's nothing to accept."}</p>
        <LinkButton href={invite.handle ? `/u/${invite.handle}` : HOME} className="mt-6">
          {invite.handle ? `See ${invite.name}'s page` : "Go to Readmoth"}
        </LinkButton>
      </Card>
    );
  }

  const named = invite.name !== "A reader";
  const full = signupsAreInviteOnly() && invitesLeft(invite, isAdmin(invite.inviterEmail)) === 0;
  return (
    <Card>
      <ReaderMoth moth={invite.moth} size={160} />
      <h1 className="display mt-4 text-[2rem]">{named ? `${invite.name} invited you to Readmoth` : "You're invited to Readmoth"}</h1>
      <p className="mt-3">
        {full
          ? `${named ? `${invite.name}'s` : "This reader's"} invites are all used. Ask them for a challenge link instead, or sign in if you already have an account.`
          : "Readmoth keeps track of the books you own and the ones you've read. Photograph your shelves to add them, and do reading challenges with friends."}
      </p>
      {!full && <p className="mt-3">The moth is {named ? `${invite.name}'s` : "theirs"}. It&apos;s drawn from what they have read, and you get your own.</p>}
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <LinkButton href={signInPath(`/i/${code.toLowerCase()}`)} size="lg">
          {full ? "Sign in" : "Accept the invite"}
        </LinkButton>
        <LinkButton href="/" variant="quiet">
          What is Readmoth?
        </LinkButton>
      </div>
    </Card>
  );
}
