import { beforeEach, describe, expect, it } from "vitest";
import { addBook, book, makeUser, testDb, type TestDb } from "@/test/db";
import { randomCard, seededRng } from "./bingo-categories";
import { upsertBook } from "./catalogue";
import { createChallenge, placeBook } from "./challenges";
import { finishSummary } from "./finish";
import { setStatus, startReread, updateReadThrough } from "./reading";

let db: TestDb;
let me: string;
beforeEach(async () => {
  db = await testDb();
  me = await makeUser(db, "Ada Quill");
});

const year = { startsOn: "2027-01-01", endsOn: "2027-12-31" };
const today = "2027-03-04";
const now = new Date(`${today}T12:00:00Z`);
const finish = (workId: string, date: string) => setStatus(db, me, workId, "read", { date, now });

const card = [...randomCard("size", 5, seededRng(9))];
if (!card.includes("600-pages")) card[0] = "600-pages";
const long = card.indexOf("600-pages");

describe("finish summary", () => {
  it("returns the latest finished read and counts the year's books", async () => {
    const a = await addBook(db, "Lantern Harbour", "Bo Ferren");
    const b = await addBook(db, "Mothwing", "Ada Quill");
    await finish(a.workId, "2027-01-10");
    await setStatus(db, me, b.workId, "reading", { date: "2027-02-01", now });
    await finish(b.workId, "2027-03-03");
    const s = await finishSummary(db, me, b.workId, today);
    expect(s).toMatchObject({ title: "Mothwing", author: "Ada Quill", yearCount: 2, read: { startedAt: "2027-02-01", finishedAt: "2027-03-03", rating: null } });
    // Rating it afterwards shows up on the same read.
    await updateReadThrough(db, me, s.read.id, { rating: 8 }, now);
    expect((await finishSummary(db, me, b.workId, today)).read.rating).toBe(8);
  });

  it("says which goals it counted toward and when one is done", async () => {
    const goal = await createChallenge(db, me, { kind: "books", title: "Two this year", target: 2, ...year });
    const a = await addBook(db, "Lantern Harbour", "Bo Ferren");
    const b = await addBook(db, "Mothwing", "Ada Quill");
    await finish(a.workId, "2027-01-10");
    expect((await finishSummary(db, me, a.workId, today)).challenges).toEqual([
      { kind: "counts", id: goal.id, title: "Two this year", progress: { done: 1, goal: 2, lines: 0 }, justCompleted: false },
    ]);
    await finish(b.workId, "2027-03-03");
    expect((await finishSummary(db, me, b.workId, today)).challenges[0]).toMatchObject({ progress: { done: 2 }, justCompleted: true });
  });

  it("stamps a pencilled-in bingo square, or offers the squares a book fits", async () => {
    const bingo = await createChallenge(db, me, { kind: "bingo", title: "Chunky", card, theme: "size", ...year });
    const planned = await upsertBook(db, book("Doorstop", "Ada Quill", undefined, { edition: { pageCount: 950, binding: "hardcover" } }));
    await placeBook(db, me, bingo.id, long, planned.workId);
    await finish(planned.workId, "2027-03-03");
    expect((await finishSummary(db, me, planned.workId, today)).challenges).toEqual([
      expect.objectContaining({ kind: "bingo", id: bingo.id, stampedOn: "More than 600 pages", squares: [], progress: expect.objectContaining({ done: 1 }) }),
    ]);

    const loose = await upsertBook(db, book("Brick", "Bo Ferren", undefined, { edition: { pageCount: 800, binding: "hardcover" } }));
    await finish(loose.workId, "2027-03-03");
    const [note] = (await finishSummary(db, me, loose.workId, today)).challenges;
    expect(note).toMatchObject({ kind: "bingo", stampedOn: null });
    // The long square is taken now, so it isn't offered again.
    expect(note!.kind === "bingo" && note!.squares.map((q) => q.square)).not.toContain(long);
  });

  it("leaves out challenges the finish date falls outside", async () => {
    await createChallenge(db, me, { kind: "books", title: "This year", target: 10, ...year });
    const a = await addBook(db, "Lantern Harbour", "Bo Ferren");
    await finish(a.workId, "2026-12-30");
    const s = await finishSummary(db, me, a.workId, today);
    expect(s.challenges).toEqual([]);
    expect(s.yearCount).toBe(1);
  });

  it("announces a badge earned by the finish, but not on a re-read", async () => {
    const whodunnit = await upsertBook(db, book("The Lamp Murders", "Bo Ferren", undefined, { subjects: ["Detective and mystery stories"] }));
    await finish(whodunnit.workId, "2027-02-02");
    expect((await finishSummary(db, me, whodunnit.workId, today)).badges).toEqual([{ id: "noir", tier: 1, art: "Noir", genre: "Crime & mystery", tierName: "Sketch" }]);
    await startReread(db, me, whodunnit.workId, { date: "2027-03-01", now });
    await finish(whodunnit.workId, "2027-03-03");
    expect((await finishSummary(db, me, whodunnit.workId, today)).badges).toEqual([]);
  });

  it("refuses a book with no finished read", async () => {
    const a = await addBook(db, "Lantern Harbour", "Bo Ferren");
    await expect(finishSummary(db, me, a.workId, today)).rejects.toThrow(/not found/i);
  });
});
