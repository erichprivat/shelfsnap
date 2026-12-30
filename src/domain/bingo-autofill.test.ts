import { beforeEach, describe, expect, it } from "vitest";
import { book, makeUser, testDb, type TestDb } from "@/test/db";
import { assignSquares, category, certainSquares, FREE, NO_HISTORY, type BookFacts } from "./bingo-categories";
import { upsertBook } from "./catalogue";
import { bingoBoard, clearSquare, createChallenge, fillCard, fillCards, joinByCode, placeBook } from "./challenges";
import { finishSummary } from "./finish";
import { setStatus, startReread } from "./reading";

const facts = (f: Partial<BookFacts>): BookFacts => ({ title: "Lantern Harbour", pages: 300, year: 2010, subjects: [], language: "eng", ownedSince: null, finishedOn: "2027-03-01", ...NO_HISTORY, ...f });
const fits = (id: string, f: Partial<BookFacts>) => category(id)!.rule!(facts(f));

describe("which squares are certain", () => {
  it("reads number, family and place words in the book's own language", () => {
    expect(fits("number-title", { title: "To the Lighthouse" })).toBe(false);
    expect(fits("number-title", { title: "To søstre", language: "nob" })).toBe(true);
    expect(fits("number-title", { title: "The Three-Body Problem" })).toBe(true);
    expect(fits("family-title", { title: "Far from the Madding Crowd" })).toBe(false);
    expect(fits("family-title", { title: "Far og sønn", language: "nor" })).toBe(true);
    expect(fits("family-title", { title: "The Man in the High Castle" })).toBe(false);
    expect(fits("nature-title", { title: "I See You" })).toBe(false);
    expect(fits("nature-title", { title: "Der See", language: "ger" })).toBe(true);
    expect(fits("colour-title", { title: "Das grüne Haus", language: "ger" })).toBe(true);
    // Without a language, English is the best guess.
    expect(fits("animal-title", { title: "Wolves", language: null })).toBe(true);
  });

  it("knows rereads, audiobooks, slow reads and authors from the reader's own history", () => {
    expect(fits("reread", { readBefore: true })).toBe(true);
    expect(fits("abandoned-before", { gaveUpBefore: true })).toBe(true);
    expect(fits("audiobook", { binding: "audio" })).toBe(true);
    expect(fits("doorstop-month", { daysToRead: 27 })).toBe(false);
    expect(fits("doorstop-month", { daysToRead: 28 })).toBe(true);
    // With little history, "never read before" would be a guess.
    expect(fits("new-author", { readSoFar: 5 })).toBe(false);
    expect(fits("new-author", { readSoFar: 40 })).toBe(true);
    expect(fits("new-author", { readSoFar: 40, byAuthor: { read: 1, loved: 0 } })).toBe(false);
  });

  it("only suggests where the rule is a hint", () => {
    const card = ["prize-winner", "poetry", "gift"];
    expect(certainSquares(card, facts({ subjects: ["Poetry", "Pulitzer Prize"] }))).toEqual([1]);
  });
});

describe("choosing squares", () => {
  const none = new Map<number, number>();
  it("fits as many books as will go", () => {
    const got = assignSquares(3, new Set(), [{ workId: "a", squares: [0, 1] }, { workId: "b", squares: [0] }, { workId: "c", squares: [1, 2] }], none);
    expect(got.size).toBe(3);
    expect(got.get("b")).toBe(0);
  });
  it("completes a line when it can", () => {
    expect(assignSquares(3, new Set([0, 1]), [{ workId: "a", squares: [3, 2] }], none).get("a")).toBe(2);
  });
  it("otherwise takes the square the fewest other books could fill", () => {
    expect(assignSquares(3, new Set(), [{ workId: "a", squares: [0, 5] }], new Map([[0, 9], [5, 1]])).get("a")).toBe(5);
  });
  it("leaves out a book when every square it fits is needed", () => {
    expect([...assignSquares(3, new Set(), [{ workId: "a", squares: [0] }, { workId: "b", squares: [0] }], none)]).toEqual([["a", 0]]);
  });
});

describe("a card that fills itself", () => {
  let db: TestDb;
  let me: string;
  const today = "2027-03-10";
  const now = new Date(`${today}T12:00:00Z`);
  // 0 over 600 pages, 1 poetry, 2 a reread; the rest only the reader can judge.
  const card = ["600-pages", "poetry", "reread", "gift", FREE, "signed-copy", "inherited", "impulse-buy", "second-hand"];
  const year = { startsOn: "2027-01-01", endsOn: "2027-12-31" };
  const start = (over = {}) => createChallenge(db, me, { kind: "bingo", title: "Card", card, theme: "classic", ...year, ...over });
  const add = async (title: string, pages: number, subjects: string[] = []) => (await upsertBook(db, book(title, "Ada Quill", undefined, { subjects, edition: { pageCount: pages, binding: "hardcover" } }))).workId;
  const finish = (workId: string, date = "2027-03-03", who = me) => setStatus(db, who, workId, "read", { date, now });
  const placed = async (c: Awaited<ReturnType<typeof start>>, who = me) => (await bingoBoard(db, who, c, today)).placed.map((p) => [p.square, p.workId, p.auto]).sort();

  beforeEach(async () => {
    db = await testDb();
    me = await makeUser(db, "Ada");
  });

  it("puts a finished book on its square, once, and says so when it's finished", async () => {
    const c = await start();
    const long = await add("Doorstop", 720);
    await finish(long);
    await fillCards(db, me, today);
    await fillCards(db, me, today);
    expect(await placed(c)).toEqual([[0, long, true]]);
    const [note] = (await finishSummary(db, me, long, today)).challenges;
    expect(note).toMatchObject({ kind: "bingo", stampedOn: "More than 600 pages", square: 0, auto: true, progress: { done: 1 } });
  });

  it("never touches a square the reader chose, or a plan", async () => {
    const c = await start();
    const mine = await add("Chosen", 100);
    const plan = await add("Planned", 100);
    await placeBook(db, me, c.id, 0, mine);
    await placeBook(db, me, c.id, 1, plan);
    await finish(await add("Doorstop", 720, ["Poetry"]));
    await fillCards(db, me, today);
    expect(await placed(c)).toEqual([[0, mine, false], [1, plan, false]]);
  });

  it("doesn't put back a book the reader took off, unless they place it again", async () => {
    const c = await start();
    const long = await add("Doorstop", 720);
    await finish(long);
    await fillCards(db, me, today);
    await clearSquare(db, me, c.id, 0);
    await fillCards(db, me, today);
    expect(await placed(c)).toEqual([]);
    await placeBook(db, me, c.id, 3, long);
    expect(await placed(c)).toEqual([[3, long, false]]);
  });

  it("still places a book whose plan was dropped before it was read", async () => {
    const c = await start();
    const long = await add("Doorstop", 720);
    await placeBook(db, me, c.id, 3, long);
    await clearSquare(db, me, c.id, 3);
    await finish(long);
    await fillCards(db, me, today);
    expect(await placed(c)).toEqual([[0, long, true]]);
  });

  it("moves a book, and keeps it where the reader put it", async () => {
    const c = await start();
    const long = await add("Doorstop", 720);
    await finish(long);
    await fillCards(db, me, today);
    await placeBook(db, me, c.id, 5, long);
    await fillCards(db, me, today);
    expect(await placed(c)).toEqual([[5, long, false]]);
    // Their own choice only moves when they say so.
    await expect(placeBook(db, me, c.id, 6, long)).rejects.toThrow(/already on/);
    await placeBook(db, me, c.id, 6, long, { move: true });
    expect(await placed(c)).toEqual([[6, long, false]]);
  });

  it("takes the book off again when the finish is undone", async () => {
    const c = await start();
    const long = await add("Doorstop", 720);
    await finish(long, today);
    await fillCards(db, me, today);
    expect(await placed(c)).toHaveLength(1);
    await setStatus(db, me, long, "reading", { now });
    await fillCards(db, me, today);
    expect(await placed(c)).toEqual([]);
  });

  it("knows a reread from a first read", async () => {
    const c = await start();
    const first = await add("First Time", 200);
    const again = await add("Again", 200);
    await finish(first);
    await finish(again, "2026-05-01");
    await startReread(db, me, again, { date: "2027-02-01", now });
    await finish(again);
    await fillCards(db, me, today);
    expect(await placed(c)).toEqual([[2, again, true]]);
  });

  it("counts books finished before joining, on the joiner's own card only", async () => {
    const c = await start();
    const bo = await makeUser(db, "Bo");
    const poems = await add("Verses", 90, ["Poetry"]);
    await finish(poems, "2027-02-02", bo);
    await joinByCode(db, bo, c.joinCode!, today);
    expect(await placed(c, bo)).toEqual([[1, poems, true]]);
    expect(await placed(c)).toEqual([]);
  });

  it("leaves cards alone before they start and once they're long over", async () => {
    const long = await add("Doorstop", 720);
    await finish(long);
    const over = await start({ startsOn: "2027-01-01", endsOn: "2027-12-31" });
    await fillCard(db, me, over, "2028-02-01");
    await fillCard(db, me, over, "2026-12-01");
    expect(await placed(over)).toEqual([]);
  });
});
