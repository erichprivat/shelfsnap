import { and, eq, isNull } from "drizzle-orm";
import type { DbLike } from "@/db";
import { user } from "@/db/schema";
import { notFound } from "./errors";
import { befriend } from "./friends";
import { mothOf, mothsOf } from "./moths";
import { readerName } from "./profile";
import { BLANK_MOTH, type MothSpec } from "@/lib/moth";

/**
 * Personal invite links: every reader has /i/<code>. During the invite-only beta it lets a friend
 * create an account, and the new account remembers who brought them in (friends build on that).
 */
export const INVITES_PER_READER = 5;
/** A brand-new account can still be credited to the link it came through for this long. */
const ACCEPT_WITHIN_MS = 24 * 3_600_000;

const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => ALPHABET[b % ALPHABET.length]).join("");

export const normaliseInviteCode = (raw: string | null | undefined) => (raw ?? "").trim().toLowerCase();

/** The reader's invite code, made the first time they ask for it. */
export async function inviteCodeOf(db: DbLike, userId: string) {
  const me = await db.query.user.findFirst({ where: eq(user.id, userId), columns: { inviteCode: true } });
  if (!me) throw notFound("Account");
  if (me.inviteCode) return me.inviteCode;
  for (let i = 0; i < 5; i++) {
    const code = newCode();
    const [row] = await db
      .update(user)
      .set({ inviteCode: code })
      .where(and(eq(user.id, userId), isNull(user.inviteCode)))
      .returning({ code: user.inviteCode })
      .catch(() => [] as { code: string | null }[]);
    if (row?.code) return row.code;
    // Someone else's code, or set meanwhile: read it again.
    const again = await db.query.user.findFirst({ where: eq(user.id, userId), columns: { inviteCode: true } });
    if (again?.inviteCode) return again.inviteCode;
  }
  throw new Error("Couldn't make an invite code");
}

export type PersonalInvite = {
  inviterId: string;
  inviterEmail: string;
  name: string;
  handle: string | null;
  moth: MothSpec;
  /** Readers who joined through this link. */
  used: number;
};

export async function personalInvite(db: DbLike, rawCode: string | null | undefined): Promise<PersonalInvite | null> {
  const code = normaliseInviteCode(rawCode);
  if (!/^[a-z0-9]{6,16}$/.test(code)) return null;
  const inviter = await db.query.user.findFirst({ where: eq(user.inviteCode, code) });
  if (!inviter) return null;
  const used = await db.$count(user, eq(user.invitedBy, inviter.id));
  return { inviterId: inviter.id, inviterEmail: inviter.email, name: readerName(inviter), handle: inviter.handle, moth: await mothOf(db, inviter.id), used };
}

/** Whether a link still has room: readers get INVITES_PER_READER, some (admins) have no limit. */
export const invitesLeft = (invite: Pick<PersonalInvite, "used">, unlimited: boolean) => (unlimited ? Infinity : Math.max(0, INVITES_PER_READER - invite.used));

export type AcceptOutcome = "accepted" | "own" | "existing";

/**
 * Credits a brand-new account to the invite it arrived through. Readers who were already here, or
 * already credited to someone, are left as they are.
 */
export async function acceptInvite(db: DbLike, userId: string, invite: Pick<PersonalInvite, "inviterId">, now = new Date()): Promise<AcceptOutcome> {
  if (userId === invite.inviterId) return "own";
  const me = await db.query.user.findFirst({ where: eq(user.id, userId), columns: { createdAt: true, invitedBy: true } });
  if (!me) throw notFound("Account");
  if (me.invitedBy) return me.invitedBy === invite.inviterId ? "accepted" : "existing";
  if (now.getTime() - me.createdAt.getTime() > ACCEPT_WITHIN_MS) return "existing";
  await db.update(user).set({ invitedBy: invite.inviterId }).where(and(eq(user.id, userId), isNull(user.invitedBy)));
  // Joining through someone's link makes you friends.
  await befriend(db, invite.inviterId, userId, now);
  return "accepted";
}

/** The readers who joined through someone's link, newest first. */
export async function inviteesOf(db: DbLike, userId: string) {
  const rows = await db.query.user.findMany({ where: eq(user.invitedBy, userId) });
  const moths = await mothsOf(db, rows.map((u) => u.id));
  return rows
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .map((u) => ({ name: readerName(u), handle: u.handle, moth: moths.get(u.id) ?? BLANK_MOTH, joinedOn: u.createdAt.toISOString().slice(0, 10) }));
}
