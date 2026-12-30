import { and, eq, gt } from "drizzle-orm";
import type { Db } from "@/db";
import { challengeMembers, user, verification } from "@/db/schema";
import { inviteCodeFromPath, personalInviteFromPath } from "@/lib/next-path";
import { INVITE_SEATS, inviteFor } from "./challenges";
import { todayUtc } from "./dates";
import { INVITES_PER_READER, personalInvite } from "./personal-invites";

/**
 * Seats on invite links while sign-ups are invite-only. A new account takes its seat in the same
 * transaction that counts them, before the account is made, so two people arriving at once can't
 * both have the last one. Seats are rows in the verification table: `seat:<link>` holding a user id.
 */
const UNFINISHED_MS = 10 * 60_000;
/** A challenge brings in this many new accounts at most, whether or not they went on to join it. */
const CHALLENGE_SEAT_MS = 400 * 86_400_000;

type Options = { unlimited?: (inviterEmail: string) => boolean; now?: Date };

async function link(db: Pick<Db, "query" | "select" | "$count">, path: unknown, now: Date) {
  const code = inviteCodeFromPath(path);
  if (code) {
    const invite = await inviteFor(db as Db, code, todayUtc(now));
    return invite && { key: `seat:challenge:${invite.challengeId}`, challengeId: invite.challengeId, inviterId: null, inviterEmail: null };
  }
  const personal = await personalInvite(db as Db, personalInviteFromPath(path));
  return personal && { key: `seat:reader:${personal.inviterId}`, challengeId: null, inviterId: personal.inviterId, inviterEmail: personal.inviterEmail };
}

/** Takes a seat for an account about to be made. False when the link is unknown, over, or full. */
export async function takeSeat(db: Db, path: unknown, newUserId: string, { unlimited = () => false, now = new Date() }: Options = {}): Promise<boolean> {
  return db.transaction(async (tx) => {
    const l = await link(tx as unknown as Db, path, now);
    if (!l) return false;
    if (l.inviterEmail && unlimited(l.inviterEmail)) return true;
    const [held, arrived] = await Promise.all([
      tx.select({ id: verification.value }).from(verification).where(and(eq(verification.identifier, l.key), gt(verification.expiresAt, now))),
      l.challengeId
        ? tx.select({ id: challengeMembers.userId }).from(challengeMembers).where(eq(challengeMembers.challengeId, l.challengeId))
        : tx.select({ id: user.id }).from(user).where(eq(user.invitedBy, l.inviterId!)),
    ]);
    const taken = new Set([...held, ...arrived].map((r) => r.id));
    if (taken.size >= (l.challengeId ? INVITE_SEATS : INVITES_PER_READER)) return false;
    await tx.insert(verification).values({ id: crypto.randomUUID(), identifier: l.key, value: newUserId, expiresAt: new Date(now.getTime() + UNFINISHED_MS) });
    return true;
  });
}

/** The account was made: a challenge seat stays taken; a reader's is counted by who they invited from here on. */
export async function keepSeat(db: Db, newUserId: string, now = new Date()) {
  const [seat] = await db.select().from(verification).where(eq(verification.value, newUserId));
  if (!seat?.identifier.startsWith("seat:")) return;
  if (seat.identifier.startsWith("seat:challenge:")) await db.update(verification).set({ expiresAt: new Date(now.getTime() + CHALLENGE_SEAT_MS) }).where(eq(verification.id, seat.id));
  else await db.delete(verification).where(eq(verification.id, seat.id));
}
