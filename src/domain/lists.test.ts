import { beforeEach, describe, expect, it } from "vitest";
import { addBook, makeUser, testDb, type TestDb } from "@/test/db";
import { addCopy } from "./copies";
import { setStatus, startReread } from "./reading";
import { addToList, createList, deleteList, listBooks, listProgress, listWithItems, moveInList, removeFromList, shareList, unshareList, updateList } from "./lists";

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
