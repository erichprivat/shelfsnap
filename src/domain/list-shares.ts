import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { DbLike } from "@/db";
import { listItems, lists, listShares, user } from "@/db/schema";
import { invalid, notFound } from "./errors";
import { addToList, createList, getOwnedList, listWithItems } from "./lists";
import { areFriends, friendsOverview, type Reader } from "./friends";
import { plateOf, shortName } from "./profile";

/** Friends one list can be shared with. */
export const MAX_SHARES_PER_LIST = 25;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const normalEmail = (raw: string) => raw.trim().toLowerCase();

async function emailOf(db: DbLike, userId: string) {
  const me = await db.query.user.findFirst({ where: eq(user.id, userId), columns: { email: true } });
  if (!me) throw notFound("Account");
  return normalEmail(me.email);
}

type Owner = { id: string; name: string | null; email: string; handle: string | null; plateEmblem: string | null; plateColour: string | null };

/** How a friend sees the sharer: their first name or handle, their address only if they have neither, and their bookplate. */
const sharer = (u: Owner | undefined) => {
  if (!u) return { from: "A friend", fromHandle: null, fromPlate: null };
  const name = shortName({ name: u.name ?? "", handle: u.handle });
  return { from: name === "A reader" ? u.email : name, fromHandle: u.handle, fromPlate: plateOf({ ...u, name: u.name ?? "" }) };
};

/** Shares a list with a friend's email address. Sharing again is harmless. */
export async function shareListWith(db: DbLike, ownerId: string, listId: string, rawEmail: string) {
  await getOwnedList(db, ownerId, listId);
  const email = normalEmail(rawEmail);
  if (!EMAIL.test(email) || email.length > 254) throw invalid("That doesn't look like an email address");
  if (email === (await emailOf(db, ownerId))) throw invalid("That's your own address");
  const existing = await db.select({ email: listShares.email }).from(listShares).where(eq(listShares.listId, listId));
  if (existing.some((s) => s.email === email)) return email;
  if (existing.length >= MAX_SHARES_PER_LIST) throw invalid(`A list can be shared with up to ${MAX_SHARES_PER_LIST} people`);
  await db.insert(listShares).values({ listId, email }).onConflictDoNothing();
  return email;
}

export async function unshareListWith(db: DbLike, ownerId: string, listId: string, rawEmail: string) {
  await getOwnedList(db, ownerId, listId);
  await db.delete(listShares).where(and(eq(listShares.listId, listId), eq(listShares.email, normalEmail(rawEmail))));
}

/** A share as the owner sees it: a friend (address kept back), or an address they typed. */
export type ShareEntry = { email: string | null; friend: Reader | null };

/**
 * Who the owner shared a list with, oldest first. A share with a friend shows as that friend (their
 * bookplate and name), never their address; one typed in by address shows that address.
 */
export async function sharesOf(db: DbLike, ownerId: string, listId: string): Promise<ShareEntry[]> {
  await getOwnedList(db, ownerId, listId);
  const rows = await db.select({ email: listShares.email }).from(listShares).where(eq(listShares.listId, listId)).orderBy(asc(listShares.createdAt));
  const { friends } = await friendsOverview(db, ownerId);
  const accounts = friends.length ? await db.query.user.findMany({ where: inArray(user.id, friends.map((f) => f.id)), columns: { id: true, email: true } }) : [];
  const friendByEmail = new Map(accounts.map((a) => [a.email.toLowerCase(), friends.find((f) => f.id === a.id)!]));
  return rows.map((r) => {
    const friend = friendByEmail.get(r.email) ?? null;
    return { email: friend ? null : r.email, friend };
  });
}

/** Stops sharing a list with a friend. */
export async function unshareListWithFriend(db: DbLike, ownerId: string, listId: string, friendId: string) {
  const friend = await db.query.user.findFirst({ where: eq(user.id, friendId), columns: { email: true } });
  if (friend) await unshareListWith(db, ownerId, listId, friend.email);
}

/** Shares a list with a friend, by their account rather than an address typed in. */
export async function shareListWithFriend(db: DbLike, ownerId: string, listId: string, friendId: string) {
  if (!(await areFriends(db, ownerId, friendId))) throw invalid("You can share with friends here. Type an address for anyone else");
  const friend = await db.query.user.findFirst({ where: eq(user.id, friendId), columns: { email: true } });
  if (!friend) throw notFound("Friend");
  return shareListWith(db, ownerId, listId, friend.email);
}

/** Lists friends shared with this reader, with who shared them. */
export async function listsSharedWith(db: DbLike, userId: string) {
  const email = await emailOf(db, userId);
  const rows = await db
    .select({ listId: listShares.listId, seenAt: listShares.seenAt, ownerId: lists.userId, owner: { id: user.id, name: user.name, email: user.email, handle: user.handle, plateEmblem: user.plateEmblem, plateColour: user.plateColour } })
    .from(listShares)
    .innerJoin(lists, eq(listShares.listId, lists.id))
    .innerJoin(user, eq(lists.userId, user.id))
    .where(eq(listShares.email, email));
  const mine = rows.filter((r) => r.ownerId !== userId);
  if (mine.length === 0) return [];
  const full = await db.query.lists.findMany({
    where: inArray(lists.id, mine.map((r) => r.listId)),
    with: { items: { orderBy: [asc(listItems.position)], with: { work: { with: { editions: true } } } } },
  });
  return full.map((l) => {
    const r = mine.find((m) => m.listId === l.id)!;
    return { ...l, ...sharer(r.owner), seen: r.seenAt !== null };
  });
}

/** A list this reader may open: their own, or one shared with their address. */
export async function visibleList(db: DbLike, userId: string, listId: string) {
  const own = await db.query.lists.findFirst({ where: and(eq(lists.id, listId), eq(lists.userId, userId)), columns: { id: true } });
  if (own) return { list: await listWithItems(db, { userId, id: listId }), from: null, fromHandle: null, fromPlate: null };
  const email = await emailOf(db, userId);
  const share = await db.query.listShares.findFirst({ where: and(eq(listShares.listId, listId), eq(listShares.email, email)) });
  if (!share) throw notFound("List");
  const list = await db.query.lists.findFirst({
    where: eq(lists.id, listId),
    with: { items: { orderBy: [asc(listItems.position)], with: { work: { with: { editions: true } } } } },
  });
  if (!list) throw notFound("List");
  const owner = await db.query.user.findFirst({
    where: eq(user.id, list.userId),
    columns: { id: true, name: true, email: true, handle: true, plateEmblem: true, plateColour: true },
  });
  return { list, ...sharer(owner) };
}

/** The friend opened it: Home stops mentioning it. */
export async function markShareSeen(db: DbLike, userId: string, listId: string, now = new Date()) {
  const email = await emailOf(db, userId);
  await db
    .update(listShares)
    .set({ seenAt: now })
    .where(and(eq(listShares.listId, listId), eq(listShares.email, email), isNull(listShares.seenAt)));
}

/** The friend doesn't want it in their Lists any more. */
export async function leaveSharedList(db: DbLike, userId: string, listId: string) {
  const email = await emailOf(db, userId);
  await db.delete(listShares).where(and(eq(listShares.listId, listId), eq(listShares.email, email)));
}

/** Copies a shared list into the reader's own lists, books in the same order. */
export async function copySharedList(db: DbLike, userId: string, listId: string) {
  const { list, from } = await visibleList(db, userId, listId);
  if (!from) throw invalid("That's already your list");
  const copy = await createList(db, userId, { name: list.name, description: list.description ? `${list.description.slice(0, 960)}\n\nFrom ${from}.` : `From ${from}.` });
  for (const item of list.items) await addToList(db, userId, copy.id, item.workId, item.note);
  return copy;
}
