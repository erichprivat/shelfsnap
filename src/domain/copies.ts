import { and, asc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import type { DbLike } from "@/db";
import { copies, copyFormats, editions, user, type CopyFormat } from "@/db/schema";
import { areFriends } from "./friends";
import { readerName } from "./profile";
import { conflict, invalid, notFound } from "./errors";
import { getOwnedLocation } from "./locations";
import { needsRebalance, positionBetween } from "./ordering";
import { latestAllowedDate, requireDate, todayUtc, type IsoDate } from "./dates";

type Copy = typeof copies.$inferSelect;

export async function getOwnedCopy(db: DbLike, userId: string, id: string): Promise<Copy> {
  const copy = await db.query.copies.findFirst({ where: and(eq(copies.id, id), eq(copies.userId, userId)) });
  if (!copy) throw notFound("Copy");
  return copy;
}

const inLocation = (userId: string, locationId: string | null) =>
  and(eq(copies.userId, userId), locationId ? eq(copies.locationId, locationId) : isNull(copies.locationId));

async function endPosition(db: DbLike, userId: string, locationId: string | null) {
  const [row] = await db
    .select({ p: sql<number | null>`max(${copies.position})` })
    .from(copies)
    .where(inLocation(userId, locationId));
  return row?.p ?? null;
}

export function formatForBinding(binding: (typeof editions.$inferSelect)["binding"]): CopyFormat {
  return binding === "ebook" ? "ebook" : binding === "audio" ? "audio" : "physical";
}

/** Copies the user already owns of the same edition, or of any edition of the same work. */
export async function findDuplicates(db: DbLike, userId: string, editionId: string) {
  const edition = await db.query.editions.findFirst({ where: eq(editions.id, editionId) });
  if (!edition) throw notFound("Edition");
  const owned = await db
    .select({ copy: copies, workId: editions.workId })
    .from(copies)
    .innerJoin(editions, eq(copies.editionId, editions.id))
    .where(and(eq(copies.userId, userId), eq(editions.workId, edition.workId)));
  return {
    sameEdition: owned.filter((o) => o.copy.editionId === editionId).map((o) => o.copy),
    otherEditions: owned.filter((o) => o.copy.editionId !== editionId).map((o) => o.copy),
  };
}

export type AddCopyInput = {
  editionId: string;
  format?: CopyFormat;
  locationId?: string | null;
  acquiredAt?: string | null;
  condition?: Copy["condition"];
  notes?: string | null;
  /** Set when the user has seen the duplicate warning and wants a second copy anyway. */
  allowDuplicate?: boolean;
};

export const MAX_COPY_NOTES = 2000;
const CONDITIONS = copies.condition.enumValues;

function validCopyNotes(raw: string | null | undefined) {
  const notes = raw?.trim() || null;
  if (notes && notes.length > MAX_COPY_NOTES) throw invalid(`Keep the note under ${MAX_COPY_NOTES.toLocaleString("en")} characters`);
  return notes;
}

function validCondition(raw: Copy["condition"] | undefined) {
  if (raw && !CONDITIONS.includes(raw)) throw invalid("Pick one of the listed conditions");
  return raw ?? null;
}

export async function addCopy(db: DbLike, userId: string, input: AddCopyInput): Promise<Copy> {
  // Checked and added in one step, so a double tap adds one copy.
  return db.transaction((tx) => insertCopy(tx, userId, input));
}

async function insertCopy(db: DbLike, userId: string, input: AddCopyInput): Promise<Copy> {
  const edition = await db.query.editions.findFirst({ where: eq(editions.id, input.editionId) });
  if (!edition) throw notFound("Edition");
  const locationId = input.locationId ?? null;
  if (locationId) await getOwnedLocation(db, userId, locationId);

  const format = input.format ?? formatForBinding(edition.binding);
  if (!copyFormats.includes(format)) throw invalid("Pick print, ebook or audiobook");
  if (format !== "physical" && locationId) throw invalid("Only physical books go on a shelf");

  if (!input.allowDuplicate) {
    const { sameEdition } = await findDuplicates(db, userId, input.editionId);
    if (sameEdition.some((c) => c.format === format)) {
      throw conflict("You already own this edition. Add it again to keep a second copy.");
    }
  }

  const acquiredAt = requireDate(input.acquiredAt, "Acquired date");
  if (acquiredAt && acquiredAt > latestAllowedDate()) throw invalid("Acquired date can't be in the future");

  const end = await endPosition(db, userId, locationId);
  const [row] = await db
    .insert(copies)
    .values({
      userId,
      editionId: input.editionId,
      format,
      locationId,
      position: positionBetween(end, null),
      acquiredAt,
      condition: validCondition(input.condition),
      notes: validCopyNotes(input.notes),
    })
    .returning();
  return row!;
}

/** Moves a copy to the end of another location's shelf. */
export async function moveCopy(db: DbLike, userId: string, copyId: string, locationId: string | null) {
  const copy = await getOwnedCopy(db, userId, copyId);
  if (copy.locationId === locationId) return copy;
  if (locationId) await getOwnedLocation(db, userId, locationId);
  if (copy.format !== "physical" && locationId) throw invalid("Only physical books go on a shelf");
  const end = await endPosition(db, userId, locationId);
  const [row] = await db
    .update(copies)
    .set({ locationId, position: positionBetween(end, null) })
    .where(eq(copies.id, copyId))
    .returning();
  return row!;
}

export const MAX_BULK_MOVE = 500;

/**
 * Moves several copies to the end of one shelf, standing in the order given (the order they were
 * picked, or the order they stood). Copies already on that shelf stay where they are.
 */
export async function moveCopies(db: DbLike, userId: string, copyIds: string[], locationId: string | null) {
  const ids = [...new Set(copyIds)];
  if (ids.length === 0) throw invalid("Pick at least one book");
  if (ids.length > MAX_BULK_MOVE) throw invalid(`Move at most ${MAX_BULK_MOVE} books at a time`);
  if (locationId) await getOwnedLocation(db, userId, locationId);
  const owned = await db.query.copies.findMany({ where: and(eq(copies.userId, userId), inArray(copies.id, ids)) });
  if (owned.length !== ids.length) throw notFound("Copy");
  if (locationId && owned.some((c) => c.format !== "physical")) throw invalid("Only physical books go on a shelf");
  const byId = new Map(owned.map((c) => [c.id, c]));
  const moving = ids.map((id) => byId.get(id)!).filter((c) => c.locationId !== locationId);
  if (moving.length === 0) return 0;
  await db.transaction(async (tx) => {
    let end = await endPosition(tx, userId, locationId);
    for (const c of moving) {
      end = positionBetween(end, null);
      await tx.update(copies).set({ locationId, position: end }).where(eq(copies.id, c.id));
    }
  });
  return moving.length;
}

/**
 * Places a copy directly after `afterCopyId` on the same shelf (or first when null).
 * Renumbers the shelf when repeated inserts have worn the gaps too thin.
 */
export async function reorderCopy(db: DbLike, userId: string, copyId: string, afterCopyId: string | null) {
  const copy = await getOwnedCopy(db, userId, copyId);
  if (afterCopyId === copyId) return copy;

  let before: number | null = null;
  if (afterCopyId) {
    const anchor = await getOwnedCopy(db, userId, afterCopyId);
    if (anchor.locationId !== copy.locationId) throw invalid("Both books must be on the same shelf");
    before = anchor.position;
  }
  const scope = and(inLocation(userId, copy.locationId), ne(copies.id, copyId));
  const next = await db.query.copies.findFirst({
    where: before === null ? scope : and(scope, gt(copies.position, before)),
    orderBy: [asc(copies.position)],
  });
  const after = next?.position ?? null;

  if (needsRebalance(before, after)) {
    await renumberShelf(db, userId, copy.locationId);
    return reorderCopy(db, userId, copyId, afterCopyId);
  }
  const [row] = await db
    .update(copies)
    .set({ position: positionBetween(before, after) })
    .where(eq(copies.id, copyId))
    .returning();
  return row!;
}

async function renumberShelf(db: DbLike, userId: string, locationId: string | null) {
  const shelf = await db.query.copies.findMany({ where: inLocation(userId, locationId), orderBy: [asc(copies.position)] });
  for (const [i, c] of shelf.entries()) {
    await db.update(copies).set({ position: i + 1 }).where(eq(copies.id, c.id));
  }
}

export async function lendCopy(
  db: DbLike,
  userId: string,
  copyId: string,
  input: { to: string; friendId?: string | null; on?: string | null; dueBack?: string | null },
  now = new Date(),
) {
  const copy = await getOwnedCopy(db, userId, copyId);
  if (copy.format !== "physical") throw invalid("Only physical copies can be lent out");
  if (copy.lentTo) throw conflict(`This copy is already with ${copy.lentTo}`);
  // Lent to a Readmoth friend: their name comes from their profile, and they can see the loan.
  let lentToUser: string | null = null;
  let to = input.to.replace(/\s+/g, " ").trim();
  if (input.friendId) {
    if (!(await areFriends(db, userId, input.friendId))) throw invalid("You can only pick a friend here. Type their name instead");
    const friend = await db.query.user.findFirst({ where: eq(user.id, input.friendId) });
    if (!friend) throw notFound("Friend");
    lentToUser = friend.id;
    to = readerName(friend);
  }
  if (!to) throw invalid("Who are you lending it to?");
  if (to.length > 80) throw invalid("Keep the name under 80 characters");

  const lentAt = requireDate(input.on, "Lent date") ?? todayUtc(now);
  if (lentAt > latestAllowedDate(now)) throw invalid("Lent date can't be in the future");
  const dueBackAt = requireDate(input.dueBack, "Due date");
  if (dueBackAt && dueBackAt < lentAt) throw invalid("The due date must be after the day you lent it");

  const [row] = await db
    .update(copies)
    .set({ lentTo: to, lentToUser, lentAt, dueBackAt, remindedFor: null })
    .where(eq(copies.id, copyId))
    .returning();
  return row!;
}

/** Moves a loan's due date, or clears it with null. */
export async function changeDueDate(db: DbLike, userId: string, copyId: string, dueBack: string | null) {
  const copy = await getOwnedCopy(db, userId, copyId);
  if (!copy.lentTo) throw invalid("This copy isn't lent out");
  const dueBackAt = requireDate(dueBack, "Due date");
  if (dueBackAt && copy.lentAt && dueBackAt < copy.lentAt) throw invalid("The due date must be after the day you lent it");
  const [row] = await db.update(copies).set({ dueBackAt }).where(eq(copies.id, copyId)).returning();
  return row!;
}

export async function returnCopy(db: DbLike, userId: string, copyId: string) {
  const copy = await getOwnedCopy(db, userId, copyId);
  if (!copy.lentTo) return copy;
  const [row] = await db
    .update(copies)
    .set({ lentTo: null, lentToUser: null, lentAt: null, dueBackAt: null, remindedFor: null })
    .where(eq(copies.id, copyId))
    .returning();
  return row!;
}

export function isOverdue(copy: Pick<Copy, "lentTo" | "dueBackAt">, today: IsoDate = todayUtc()) {
  return Boolean(copy.lentTo && copy.dueBackAt && copy.dueBackAt < today);
}

export async function updateCopyDetails(
  db: DbLike,
  userId: string,
  copyId: string,
  patch: { condition?: Copy["condition"]; notes?: string | null; acquiredAt?: string | null },
) {
  await getOwnedCopy(db, userId, copyId);
  const set: Partial<typeof copies.$inferInsert> = {};
  if (patch.condition !== undefined) set.condition = validCondition(patch.condition);
  if (patch.notes !== undefined) set.notes = validCopyNotes(patch.notes);
  if (patch.acquiredAt !== undefined) {
    const d = requireDate(patch.acquiredAt, "Acquired date");
    if (d && d > latestAllowedDate()) throw invalid("Acquired date can't be in the future");
    set.acquiredAt = d;
  }
  const [row] = await db.update(copies).set(set).where(eq(copies.id, copyId)).returning();
  return row!;
}

/** Removes the copy only; reading history for the work stays. */
export async function removeCopy(db: DbLike, userId: string, copyId: string) {
  await getOwnedCopy(db, userId, copyId);
  await db.delete(copies).where(eq(copies.id, copyId));
}
