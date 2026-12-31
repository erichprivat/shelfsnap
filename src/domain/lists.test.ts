import { beforeEach, describe, expect, it } from "vitest";
import { addBook, makeUser, testDb, type TestDb } from "@/test/db";
import { addCopy } from "./copies";
import { setStatus, startReread } from "./reading";
import { addManyToList, addToList, clearListGoal, createList, deleteList, listBooks, listGoal, listProgress, setListGoal, listWithItems, MAX_LISTS, moveInList, moveToEnd, removeFromList, shareList, unshareList, updateList } from "./lists";

let db: TestDb;
let me: string;
beforeEach(async () => {
  db = await testDb();
  me = await makeUser(db);
});

const titles = async (id: string) => (await listWithItems(db, { userId: me, id })).items.map((i) => i.work.title);

describe("lists", () => {
  it("validates names and descriptions", async () => {
    await expect(createList(db, me, { name: " " })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(createList(db, me, { name: "x".repeat(81) })).rejects.toMatchObject({ code: "invalid_input" });
    const l = await createList(db, me, { name: " Summer  reads ", description: "  " });
    expect(l).toMatchObject({ name: "Summer reads", description: null });
  });

  it("adds in order, refuses duplicates, removes and reorders", async () => {
    const l = await createList(db, me, { name: "L" });
    const a = await addBook(db, "Alpha", "X");
    const b = await addBook(db, "Bravo", "X");
    const c = await addBook(db, "Charlie", "X");
    for (const w of [a, b, c]) await addToList(db, me, l.id, w.workId);
    await expect(addToList(db, me, l.id, a.workId)).rejects.toMatchObject({ code: "conflict" });
    await moveInList(db, me, l.id, c.workId, null);
    expect(await titles(l.id)).toEqual(["Charlie", "Alpha", "Bravo"]);
    await moveInList(db, me, l.id, c.workId, b.workId);
    expect(await titles(l.id)).toEqual(["Alpha", "Bravo", "Charlie"]);
    await removeFromList(db, me, l.id, b.workId);
    expect(await titles(l.id)).toEqual(["Alpha", "Charlie"]);
  });

  it("adds several of the reader's own books at once, in the order picked", async () => {
    const l = await createList(db, me, { name: "L" });
    const [a, b, c] = [await addBook(db, "Alpha", "X"), await addBook(db, "Bravo", "X"), await addBook(db, "Charlie", "X")];
    await addCopy(db, me, { editionId: a.editionId, format: "physical" });
    for (const w of [b, c]) await setStatus(db, me, w.workId, "want_to_read");
    await addToList(db, me, l.id, b.workId);
    expect(await addManyToList(db, me, l.id, [c.workId, b.workId, a.workId, c.workId])).toBe(2);
    expect(await titles(l.id)).toEqual(["Bravo", "Charlie", "Alpha"]);
    expect(await addManyToList(db, me, l.id, [a.workId])).toBe(0);
  });

  it("adds nothing when a picked book or the list is somebody else's", async () => {
    const l = await createList(db, me, { name: "L" });
    const [a, b] = [await addBook(db, "Alpha", "X"), await addBook(db, "Bravo", "X")];
    const other = await makeUser(db);
    await setStatus(db, me, a.workId, "want_to_read");
    await setStatus(db, other, b.workId, "want_to_read");
    await expect(addManyToList(db, me, l.id, [])).rejects.toMatchObject({ code: "invalid_input" });
    await expect(addManyToList(db, me, l.id, [a.workId, b.workId])).rejects.toMatchObject({ code: "not_found" });
    await expect(addManyToList(db, other, l.id, [b.workId])).rejects.toMatchObject({ code: "not_found" });
    expect(await titles(l.id)).toEqual([]);
  });

  it("adds at the top when asked, and moves a book to either end", async () => {
    const l = await createList(db, me, { name: "L" });
    const [a, b, c] = [await addBook(db, "Alpha", "X"), await addBook(db, "Bravo", "X"), await addBook(db, "Charlie", "X")];
    await addToList(db, me, l.id, a.workId);
    await addToList(db, me, l.id, b.workId);
    await addToList(db, me, l.id, c.workId, null, "top");
    expect(await titles(l.id)).toEqual(["Charlie", "Alpha", "Bravo"]);
    await moveToEnd(db, me, l.id, c.workId);
    await moveToEnd(db, me, l.id, c.workId);
    expect(await titles(l.id)).toEqual(["Alpha", "Bravo", "Charlie"]);
    await moveInList(db, me, l.id, b.workId, null);
    expect(await titles(l.id)).toEqual(["Bravo", "Alpha", "Charlie"]);
  });

  it("takes the same book once when it's added twice at the same moment", async () => {
    const l = await createList(db, me, { name: "L" });
    const a = await addBook(db, "Alpha", "X");
    const res = await Promise.allSettled([addToList(db, me, l.id, a.workId), addToList(db, me, l.id, a.workId)]);
    expect(res.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(res.find((r) => r.status === "rejected")).toMatchObject({ reason: { code: "conflict" } });
  });

  it("limits how many lists and how long a note", async () => {
    const l = await createList(db, me, { name: "L" });
    const a = await addBook(db, "Alpha", "X");
    await expect(addToList(db, me, l.id, a.workId, "x".repeat(1001))).rejects.toMatchObject({ code: "invalid_input" });
    for (let i = 1; i < MAX_LISTS; i++) await createList(db, me, { name: `L${i}` });
    await expect(createList(db, me, { name: "Too many" })).rejects.toThrow(/up to/);
  });

  it("can hold books the user doesn't own", async () => {
    const l = await createList(db, me, { name: "Wishlist" });
    const w = await addBook(db, "Not mine", "X");
    await addToList(db, me, l.id, w.workId);
    expect(await titles(l.id)).toEqual(["Not mine"]);
  });

  it("shares with a stable random slug and unshares", async () => {
    const l = await createList(db, me, { name: "L" });
    const slug = await shareList(db, me, l.id);
    expect(slug).toMatch(/^[A-Za-z0-9_-]{12}$/);
    expect(await shareList(db, me, l.id)).toBe(slug);
    expect((await listWithItems(db, { slug })).id).toBe(l.id);
    await unshareList(db, me, l.id);
    await expect(listWithItems(db, { slug })).rejects.toMatchObject({ code: "not_found" });
  });

  it("is private to its owner", async () => {
    const other = await makeUser(db, "Other");
    const l = await createList(db, other, { name: "Theirs" });
    const w = await addBook(db, "Book", "X");
    await expect(addToList(db, me, l.id, w.workId)).rejects.toMatchObject({ code: "not_found" });
    await expect(updateList(db, me, l.id, { name: "Hacked" })).rejects.toMatchObject({ code: "not_found" });
    await expect(deleteList(db, me, l.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(listWithItems(db, { userId: me, id: l.id })).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("list progress", () => {
  const now = new Date("2027-03-04T12:00:00Z");
  it("counts what's read, being read and on the shelf, and picks the next one up", async () => {
    const l = await createList(db, me, { name: "Classics" });
    const [a, b, c, d, e] = [await addBook(db, "Alpha", "X"), await addBook(db, "Bravo", "X"), await addBook(db, "Charlie", "X"), await addBook(db, "Delta", "X"), await addBook(db, "Echo", "X")];
    for (const w of [a, b, c, d, e]) await addToList(db, me, l.id, w.workId);
    await setStatus(db, me, a.workId, "read", { date: "2027-01-02", now });
    await setStatus(db, me, b.workId, "reading", { date: "2027-02-01", now });
    await setStatus(db, me, c.workId, "dnf", { date: "2027-02-01", now });
    await addCopy(db, me, { editionId: d.editionId });
    await addCopy(db, me, { editionId: a.editionId });
    // Rereading a book still counts it as read.
    await setStatus(db, me, e.workId, "read", { date: "2027-01-05", now });
    await startReread(db, me, e.workId, { now });

    const ids = [a, b, c, d, e].map((w) => w.workId);
    const books = await listBooks(db, me, ids);
    expect(books.get(e.workId)).toMatchObject({ read: true, status: "reading" });
    expect(listProgress(ids, books)).toEqual({ total: 5, read: 2, reading: 2, owned: 2, next: d.workId });
  });

  it("only looks at the list owner's reading", async () => {
    const other = await makeUser(db, "Someone Else");
    const a = await addBook(db, "Alpha", "X");
    await setStatus(db, other, a.workId, "read", { date: "2027-01-02", now });
    expect(listProgress([a.workId], await listBooks(db, me, [a.workId]))).toEqual({ total: 1, read: 0, reading: 0, owned: 0, next: a.workId });
    expect(listProgress([], await listBooks(db, me, []))).toEqual({ total: 0, read: 0, reading: 0, owned: 0, next: null });
  });
});

describe("list goals", () => {
  const today = "2026-12-04";
  const progress = (total: number, read: number) => ({ total, read });

  it("sets, reads and clears a goal", async () => {
    const l = await createList(db, me, { name: "Winter" });
    expect(listGoal(l, progress(5, 1), today)).toBeNull();
    const set = await setListGoal(db, me, l.id, { target: null, dueOn: "2026-12-31" }, today);
    expect(listGoal(set, progress(5, 1), today)).toEqual({ target: 5, done: 1, left: 4, dueOn: "2026-12-31", daysLeft: 28, everyDays: 7, perDay: null, status: "open" });
    const three = await setListGoal(db, me, l.id, { target: 3, dueOn: null }, today);
    expect(listGoal(three, progress(5, 3), today)).toMatchObject({ target: 3, left: 0, daysLeft: null, everyDays: null, status: "done" });
    await clearListGoal(db, me, l.id);
    expect(listGoal((await listWithItems(db, { userId: me, id: l.id })), progress(5, 3), today)).toBeNull();
  });

  it("follows the list as it grows, and says when a deadline has passed", () => {
    const all = { hasGoal: true, goalTarget: null, dueOn: "2026-12-03" };
    expect(listGoal(all, progress(8, 6), today)).toMatchObject({ target: 8, left: 2, daysLeft: 0, status: "overdue", everyDays: null });
    // A number bigger than the list asks for the whole list, no more.
    expect(listGoal({ hasGoal: true, goalTarget: 10, dueOn: null }, progress(4, 1), today)).toMatchObject({ target: 4, left: 3 });
    // Due today still counts as one day left.
    expect(listGoal({ hasGoal: true, goalTarget: null, dueOn: today }, progress(2, 1), today)).toMatchObject({ daysLeft: 1, everyDays: 1, status: "open" });
  });

  it("asks for more than one a day when there are more books than days", () => {
    const g = { hasGoal: true, goalTarget: null, dueOn: "2026-12-08" };
    expect(listGoal(g, progress(12, 0), today)).toMatchObject({ daysLeft: 5, left: 12, everyDays: null, perDay: 3 });
    expect(listGoal(g, progress(5, 0), today)).toMatchObject({ everyDays: 1, perDay: null });
    expect(listGoal(g, progress(2, 0), today)).toMatchObject({ everyDays: 2, perDay: null });
  });

  it("refuses odd goals and other people's lists", async () => {
    const l = await createList(db, me, { name: "Winter" });
    await expect(setListGoal(db, me, l.id, { target: 0, dueOn: null }, today)).rejects.toThrow(/how many/);
    await expect(setListGoal(db, me, l.id, { target: null, dueOn: "2026-12-01" }, today)).rejects.toThrow(/from today/);
    const other = await makeUser(db, "Someone Else");
    await expect(setListGoal(db, other, l.id, { target: null, dueOn: null }, today)).rejects.toThrow(/not found/i);
  });
});
