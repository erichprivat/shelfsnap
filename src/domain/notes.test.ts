import { beforeEach, describe, expect, it } from "vitest";
import { addBook, makeUser, testDb, type TestDb } from "@/test/db";
import { addNote, deleteNote, notesFor, updateNote } from "./notes";

let db: TestDb;
let me: string;
beforeEach(async () => {
  db = await testDb();
  me = await makeUser(db);
});

describe("book notes", () => {
  it("adds, lists newest first, edits and deletes", async () => {
    const { workId } = await addBook(db, "Mothwing", "Ada Quill");
    const first = await addNote(db, me, workId, { body: "  The lighthouse chapter.\r\nRead it again. " });
    expect(first).toMatchObject({ body: "The lighthouse chapter.\nRead it again.", page: null });
    const second = await addNote(db, me, workId, { body: "“All moths go to the lamp.”", page: 212 });
    expect((await notesFor(db, me, workId)).map((n) => n.id)).toEqual([second.id, first.id]);

    expect(await updateNote(db, me, first.id, { body: "The lighthouse chapter.", page: 40 })).toMatchObject({ body: "The lighthouse chapter.", page: 40 });
    expect(await deleteNote(db, me, second.id)).toBe(workId);
    expect((await notesFor(db, me, workId)).map((n) => n.body)).toEqual(["The lighthouse chapter."]);
  });

  it("refuses empty or oversized notes and odd page numbers", async () => {
    const { workId } = await addBook(db, "Mothwing", "Ada Quill");
    await expect(addNote(db, me, workId, { body: "   " })).rejects.toThrow(/write something/i);
    await expect(addNote(db, me, workId, { body: "x".repeat(5001) })).rejects.toThrow(/under/);
    await expect(addNote(db, me, workId, { body: "ok", page: 0 })).rejects.toThrow(/page/);
    await expect(addNote(db, me, workId, { body: "ok", page: 1.5 })).rejects.toThrow(/page/);
    await expect(addNote(db, me, "no-such-book", { body: "ok" })).rejects.toThrow(/not found/i);
  });

  it("keeps notes private to their reader", async () => {
    const { workId } = await addBook(db, "Mothwing", "Ada Quill");
    const other = await makeUser(db, "Someone Else");
    const theirs = await addNote(db, other, workId, { body: "Mine" });
    expect(await notesFor(db, me, workId)).toEqual([]);
    await expect(updateNote(db, me, theirs.id, { body: "Hijack" })).rejects.toThrow(/not found/i);
    await expect(deleteNote(db, me, theirs.id)).rejects.toThrow(/not found/i);
  });
});
