import { and, desc, eq, gte, inArray, isNotNull, or } from "drizzle-orm";
import type { DbLike } from "@/db";
import { blocks, copies, editions, friendships, lists, listShares, readingStatus, readThroughs, user, works } from "@/db/schema";
import { invalid, notFound } from "./errors";
import { mothsOf } from "./moths";
import { normaliseHandle, readerName, userByHandle } from "./profile";
import { BLANK_MOTH, type MothSpec } from "@/lib/moth";

/** Requests waiting for an answer that one reader may have out at once. */
export const MAX_PENDING = 50;

/** "blocked": this reader blocked the other. The other way round it reads as "none", so nobody learns they were blocked. */
export type Relation = "self" | "friends" | "sent" | "received" | "none" | "blocked";
export type Reader = { id: string; name: string; handle: string | null; moth: MothSpec };

type UserRow = typeof user.$inferSelect;

/** People as others see them: name, handle and moth, by id. */
async function readersFrom(db: DbLike, people: UserRow[]): Promise<Map<string, Reader>> {
  const moths = await mothsOf(db, people.map((p) => p.id));
  return new Map(people.map((u) => [u.id, { id: u.id, name: readerName(u), handle: u.handle, moth: moths.get(u.id) ?? BLANK_MOTH }]));
}

const pair = (a: string, b: string) =>
  or(and(eq(friendships.requesterId, a), eq(friendships.addresseeId, b)), and(eq(friendships.requesterId, b), eq(friendships.addresseeId, a)));

async function rowBetween(db: DbLike, a: string, b: string) {
  return db.query.friendships.findFirst({ where: pair(a, b) });
}

/** How `me` stands with `other`. */
export async function relationTo(db: DbLike, me: string, other: string): Promise<Relation> {
  if (me === other) return "self";
  if (await db.query.blocks.findFirst({ where: and(eq(blocks.userId, me), eq(blocks.blockedId, other)) })) return "blocked";
  const row = await rowBetween(db, me, other);
  if (!row) return "none";
  if (row.status === "accepted") return "friends";
  return row.requesterId === me ? "sent" : "received";
}

export async function areFriends(db: DbLike, a: string, b: string) {
  return (await relationTo(db, a, b)) === "friends";
}

/** Whether either reader has blocked the other. */
export async function isBlocked(db: DbLike, a: string, b: string) {
  const row = await db.query.blocks.findFirst({ where: or(and(eq(blocks.userId, a), eq(blocks.blockedId, b)), and(eq(blocks.userId, b), eq(blocks.blockedId, a))) });
  return Boolean(row);
}

/** Everyone this reader has blocked or is blocked by. */
export async function blockedAround(db: DbLike, me: string): Promise<Set<string>> {
  const rows = await db.query.blocks.findMany({ where: or(eq(blocks.userId, me), eq(blocks.blockedId, me)) });
  return new Set(rows.map((r) => (r.userId === me ? r.blockedId : r.userId)));
}

/** Asks to be friends. If they had already asked you, you're friends now. */
export async function sendFriendRequest(db: DbLike, me: string, otherId: string, now = new Date()): Promise<Relation> {
  // Looked up and written in one go, so two requests crossing each other still make one friendship.
  return db.transaction((tx) => request(tx, me, otherId, now));
}

async function request(db: DbLike, me: string, otherId: string, now: Date): Promise<Relation> {
  if (me === otherId) throw invalid("That's you");
  const people = await db.query.user.findMany({ where: inArray(user.id, [me, otherId]), columns: { id: true, name: true, handle: true } });
  const other = people.find((p) => p.id === otherId);
  if (!other) throw notFound("Reader");
  if (await db.query.blocks.findFirst({ where: and(eq(blocks.userId, me), eq(blocks.blockedId, otherId)) })) throw invalid("You blocked this reader. Unblock them first");
  if (await isBlocked(db, me, otherId)) throw notFound("Reader");
  const self = people.find((p) => p.id === me);
  if (self && readerName(self) === "A reader") throw invalid("Add your name to your profile first, so they know who's asking");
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
  const handle = normaliseHandle(rawHandle).slice(0, 40);
  const other = handle ? await userByHandle(db, handle) : null;
  const theyBlockedMe = other && (await db.query.blocks.findFirst({ where: and(eq(blocks.userId, other.id), eq(blocks.blockedId, me)) }));
  if (!other || theyBlockedMe) throw notFound(`@${handle || "that reader"}`);
  return { id: other.id, relation: await sendFriendRequest(db, me, other.id, now) };
}

export async function respondToRequest(db: DbLike, me: string, fromId: string, accept: boolean, now = new Date()) {
  await db.transaction(async (tx) => {
    const row = await tx.query.friendships.findFirst({
      where: and(eq(friendships.requesterId, fromId), eq(friendships.addresseeId, me), eq(friendships.status, "pending")),
    });
    if (!row) throw notFound("Friend request");
    if (accept) await tx.update(friendships).set({ status: "accepted", acceptedAt: now }).where(pair(me, fromId));
    else await tx.delete(friendships).where(pair(me, fromId));
  });
}

/** Stops sharing lists between two readers, both ways. */
async function endShares(db: DbLike, a: string, b: string) {
  const people = await db.query.user.findMany({ where: inArray(user.id, [a, b]), columns: { id: true, email: true } });
  for (const p of people) {
    const others = db.select({ id: lists.id }).from(lists).where(eq(lists.userId, p.id === a ? b : a));
    await db.delete(listShares).where(and(eq(listShares.email, p.email.toLowerCase()), inArray(listShares.listId, others)));
  }
}

/** Withdraws a request you sent, or ends a friendship and the lists shared in it. Either way, nobody is told. */
export async function removeFriendship(db: DbLike, me: string, otherId: string) {
  await db.transaction(async (tx) => {
    const gone = await tx.delete(friendships).where(pair(me, otherId)).returning({ status: friendships.status });
    if (gone.some((g) => g.status === "accepted")) await endShares(tx, me, otherId);
  });
}

/** Readers one person can have blocked. */
export const MAX_BLOCKS = 500;

/**
 * Blocks a reader: ends any friendship, request and shared lists, and hides each from the other. Books
 * lent between them stay lent under the name written down, without the link to the account.
 */
export async function blockReader(db: DbLike, me: string, otherId: string) {
  if (me === otherId) throw invalid("That's you");
  await db.transaction(async (tx) => {
    const other = await tx.query.user.findFirst({ where: eq(user.id, otherId), columns: { id: true } });
    if (!other) throw notFound("Reader");
    if ((await tx.$count(blocks, eq(blocks.userId, me))) >= MAX_BLOCKS) throw invalid(`You can block up to ${MAX_BLOCKS} readers`);
    await tx.delete(friendships).where(pair(me, otherId));
    await endShares(tx, me, otherId);
    await tx
      .update(copies)
      .set({ lentToUser: null })
      .where(or(and(eq(copies.userId, me), eq(copies.lentToUser, otherId)), and(eq(copies.userId, otherId), eq(copies.lentToUser, me))));
    await tx.insert(blocks).values({ userId: me, blockedId: otherId }).onConflictDoNothing();
  });
}

/** Lifts a block. They are strangers again, not friends. */
export async function unblockReader(db: DbLike, me: string, otherId: string) {
  await db.delete(blocks).where(and(eq(blocks.userId, me), eq(blocks.blockedId, otherId)));
}

/** The readers someone has blocked, most recent first. */
export async function blockedBy(db: DbLike, me: string): Promise<Reader[]> {
  const rows = await db.query.blocks.findMany({ where: eq(blocks.userId, me), orderBy: [desc(blocks.createdAt)] });
  if (rows.length === 0) return [];
  const people = await readersFrom(db, await db.query.user.findMany({ where: inArray(user.id, rows.map((r) => r.blockedId)) }));
  return rows.flatMap((r) => people.get(r.blockedId) ?? []);
}

/** Makes an inviter and the reader they brought in friends. */
export async function befriend(db: DbLike, a: string, b: string, now = new Date()) {
  if (a === b) return;
  await db.transaction(async (tx) => {
    if (await isBlocked(tx, a, b)) return;
    const row = await rowBetween(tx, a, b);
    if (row?.status === "accepted") return;
    if (row) await tx.update(friendships).set({ status: "accepted", acceptedAt: now }).where(pair(a, b));
    else await tx.insert(friendships).values({ requesterId: a, addresseeId: b, status: "accepted", acceptedAt: now });
  });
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
  const byId = await readersFrom(db, people);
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

/** Friends' reading in the last this-many days shows on Home. */
export const ACTIVITY_DAYS = 30;

export type FriendActivity = {
  reader: Reader;
  kind: "started" | "finished";
  workId: string;
  title: string;
  author: string | null;
  coverUrl: string | null;
  /** The day it happened. */
  on: string;
};

/** What friends started and finished lately, newest first: one entry per friend and book. Ratings stay private. */
export async function friendsActivity(db: DbLike, me: string, today: string, limit = 10): Promise<FriendActivity[]> {
  const rows = await db.query.friendships.findMany({
    where: and(eq(friendships.status, "accepted"), or(eq(friendships.requesterId, me), eq(friendships.addresseeId, me))),
  });
  const ids = [...new Set(rows.map((r) => (r.requesterId === me ? r.addresseeId : r.requesterId)))];
  if (ids.length === 0) return [];
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - ACTIVITY_DAYS * 86_400_000).toISOString().slice(0, 10);
  const reads = await db
    .select({ userId: readThroughs.userId, workId: readThroughs.workId, outcome: readThroughs.outcome, startedAt: readThroughs.startedAt, finishedAt: readThroughs.finishedAt })
    .from(readThroughs)
    .where(and(inArray(readThroughs.userId, ids), or(gte(readThroughs.finishedAt, since), and(eq(readThroughs.outcome, "in_progress"), gte(readThroughs.startedAt, since)))));
  type Event = (typeof reads)[number] & { kind: FriendActivity["kind"]; on: string };
  const events = reads
    .flatMap((r): Event[] => {
      if (r.outcome === "finished" && r.finishedAt && r.finishedAt >= since && r.finishedAt <= today) return [{ ...r, kind: "finished" as const, on: r.finishedAt }];
      if (r.outcome === "in_progress" && r.startedAt && r.startedAt >= since && r.startedAt <= today) return [{ ...r, kind: "started" as const, on: r.startedAt }];
      return [];
    })
    .sort((a, b) => b.on.localeCompare(a.on) || (a.kind === "finished" ? -1 : 1));
  // One line per friend and book: the latest thing that happened to it.
  const seen = new Set<string>();
  const latest = events.filter((e) => !seen.has(`${e.userId}:${e.workId}`) && seen.add(`${e.userId}:${e.workId}`)).slice(0, limit);
  if (latest.length === 0) return [];
  const [people, ws] = await Promise.all([
    db.query.user.findMany({ where: inArray(user.id, [...new Set(latest.map((e) => e.userId))]) }),
    db.query.works.findMany({ where: inArray(works.id, [...new Set(latest.map((e) => e.workId))]), with: { editions: { columns: { coverUrl: true } } } }),
  ]);
  const readers = await readersFrom(db, people);
  const books = new Map(ws.map((w) => [w.id, w]));
  return latest.flatMap((e) => {
    const reader = readers.get(e.userId);
    const w = books.get(e.workId);
    if (!reader || !w) return [];
    return [{ reader, kind: e.kind, workId: w.id, title: w.title, author: w.authors[0] ?? null, coverUrl: w.editions.find((x) => x.coverUrl)?.coverUrl ?? null, on: e.on }];
  });
}

export type Borrowing = { owner: Reader; workId: string; title: string; author: string | null; lentAt: string | null; dueBackAt: string | null };

/** Books this reader has from friends who lent them through Readmoth. */
export async function borrowedFromFriends(db: DbLike, me: string): Promise<Borrowing[]> {
  const rows = await db
    .select({ ownerId: copies.userId, workId: works.id, title: works.title, authors: works.authors, lentAt: copies.lentAt, dueBackAt: copies.dueBackAt })
    .from(copies)
    .innerJoin(editions, eq(copies.editionId, editions.id))
    .innerJoin(works, eq(editions.workId, works.id))
    .where(and(eq(copies.lentToUser, me), isNotNull(copies.lentTo)));
  if (rows.length === 0) return [];
  const owners = await db.query.user.findMany({ where: inArray(user.id, [...new Set(rows.map((r) => r.ownerId))]) });
  const byId = await readersFrom(db, owners);
  return rows
    .filter((r) => byId.has(r.ownerId))
    .map((r) => ({ owner: byId.get(r.ownerId)!, workId: r.workId, title: r.title, author: r.authors[0] ?? null, lentAt: r.lentAt, dueBackAt: r.dueBackAt }))
    .sort((a, b) => (a.dueBackAt ?? "9999").localeCompare(b.dueBackAt ?? "9999"));
}
