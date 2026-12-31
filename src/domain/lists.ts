import { and, asc, desc, eq, gt, inArray, ne, sql } from "drizzle-orm";
import type { DbLike } from "@/db";
import { copies, editions, listItems, lists, readingStatus, readThroughs, works, type ReadingStatus } from "@/db/schema";
import { requireDate, todayUtc } from "./dates";
import { conflict, invalid, notFound } from "./errors";
import { ownedThroughLinks } from "./library-links";
import { needsRebalance, positionBetween } from "./ordering";

const MAX_NAME = 80;
const MAX_DESCRIPTION = 1000;
const MAX_ITEM_NOTE = 1000;
export const MAX_LISTS = 200;
export const MAX_LIST_ITEMS = 1000;

type List = typeof lists.$inferSelect;

function validName(raw: string) {
  const name = raw.replace(/\s+/g, " ").trim();
  if (!name) throw invalid("Give the list a name");
  if (name.length > MAX_NAME) throw invalid(`Keep list names under ${MAX_NAME} characters`);
  return name;
}

function validDescription(raw: string | null | undefined) {
  const d = raw?.trim() || null;
  if (d && d.length > MAX_DESCRIPTION) throw invalid("That description is too long");
  return d;
}

export async function getOwnedList(db: DbLike, userId: string, id: string): Promise<List> {
  const list = await db.query.lists.findFirst({ where: and(eq(lists.id, id), eq(lists.userId, userId)) });
  if (!list) throw notFound("List");
  return list;
}

export async function createList(db: DbLike, userId: string, input: { name: string; description?: string | null } & Partial<Pick<List, "importedFrom" | "importedShelf">>) {
  const values = { userId, name: validName(input.name), description: validDescription(input.description), importedFrom: input.importedFrom, importedShelf: input.importedShelf };
  return db.transaction(async (tx) => {
    if ((await tx.$count(lists, eq(lists.userId, userId))) >= MAX_LISTS) throw invalid(`You can keep up to ${MAX_LISTS} lists`);
    const [row] = await tx.insert(lists).values(values).returning();
    return row!;
  });
}

export async function updateList(
  db: DbLike,
  userId: string,
  id: string,
  patch: { name?: string; description?: string | null },
) {
  await getOwnedList(db, userId, id);
  const set: Partial<typeof lists.$inferInsert> = {};
  if (patch.name !== undefined) set.name = validName(patch.name);
  if (patch.description !== undefined) set.description = validDescription(patch.description);
  const [row] = await db.update(lists).set(set).where(eq(lists.id, id)).returning();
  return row!;
}

export async function deleteList(db: DbLike, userId: string, id: string) {
  await getOwnedList(db, userId, id);
  await db.delete(lists).where(eq(lists.id, id));
}

/** Adds a book at the end of a list, or at its top. */
export async function addToList(db: DbLike, userId: string, listId: string, workId: string, note?: string | null, at: "top" | "end" = "end") {
  const text = note?.trim() || null;
  if (text && text.length > MAX_ITEM_NOTE) throw invalid(`Keep the note under ${MAX_ITEM_NOTE} characters`);
  await db.transaction(async (tx) => {
    await getOwnedList(tx, userId, listId);
    const work = await tx.query.works.findFirst({ where: eq(works.id, workId), columns: { id: true } });
    if (!work) throw notFound("Book");
    const existing = await tx.query.listItems.findFirst({ where: and(eq(listItems.listId, listId), eq(listItems.workId, workId)) });
    if (existing) throw conflict("That book is already on this list");
    const [stats] = await tx
      .select({ n: sql<number>`count(*)`, min: sql<number | null>`min(${listItems.position})`, max: sql<number | null>`max(${listItems.position})` })
      .from(listItems)
      .where(eq(listItems.listId, listId));
    if (Number(stats?.n ?? 0) >= MAX_LIST_ITEMS) throw invalid(`Lists hold up to ${MAX_LIST_ITEMS} books`);
    const position = at === "top" ? positionBetween(null, stats?.min ?? null) : positionBetween(stats?.max ?? null, null);
    await tx.insert(listItems).values({ listId, workId, position, note: text });
    await tx.update(lists).set({ updatedAt: new Date() }).where(eq(lists.id, listId));
  });
}

/** Adds several of the reader's own books at the end, in the order given. Ones already on the list are left alone. Returns how many were added. */
export async function addManyToList(db: DbLike, userId: string, listId: string, workIds: string[]): Promise<number> {
  const asked = [...new Set(workIds)];
  if (asked.length === 0) throw invalid("Pick some books first");
  if (asked.length > MAX_LIST_ITEMS) throw invalid(`Lists hold up to ${MAX_LIST_ITEMS} books`);
  return db.transaction(async (tx) => {
    await getOwnedList(tx, userId, listId);
    const tracked = await tx.select({ id: readingStatus.workId }).from(readingStatus).where(and(eq(readingStatus.userId, userId), inArray(readingStatus.workId, asked)));
    const owned = await tx.selectDistinct({ id: editions.workId }).from(copies).innerJoin(editions, eq(copies.editionId, editions.id)).where(and(eq(copies.userId, userId), inArray(editions.workId, asked)));
    const mine = new Set([...tracked, ...owned].map((r) => r.id));
    if (asked.some((id) => !mine.has(id))) throw notFound("Book");
    const present = await tx.select({ id: listItems.workId, position: listItems.position }).from(listItems).where(eq(listItems.listId, listId));
    const on = new Set(present.map((p) => p.id));
    const fresh = asked.filter((id) => !on.has(id));
    if (fresh.length === 0) return 0;
    if (present.length + fresh.length > MAX_LIST_ITEMS) throw invalid(`Lists hold up to ${MAX_LIST_ITEMS} books. This one has room for ${MAX_LIST_ITEMS - present.length} more`);
    const last = present.reduce((max, p) => Math.max(max, p.position), 0);
    await tx.insert(listItems).values(fresh.map((workId, i) => ({ listId, workId, position: last + i + 1 })));
    await tx.update(lists).set({ updatedAt: new Date() }).where(eq(lists.id, listId));
    return fresh.length;
  });
}

export async function removeFromList(db: DbLike, userId: string, listId: string, workId: string) {
  await getOwnedList(db, userId, listId);
  await db.delete(listItems).where(and(eq(listItems.listId, listId), eq(listItems.workId, workId)));
}

/** Moves a book to just after another one, or to the top (null). */
export async function moveInList(db: DbLike, userId: string, listId: string, workId: string, afterWorkId: string | null) {
  await getOwnedList(db, userId, listId);
  if (afterWorkId === workId) return;
  await db.transaction((tx) => move(tx, listId, workId, afterWorkId));
}

/** Moves a book to the end, wherever that is by now. */
export async function moveToEnd(db: DbLike, userId: string, listId: string, workId: string) {
  await getOwnedList(db, userId, listId);
  await db.transaction(async (tx) => {
    const last = await tx.query.listItems.findFirst({ where: eq(listItems.listId, listId), orderBy: [desc(listItems.position)] });
    if (last && last.workId !== workId) await move(tx, listId, workId, last.workId);
  });
}

async function move(db: DbLike, listId: string, workId: string, afterWorkId: string | null): Promise<void> {
  const item = await db.query.listItems.findFirst({ where: and(eq(listItems.listId, listId), eq(listItems.workId, workId)) });
  if (!item) throw notFound("List item");
  let before: number | null = null;
  if (afterWorkId) {
    const anchor = await db.query.listItems.findFirst({
      where: and(eq(listItems.listId, listId), eq(listItems.workId, afterWorkId)),
    });
    if (!anchor) throw notFound("List item");
    before = anchor.position;
  }
  const scope = and(eq(listItems.listId, listId), ne(listItems.workId, workId));
  const next = await db.query.listItems.findFirst({
    where: before === null ? scope : and(scope, gt(listItems.position, before)),
    orderBy: [asc(listItems.position)],
  });
  const after = next?.position ?? null;
  if (needsRebalance(before, after)) {
    const all = await db.query.listItems.findMany({ where: eq(listItems.listId, listId), orderBy: [asc(listItems.position)] });
    for (const [i, it] of all.entries()) {
      await db.update(listItems).set({ position: i + 1 }).where(and(eq(listItems.listId, listId), eq(listItems.workId, it.workId)));
    }
    return move(db, listId, workId, afterWorkId);
  }
  await db
    .update(listItems)
    .set({ position: positionBetween(before, after) })
    .where(and(eq(listItems.listId, listId), eq(listItems.workId, workId)));
}

function newSlug() {
  const bytes = crypto.getRandomValues(new Uint8Array(9));
  return Buffer.from(bytes).toString("base64url");
}

/** Turns on the public link (idempotent). The slug is random so private lists can't be guessed. */
export async function shareList(db: DbLike, userId: string, listId: string) {
  const list = await getOwnedList(db, userId, listId);
  if (list.shareSlug) return list.shareSlug;
  const slug = newSlug();
  await db.update(lists).set({ shareSlug: slug }).where(eq(lists.id, listId));
  return slug;
}

export async function unshareList(db: DbLike, userId: string, listId: string) {
  await getOwnedList(db, userId, listId);
  await db.update(lists).set({ shareSlug: null }).where(eq(lists.id, listId));
}

export async function listWithItems(db: DbLike, where: { userId: string; id: string } | { slug: string }) {
  const list = await db.query.lists.findFirst({
    where: "slug" in where ? eq(lists.shareSlug, where.slug) : and(eq(lists.id, where.id), eq(lists.userId, where.userId)),
    with: {
      items: {
        orderBy: [asc(listItems.position)],
        with: { work: { with: { editions: true } } },
      },
    },
  });
  if (!list) throw notFound("List");
  return list;
}

export async function listsFor(db: DbLike, userId: string) {
  return db.query.lists.findMany({
    where: eq(lists.userId, userId),
    orderBy: [desc(lists.updatedAt)],
    with: { items: { orderBy: [asc(listItems.position)], with: { work: { with: { editions: true } } } } },
  });
}

/** Where the list's owner stands with one of its books. */
export type ListBook = { status: ReadingStatus | null; read: boolean; owned: boolean };

export type ListProgress = {
  total: number;
  read: number;
  reading: number;
  owned: number;
  /** The first book on the list not yet read, started or given up on. */
  next: string | null;
};

/** For each work: its status, whether it was ever finished, and whether a copy is on hand. */
export async function listBooks(db: DbLike, userId: string, workIds: string[]): Promise<Map<string, ListBook>> {
  const out = new Map<string, ListBook>(workIds.map((w) => [w, { status: null, read: false, owned: false }]));
  if (workIds.length === 0) return out;
  const [statuses, finished, owned] = await Promise.all([
    db
      .select({ workId: readingStatus.workId, status: readingStatus.status })
      .from(readingStatus)
      .where(and(eq(readingStatus.userId, userId), inArray(readingStatus.workId, workIds))),
    db
      .selectDistinct({ workId: readThroughs.workId })
      .from(readThroughs)
      .where(and(eq(readThroughs.userId, userId), eq(readThroughs.outcome, "finished"), inArray(readThroughs.workId, workIds))),
    ownedThroughLinks(db, userId, workIds),
  ]);
  for (const s of statuses) out.get(s.workId)!.status = s.status;
  for (const f of finished) out.get(f.workId)!.read = true;
  for (const id of owned) out.get(id)!.owned = true;
  for (const b of out.values()) if (b.status === "read") b.read = true;
  return out;
}

export function listProgress(workIds: string[], books: Map<string, ListBook>): ListProgress {
  const all = workIds.map((w) => [w, books.get(w)] as const);
  return {
    total: workIds.length,
    read: all.filter(([, b]) => b?.read).length,
    reading: all.filter(([, b]) => b?.status === "reading").length,
    owned: all.filter(([, b]) => b?.owned).length,
    next: all.find(([, b]) => !b || (!b.read && b.status !== "reading" && b.status !== "paused" && b.status !== "dnf"))?.[0] ?? null,
  };
}

// ─── Goals ───────────────────────────────────────────────────────────────────

export type ListGoal = {
  /** Books to read from the list. */
  target: number;
  done: number;
  left: number;
  dueOn: string | null;
  /** Days left including today; null without a deadline. */
  daysLeft: number | null;
  /** Roughly how often a book needs finishing to make it, in days. Null when it takes more than one a day. */
  everyDays: number | null;
  /** Books a day it takes, when there are more books left than days. */
  perDay: number | null;
  status: "done" | "open" | "overdue";
};

/** Sets a goal on a list: read `target` of its books (null: all of them), by `dueOn` (null: whenever). */
export async function setListGoal(db: DbLike, userId: string, listId: string, input: { target: number | null; dueOn: string | null }, today: string = todayUtc()) {
  await getOwnedList(db, userId, listId);
  const target = input.target ?? null;
  if (target !== null && (!Number.isInteger(target) || target < 1 || target > MAX_LIST_ITEMS)) throw invalid("Pick how many books, from 1 up");
  const dueOn = requireDate(input.dueOn, "Deadline");
  if (dueOn && dueOn < today) throw invalid("Pick a deadline from today on");
  const [row] = await db.update(lists).set({ hasGoal: true, goalTarget: target, dueOn }).where(eq(lists.id, listId)).returning();
  return row!;
}

export async function clearListGoal(db: DbLike, userId: string, listId: string) {
  await getOwnedList(db, userId, listId);
  await db.update(lists).set({ hasGoal: false, goalTarget: null, dueOn: null }).where(eq(lists.id, listId));
}

const dayMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/** Where a list's goal stands, from its progress. Null when the list has no goal. */
export function listGoal(list: Pick<List, "hasGoal" | "goalTarget" | "dueOn">, progress: Pick<ListProgress, "total" | "read">, today: string): ListGoal | null {
  if (!list.hasGoal) return null;
  // "All of them" follows the list as books are added; a number can't ask for more books than it holds.
  const target = Math.max(1, Math.min(list.goalTarget ?? progress.total, Math.max(progress.total, 1)));
  const done = Math.min(progress.read, target);
  const left = target - done;
  const daysLeft = list.dueOn ? Math.round((dayMs(list.dueOn) - dayMs(today)) / 86_400_000) + 1 : null;
  const status = left === 0 ? "done" : daysLeft !== null && daysLeft <= 0 ? "overdue" : "open";
  const paced = status === "open" && daysLeft !== null;
  const everyDays = paced && left <= daysLeft ? Math.floor(daysLeft / left) : null;
  const perDay = paced && left > daysLeft ? Math.ceil(left / daysLeft) : null;
  return { target, done, left, dueOn: list.dueOn, daysLeft, everyDays, perDay, status };
}
