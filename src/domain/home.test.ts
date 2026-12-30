import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { challengeMembers, challenges, copies } from "@/db/schema";
import { addBook, book, makeUser, testDb, type TestDb } from "@/test/db";
import { randomCard, seededRng } from "./bingo-categories";
import { upsertBook } from "./catalogue";
import { createChallenge } from "./challenges";
import { addCopy, lendCopy } from "./copies";
import { homeFor, MAX_NEEDS } from "./home";
import { createLocation } from "./locations";
import { addToList, createList, setListGoal } from "./lists";
import { setStatus, updateReadThrough, readThroughsFor } from "./reading";

let db: TestDb;
let me: string;
beforeEach(async () => {
  db = await testDb();
  me = await makeUser(db, "Ada Quill");
});

const today = "2027-06-15";
const now = new Date(`${today}T12:00:00Z`);

describe("Home", () => {
  it("is calm for a brand-new reader", async () => {
    const home = await homeFor(db, me, today);
    expect(home).toMatchObject({ books: 0, reading: [], needs: [], challenges: [] });
  });

  it("lists what's being read and counts the piles", async () => {
    const shelf = await createLocation(db, me, { name: "Shelf" });
    const a = await addBook(db, "Mothwing", "Ada Quill");
    const b = await addBook(db, "Lantern Harbour", "Bo Ferren");
    const w = await addBook(db, "Wanted Only", "Someone");
    await addCopy(db, me, { editionId: a.editionId, locationId: shelf.id });
    await addCopy(db, me, { editionId: b.editionId, locationId: shelf.id });
    await setStatus(db, me, a.workId, "reading", { now });
    await setStatus(db, me, w.workId, "want_to_read", { now });
    const home = await homeFor(db, me, today);
    expect(home.reading.map((r) => r.title)).toEqual(["Mothwing"]);
    expect(home.counts).toEqual({ wantToRead: 1, wishlist: 1, lent: 0, unshelved: 0 });
    expect(home.needs).toEqual([]);
  });

  it("puts an overdue loan first, then a fresh finish to rate, then unshelved books, at most three", async () => {
    const lentBook = await addBook(db, "Mothwing", "Ada Quill");
    const copy = await addCopy(db, me, { editionId: lentBook.editionId });
    await lendCopy(db, me, copy.id, { to: "Bo", on: "2027-05-01", dueBack: "2027-06-01" }, now);
    const finished = await addBook(db, "Lantern Harbour", "Bo Ferren");
    await addCopy(db, me, { editionId: finished.editionId });
    await setStatus(db, me, finished.workId, "read", { date: "2027-06-10", now });
    const card = randomCard("size", 3, seededRng(4));
    await createChallenge(db, me, { kind: "books", title: "Read 50", target: 50, startsOn: "2027-01-01", endsOn: "2027-12-31" });
    await createChallenge(db, me, { kind: "bingo", title: "Small bingo", card, theme: "size", startsOn: "2027-01-01", endsOn: "2027-12-31" });

    const home = await homeFor(db, me, today);
    expect(home.needs.length).toBeLessThanOrEqual(MAX_NEEDS);
    expect(home.needs[0]).toMatchObject({ kind: "overdue", title: "Mothwing is overdue", cta: "Mark returned" });
    expect(home.needs[1]).toMatchObject({ kind: "rate", title: "How was Lantern Harbour?" });
    expect(home.needs.map((n) => n.kind)).not.toContain("behind");
    // The goal is far behind pace and listed first among challenges.
    expect(home.challenges[0]).toMatchObject({ title: "Read 50" });
    expect(home.challenges[0]!.behindBy).toBeGreaterThanOrEqual(20);
  });

  it("nudges about a loan coming due in the next few days", async () => {
    const lend = async (title: string, to: string, dueBack: string) => {
      const b = await addBook(db, title, "Ada Quill");
      const c = await addCopy(db, me, { editionId: b.editionId });
      await lendCopy(db, me, c.id, { to, on: "2027-06-01", dueBack }, now);
      return b;
    };
    await lend("Later", "Cy", "2027-06-30");
    expect((await homeFor(db, me, today)).needs.map((n) => n.kind)).not.toContain("due");
    const soon = await lend("Mothwing", "Bo", "2027-06-17");
    await lend("Lantern Harbour", "Di", "2027-06-18");
    expect((await homeFor(db, me, today)).needs[0]).toMatchObject({
      kind: "due",
      title: "Mothwing is due back on Thursday",
      body: "It's with Bo, and 1 more loan is due in the next few days.",
      href: `/book/${soon.workId}#copies`,
    });
    await lend("Today Book", "Ed", today);
    expect((await homeFor(db, me, today)).needs[0]).toMatchObject({ title: "Today Book is due back today" });
  });

  it("nudges about a reading list due within a week, until it's done", async () => {
    const l = await createList(db, me, { name: "Summer list" });
    const a = await addBook(db, "Mothwing", "Ada Quill");
    const b = await addBook(db, "Lantern Harbour", "Bo Ferren");
    for (const w of [a, b]) await addToList(db, me, l.id, w.workId);
    await setListGoal(db, me, l.id, { target: null, dueOn: "2027-06-30" }, today);
    expect((await homeFor(db, me, today)).needs.map((n) => n.kind)).not.toContain("list");
    await setListGoal(db, me, l.id, { target: null, dueOn: "2027-06-18" }, today);
    expect((await homeFor(db, me, today)).needs).toContainEqual(
      expect.objectContaining({ kind: "list", title: "Summer list is due on Friday", body: "2 books to go. Nearly there.", href: `/lists/${l.id}` }),
    );
    await setStatus(db, me, a.workId, "read", { date: today, now });
    await setStatus(db, me, b.workId, "read", { date: today, now });
    expect((await homeFor(db, me, today)).needs.map((n) => n.kind)).not.toContain("list");
  });

  it("stops asking for a rating once there is one", async () => {
    const { workId, editionId } = await addBook(db, "Lantern Harbour", "Bo Ferren");
    await addCopy(db, me, { editionId });
    await setStatus(db, me, workId, "read", { date: "2027-06-10", now });
    const [read] = await readThroughsFor(db, me, workId);
    await updateReadThrough(db, me, read!.id, { rating: 8 });
    expect((await homeFor(db, me, today)).needs.map((n) => n.kind)).not.toContain("rate");
  });

  it("points out a finished book that fits an empty bingo square", async () => {
    const card = [...randomCard("size", 5, seededRng(9))];
    if (!card.includes("600-pages")) card[0] = "600-pages";
    await createChallenge(db, me, { kind: "bingo", title: "Chunky", card, theme: "size", startsOn: "2027-01-01", endsOn: "2027-12-31" });
    const { workId } = await upsertBook(db, book("Doorstop", "Ada Quill", undefined, { edition: { pageCount: 720, binding: "hardcover" } }));
    await setStatus(db, me, workId, "read", { date: "2027-02-01", now });
    const needs = (await homeFor(db, me, today)).needs;
    expect(needs).toContainEqual(expect.objectContaining({ kind: "bingo", title: "Doorstop fits your bingo", cta: "Place it" }));
  });

  it("asks to shelve books that have no place", async () => {
    for (const t of ["One", "Two"]) await addCopy(db, me, { editionId: (await addBook(db, `${t} Moth`, "Ada Quill")).editionId });
    expect((await homeFor(db, me, today)).needs[0]).toMatchObject({ kind: "unshelved", title: "2 books need a place" });
    // Once shelved, the card goes.
    const shelf = await createLocation(db, me, { name: "Shelf" });
    await db.update(copies).set({ locationId: shelf.id }).where(eq(copies.userId, me));
    expect((await homeFor(db, me, today)).needs).toEqual([]);
  });
});

describe("challenges on Home", () => {
  it("lists running ones first, then ones yet to start, then ones that just ended", async () => {
    const db = await testDb();
    const me = await makeUser(db);
    for (const [title, startsOn, endsOn] of [
      ["Long over", "2025-01-01", "2025-06-30"],
      ["Just over", "2026-01-01", "2026-03-08"],
      ["Next", "2026-04-01", "2026-06-30"],
      ["Now", "2026-01-01", "2026-12-31"],
    ] as const)
      await db.insert(challenges).values({ title, startsOn, endsOn, kind: "books", target: 12, ownerId: me, joinCode: title }).returning().then(([c]) => db.insert(challengeMembers).values({ challengeId: c!.id, userId: me }));
    const home = await homeFor(db, me, "2026-03-10");
    expect(home.challenges.map((c) => c.title)).toEqual(["Now", "Next", "Just over"]);
    expect(home.challenges.slice(1).every((c) => c.behindBy === 0)).toBe(true);
  });
});
