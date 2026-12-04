import { and, desc, eq, inArray, or } from "drizzle-orm";
import type { DbLike } from "@/db";
import { friendships, readingStatus, readThroughs, user, works } from "@/db/schema";
import { invalid, notFound } from "./errors";
import { normaliseHandle, plateOf, readerName, type Plate } from "./profile";

/** Requests waiting for an answer that one reader may have out at once. */
export const MAX_PENDING = 50;

export type Relation = "self" | "friends" | "sent" | "received" | "none";
export type Reader = { id: string; name: string; handle: string | null; plate: Plate };

type UserRow = typeof user.$inferSelect;
const asReader = (u: UserRow): Reader => ({ id: u.id, name: readerName(u), handle: u.handle, plate: plateOf(u) });

const pair = (a: string, b: string) =>
  or(and(eq(friendships.requesterId, a), eq(friendships.addresseeId, b)), and(eq(friendships.requesterId, b), eq(friendships.addresseeId, a)));

async function rowBetween(db: DbLike, a: string, b: string) {
  return db.query.friendships.findFirst({ where: pair(a, b) });
}

/** How `me` stands with `other`. */
export async function relationTo(db: DbLike, me: string, other: string): Promise<Relation> {
  if (me === other) return "self";
  const row = await rowBetween(db, me, other);
  if (!row) return "none";
  if (row.status === "accepted") return "friends";
  return row.requesterId === me ? "sent" : "received";
}

export async function areFriends(db: DbLike, a: string, b: string) {
  return (await relationTo(db, a, b)) === "friends";
}

/** Asks to be friends. If they had already asked you, you're friends now. */
export async function sendFriendRequest(db: DbLike, me: string, otherId: string, now = new Date()): Promise<Relation> {
  if (me === otherId) throw invalid("That's you");
  const other = await db.query.user.findFirst({ where: eq(user.id, otherId), columns: { id: true } });
  if (!other) throw notFound("Reader");
  const row = await rowBetween(db, me, otherId);
  if (row?.status === "accepted") return "friends";
  if (row && row.requesterId === otherId) {
    await db.update(friendships).set({ status: "accepted", acceptedAt: now }).where(pair(me, otherId));
    return "friends";
  }
  if (row) return "sent";
  const pending = await db.$count(friendships, and(eq(friendships.requesterId, me), eq(friendships.status, "pending")));
  if (pending >= MAX_PENDING) throw invalid("You have a lot of requests waiting. Give them time, or cancel some");
  await db.insert(friendships).values({ requesterId: me, addresseeId: otherId, status: "pending" }).onConflictDoNothing();
  return "sent";
}

/** Finds a reader by handle and asks them to be friends. */
export async function sendFriendRequestByHandle(db: DbLike, me: string, rawHandle: string, now = new Date()) {
  const handle = normaliseHandle(rawHandle);
  const other = handle ? await db.query.user.findFirst({ where: eq(user.handle, handle), columns: { id: true } }) : null;
  if (!other) throw notFound(`@${handle || "that reader"}`);
  return { id: other.id, relation: await sendFriendRequest(db, me, other.id, now) };
}

export async function respondToRequest(db: DbLike, me: string, fromId: string, accept: boolean, now = new Date()) {
  const row = await db.query.friendships.findFirst({
    where: and(eq(friendships.requesterId, fromId), eq(friendships.addresseeId, me), eq(friendships.status, "pending")),
  });
  if (!row) throw notFound("Friend request");
  if (accept) await db.update(friendships).set({ status: "accepted", acceptedAt: now }).where(pair(me, fromId));
  else await db.delete(friendships).where(pair(me, fromId));
}

/** Withdraws a request you sent, or ends a friendship. Either way, nobody is told. */
export async function removeFriendship(db: DbLike, me: string, otherId: string) {
  await db.delete(friendships).where(pair(me, otherId));
}

/** Makes an inviter and the reader they brought in friends. */
export async function befriend(db: DbLike, a: string, b: string, now = new Date()) {
  if (a === b) return;
  const row = await rowBetween(db, a, b);
  if (row?.status === "accepted") return;
  if (row) await db.update(friendships).set({ status: "accepted", acceptedAt: now }).where(pair(a, b));
  else await db.insert(friendships).values({ requesterId: a, addresseeId: b, status: "accepted", acceptedAt: now }).onConflictDoNothing();
}

export type FriendsOverview = {
  friends: (Reader & { since: string })[];
  received: Reader[];
  sent: Reader[];
};

export async function friendsOverview(db: DbLike, me: string): Promise<FriendsOverview> {
  const rows = await db.query.friendships.findMany({ where: or(eq(friendships.requesterId, me), eq(friendships.addresseeId, me)) });
  const otherOf = (r: (typeof rows)[number]) => (r.requesterId === me ? r.addresseeId : r.requesterId);
  const ids = [...new Set(rows.map(otherOf))];
  const people = ids.length ? await db.query.user.findMany({ where: inArray(user.id, ids) }) : [];
  const byId = new Map(people.map((p) => [p.id, asReader(p)]));
  const byName = (a: Reader, b: Reader) => a.name.localeCompare(b.name);
  return {
    friends: rows
      .filter((r) => r.status === "accepted" && byId.has(otherOf(r)))
      .map((r) => ({ ...byId.get(otherOf(r))!, since: (r.acceptedAt ?? r.createdAt).toISOString().slice(0, 10) }))
      .sort(byName),
    received: rows.filter((r) => r.status === "pending" && r.addresseeId === me && byId.has(r.requesterId)).map((r) => byId.get(r.requesterId)!).sort(byName),
    sent: rows.filter((r) => r.status === "pending" && r.requesterId === me && byId.has(r.addresseeId)).map((r) => byId.get(r.addresseeId)!).sort(byName),
  };
}

export type FriendReading = { now: { workId: string; title: string; author: string | null }[]; finished: { workId: string; title: string; author: string | null; finishedAt: string }[] };

/** What a friend is reading and has just finished: shown only to their friends. */
export async function readingOf(db: DbLike, userId: string): Promise<FriendReading> {
  const [current, done] = await Promise.all([
    db
      .select({ workId: works.id, title: works.title, authors: works.authors })
      .from(readingStatus)
      .innerJoin(works, eq(readingStatus.workId, works.id))
      .where(and(eq(readingStatus.userId, userId), eq(readingStatus.status, "reading"))),
    db
      .select({ workId: works.id, title: works.title, authors: works.authors, finishedAt: readThroughs.finishedAt })
      .from(readThroughs)
      .innerJoin(works, eq(readThroughs.workId, works.id))
      .where(and(eq(readThroughs.userId, userId), eq(readThroughs.outcome, "finished")))
      .orderBy(desc(readThroughs.finishedAt))
      .limit(8),
  ]);
  const seen = new Set<string>();
  return {
    now: current.slice(0, 5).map((w) => ({ workId: w.workId, title: w.title, author: w.authors[0] ?? null })),
    finished: done
      .filter((d) => d.finishedAt && !seen.has(d.workId) && seen.add(d.workId))
      .slice(0, 4)
      .map((d) => ({ workId: d.workId, title: d.title, author: d.authors[0] ?? null, finishedAt: d.finishedAt! })),
  };
}
