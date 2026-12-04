import { db } from "@/db";
import { inviteAdmits } from "@/domain/challenges";
import { invitesLeft, personalInvite } from "@/domain/personal-invites";
import { inviteCodeFromPath, personalInviteFromPath } from "@/lib/next-path";
import { isAdmin } from "./access";

/** Whether this invite path (a friend's challenge, or a reader's personal link) can bring in a new reader now. */
export async function invitePathAdmits(path: unknown) {
  const challenge = inviteCodeFromPath(path);
  if (challenge) return inviteAdmits(db, challenge);
  const personal = await personalInvite(db, personalInviteFromPath(path));
  return Boolean(personal && invitesLeft(personal, isAdmin(personal.inviterEmail)) > 0);
}

/** Invite paths that are worth remembering through a Google or Apple sign-in. */
export const isInvitePath = (path: unknown) => Boolean(inviteCodeFromPath(path) || personalInviteFromPath(path));
