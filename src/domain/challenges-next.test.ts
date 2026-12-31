import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { bookChecks, challengeBooks, challengeCounts, librarianRuns, sameBooks } from "@/db/schema";
import { LibrarianError, type Librarian } from "@/sources/librarian";
import { book, makeUser, testDb, type TestDb } from "@/test/db";
import { deleteAccount } from "./account";
import { category, CATEGORIES, dealCard, FREE, isValidCard, judge, judgeRule, NO_HISTORY, ownSquare, readerDecides, tidyRule, type BookFacts } from "./bingo-categories";
import type { BookCheck } from "./book-check";
import { upsertBook } from "./catalogue";
import { bingoBoard, bookInChallenges, changeGoal, clearPlans, countForTheme, createChallenge, joinByCode, listBoard, membersWithProgress, planFromList, themeBoard, type NewChallenge } from "./challenges";
import { finishSummary } from "./finish";
import { customTitle } from "./challenges-titles";
import { ASKS_A_DAY, checkBooks, draftCard, understandCard, understandTheme, worksToCheck } from "./librarian";
import { addToList, createList, removeFromList } from "./lists";
import { setStatus } from "./reading";

const seen = (over: Partial<BookCheck> = {}): BookCheck => ({ known: true, form: "novel", authorCountries: ["JP"], settings: ["JP"], originalLanguage: "ja", traits: [], topics: ["sea"], ...over });
const facts = (over: Partial<BookFacts> = {}): BookFacts => ({ title: "Lantern Harbour", pages: 300, year: 2010, subjects: [], language: "eng", ownedSince: null, finishedOn: "2027-03-01", ...NO_HISTORY, ...over });

let db: TestDb;
let me: string;
let friend: string;
const today = "2027-03-10";
const now = new Date(`${today}T12:00:00Z`);
const year = { startsOn: "2027-01-01", endsOn: "2027-12-31" };
const add = async (title: string, author = "Aki Mori") => (await upsertBook(db, book(title, author, undefined, { edition: { pageCount: 300, binding: "hardcover", language: "eng" } }))).workId;
const finish = (workId: string, date = "2027-03-03", who = me) => setStatus(db, who, workId, "read", { date, now });
const check = (workId: string, f: BookCheck) => db.insert(bookChecks).values({ workId, facts: f, version: 1, checkedAt: now });

beforeEach(async () => {
  db = await testDb();
  me = await makeUser(db);
  friend = await makeUser(db);
});

describe("a bingo card while books are being looked up", () => {
  const start = (dates = year) => createChallenge(db, me, { kind: "bingo", title: "B", ...dates, card: dealCard([], CATEGORIES.map((c) => c.id), 3) });
  it("knows how many books may still turn out to fit", async () => {
    const [a, b] = [await add("Alpha"), await add("Bravo")];
    await setStatus(db, me, a, "want_to_read", { now });
    await finish(b);
    const c = await start();
    expect((await bingoBoard(db, me, c, today)).waiting).toBe(2);
    await check(a, seen());
    expect((await bingoBoard(db, me, c, today)).waiting).toBe(1);
    await check(b, seen());
    expect((await bingoBoard(db, me, c, today)).waiting).toBe(0);
  });
  it("waits for nothing before the challenge starts, as nobody looks the books up yet", async () => {
    await setStatus(db, me, await add("Alpha"), "want_to_read", { now });
    const c = await start({ startsOn: "2028-01-01", endsOn: "2028-12-31" });
    expect((await bingoBoard(db, me, c, today)).waiting).toBe(0);
  });
});

describe("rules", () => {
  it("counts a book only when every part holds, and is unsure without the facts", () => {
    const rule = tidyRule({ forms: ["novel"], authorFrom: ["JP"] })!;
    expect(judgeRule(rule, facts({ check: seen() }))).toBe("yes");
    expect(judgeRule(rule, facts({ check: seen({ authorCountries: ["NO"] }) }))).toBe("no");
    expect(judgeRule(rule, facts())).toBe("no");
    expect(judgeRule(rule, facts(), "maybe")).toBe("maybe");
    expect(judgeRule(rule, facts({ check: seen({ form: "poetry" }) }), "maybe")).toBe("no");
  });
  it("knows a plural from another word", () => {
    const about = (topic: string, subject: string) => judgeRule(tidyRule({ topics: [topic] })!, facts({ subjects: [subject] }));
    expect(about("angel", "Los Angeles (Calif.), fiction")).toBe("no");
    expect(about("angel", "Angels, fiction")).toBe("maybe");
    expect(about("witch", "Witches")).toBe("maybe");
    expect(about("fairy", "Fairies")).toBe("maybe");
  });
  it("is dropped when it says nothing, or leans on something only the reader knows", () => {
    expect(tidyRule({})).toBeNull();
    expect(tidyRule({ forms: ["novel"], squares: ["gift"] })).toBeNull();
    expect(tidyRule("whatever")).toBeNull();
  });
});

describe("names", () => {
  it("lower a plain first word, and keep a proper one", () => {
    expect(customTitle(5, "Books that made me cry")).toBe("Read 5 books that made me cry");
    expect(customTitle(5, "Japanese novels")).toBe("Read 5 Japanese novels");
  });
});

describe("own squares", () => {
  it("are kept in the reader's words, and judged by their rule", () => {
    const id = ownSquare("Set at sea", { topics: ["sea"] });
    expect(category(id)?.label).toBe("Set at sea");
    expect(readerDecides(id)).toBe(false);
    expect(judge(id, facts({ check: seen() }))).toBe("yes");
    expect(readerDecides(ownSquare("Smells of coffee"))).toBe(true);
  });
  it("stay on the card when the rest is dealt again", () => {
    const mine = ownSquare("Smells of coffee");
    const card = dealCard([mine], CATEGORIES.map((c) => c.id), 3);
    expect(card).toContain(mine);
    expect(card[4]).toBe(FREE);
    expect(isValidCard(card)).toBe(true);
  });
  it("can't be on a card twice", () => {
    const card = dealCard([], CATEGORIES.map((c) => c.id), 3);
    expect(isValidCard([ownSquare("Coffee"), ownSquare("coffee"), ...card.slice(2)])).toBe(false);
  });
});

describe("reading list challenges", () => {
  let list: string;
  let a: string, b: string, c: string;
  beforeEach(async () => {
    [a, b, c] = [await add("Alpha"), await add("Bravo"), await add("Charlie")];
    list = (await createList(db, me, { name: "Summer" })).id;
    for (const w of [a, b, c]) await addToList(db, me, list, w);
  });
  const start = (over: Partial<NewChallenge> = {}) => createChallenge(db, me, { kind: "list", title: "Summer", ...year, target: 3, books: [c, a, b], from: { list }, ...over });

  it("keeps the list's order and doesn't change when the list does", async () => {
    const ch = await start();
    await removeFromList(db, me, list, b);
    expect((await listBoard(db, me, ch)).map((x) => x.title)).toEqual(["Alpha", "Bravo", "Charlie"]);
  });
  it("counts only its own books, finished during it, for everyone in it", async () => {
    const ch = await start();
    await joinByCode(db, friend, ch.joinCode, today);
    await finish(a);
    await finish(b, "2026-12-20");
    await finish(await add("Elsewhere"));
    await finish(c, "2027-02-01", friend);
    const progress = new Map((await membersWithProgress(db, ch, me)).map((m) => [m.userId, m.progress.done]));
    expect([progress.get(me), progress.get(friend)]).toEqual([1, 1]);
    const board = await listBoard(db, me, ch);
    expect(board.map((x) => [x.read, x.readBefore, x.readers.length])).toEqual([[true, false, 0], [false, true, 0], [false, false, 1]]);
  });
  it("counts a book the reader says is the same one", async () => {
    const ch = await start();
    const translation = await add("Alfa");
    const [workA, workB] = [a, translation].sort() as [string, string];
    await db.insert(sameBooks).values({ userId: me, workA, workB });
    await finish(translation);
    expect((await listBoard(db, me, ch))[0]!.read).toBe(true);
    expect((await bookInChallenges(db, me, translation, today)).map((n) => n.kind)).toEqual(["counts"]);
  });
  it("only takes books from a list the reader can see, and a number that can be reached", async () => {
    await expect(start({ target: 4 })).rejects.toThrow(/only 3 books/);
    await expect(start({ books: [] })).rejects.toThrow(/at least one/);
    await expect(start({ books: ["nope"] })).rejects.toThrow(/at least one/);
    await expect(createChallenge(db, friend, { kind: "list", title: "Mine now", ...year, target: 1, books: [a], from: { list } })).rejects.toThrow(/not found/);
    const ch = await start({ target: 2 });
    await expect(changeGoal(db, me, ch.id, 9)).rejects.toThrow(/only 3 books/);
    expect((await changeGoal(db, me, ch.id, 3)).target).toBe(3);
  });
  it("can be copied by someone who's in it", async () => {
    const ch = await start({ target: 2 });
    const copy = { kind: "list" as const, title: "Again", ...year, target: 1, books: [b], from: { challenge: ch.id } };
    await expect(createChallenge(db, friend, copy)).rejects.toThrow(/not found/);
    await joinByCode(db, friend, ch.joinCode, today);
    expect((await listBoard(db, friend, await createChallenge(db, friend, copy))).map((x) => x.title)).toEqual(["Bravo"]);
  });
  it("tells the reader when a book they finish was on it", async () => {
    await start();
    expect((await bookInChallenges(db, me, a, today)).map((n) => n.kind)).toEqual(["wanted"]);
    await finish(a);
    expect((await finishSummary(db, me, a, today)).challenges).toMatchObject([{ kind: "counts", progress: { done: 1, goal: 3 } }]);
  });
  it("carries on for friends when its owner leaves Readmoth, and goes when nobody's in it", async () => {
    const shared = await start();
    await start({ title: "Alone" });
    await joinByCode(db, friend, shared.joinCode, today);
    await deleteAccount(db, me);
    expect(await listBoard(db, friend, shared)).toHaveLength(3);
    expect(await db.$count(challengeBooks)).toBe(3);
  });
});

describe("challenges with a theme of one's own", () => {
  const start = (over: Partial<NewChallenge> = {}) =>
    createChallenge(db, me, { kind: "custom", title: "Read 2 Japanese novels", ...year, target: 2, theme: "Japanese novels", rule: { forms: ["novel"], authorFrom: ["JP"] }, ...over });
  const done = async (c: Awaited<ReturnType<typeof start>>) => (await membersWithProgress(db, c, me))[0]!.progress.done;

  it("counts what the theme means, and the reader can overrule it either way", async () => {
    const [yes, no] = [await add("Alpha"), await add("Bravo")];
    await check(yes, seen());
    await check(no, seen({ authorCountries: ["NO"] }));
    const c = await start();
    await finish(yes);
    await finish(no);
    expect(await done(c)).toBe(1);
    await countForTheme(db, me, c.id, no, true);
    expect(await done(c)).toBe(2);
    await countForTheme(db, me, c.id, yes, false);
    expect((await themeBoard(db, me, c)).others.map((b) => b.title)).toEqual(["Alpha"]);
    // Back to what Readmoth thinks: no exception left behind.
    await countForTheme(db, me, c.id, yes, true);
    expect(await db.$count(challengeCounts)).toBe(1);
  });
  it("asks about each finished book when only the reader can tell, once", async () => {
    const w = await add("Alpha");
    const c = await start({ theme: "books with a cat", rule: null });
    await finish(w);
    expect((await finishSummary(db, me, w, today)).challenges).toMatchObject([{ kind: "ask", theme: "books with a cat", progress: { done: 0 } }]);
    await countForTheme(db, me, c.id, w, false);
    expect(await bookInChallenges(db, me, w, today)).toEqual([]);
    await countForTheme(db, me, c.id, w, true);
    expect(await done(c)).toBe(1);
  });
  it("says how many unread books are still to be looked up", async () => {
    const seenBook = await add("Alpha");
    for (const w of [seenBook, await add("Bravo")]) await setStatus(db, me, w, "want_to_read", { now });
    const c = await start();
    expect(await themeBoard(db, me, c)).toMatchObject({ suggestions: [], waiting: 2 });
    await check(seenBook, seen());
    expect(await themeBoard(db, me, c)).toMatchObject({ suggestions: [{ title: "Alpha" }], waiting: 1 });
  });
  it("asks about a finished book nobody has looked up", async () => {
    const w = await add("Alpha");
    await start();
    await finish(w);
    expect((await bookInChallenges(db, me, w, today)).map((n) => n.kind)).toEqual(["ask"]);
    await check(w, seen({ authorCountries: ["NO"] }));
    expect(await bookInChallenges(db, me, w, today)).toEqual([]);
  });
  it("needs a description, and won't count an unread book", async () => {
    await expect(start({ theme: "  " })).rejects.toThrow(/Say which books/);
    const c = await start();
    await expect(countForTheme(db, me, c.id, await add("Alpha"), true)).rejects.toThrow(/finished during/);
  });
  it("keeps its description in the title when the number changes", async () => {
    expect((await changeGoal(db, me, (await start()).id, 5)).title).toBe("Read 5 Japanese novels");
    expect((await changeGoal(db, me, (await start({ title: "Tokyo spring" })).id, 5)).title).toBe("Tokyo spring");
  });
});

describe("planning a card from a list", () => {
  const card = ["translated", "600-pages", "poetry", "gift", FREE, "signed-copy", "inherited", "impulse-buy", "second-hand"];
  it("plans unread books where they fit, and takes them off again", async () => {
    const [a, b, read] = [await add("Alpha"), await add("Bravo"), await add("Charlie")];
    await check(a, seen());
    await finish(read, "2026-05-01");
    const list = (await createList(db, me, { name: "Next" })).id;
    for (const w of [a, b, read]) await addToList(db, me, list, w);
    const c = await createChallenge(db, me, { kind: "bingo", title: "Card", card, theme: "classic", ...year });
    const res = await planFromList(db, me, c.id, list, today);
    expect(res.placed).toEqual([{ square: 0, title: "Alpha" }]);
    expect(res.left).toBe(1);
    expect((await bingoBoard(db, me, c, today)).placed).toMatchObject([{ workId: a, counts: false }]);
    await clearPlans(db, me, c.id, [0]);
    expect((await bingoBoard(db, me, c, today)).placed).toEqual([]);
  });
});

describe("asking Claude", () => {
  const usage = { model: "claude-opus-5-6", inputTokens: 1000, outputTokens: 1000 };
  const fake = (over: Partial<Librarian> = {}): Librarian => ({
    name: "fake",
    checkBooks: async (books) => ({ data: books.map(() => seen()), usage }),
    understand: async (texts) => ({ data: texts.map(() => ({ square: null, rule: { topics: ["sea"] } })), usage }),
    draftCard: async (_, n) => ({ data: { name: "Sea", squares: Array.from({ length: n }, (_, i) => ({ label: `Square ${i}`, square: null, rule: null })) }, usage }),
    ...over,
  });
  const card = ["translated", ownSquare("Set at sea"), "poetry", "gift", FREE, "signed-copy", "inherited", "impulse-buy", "second-hand"];

  it("only looks at books that matter to a running challenge, once, then fills the cards", async () => {
    const w = await add("Alpha");
    await finish(w);
    expect(await worksToCheck(db, 10, today)).toEqual([]);
    const c = await createChallenge(db, me, { kind: "bingo", title: "Card", card, theme: "classic", ...year });
    await add("Nobody's");
    expect(await checkBooks(db, fake(), { now })).toBe(1);
    expect((await bingoBoard(db, me, c, today)).placed).toMatchObject([{ workId: w, square: 0, auto: true }]);
    expect(await checkBooks(db, fake(), { now })).toBe(0);
    expect((await db.select().from(librarianRuns)).map((r) => [r.userId, r.purpose, r.costMicros])).toEqual([[null, "check", 24_000]]);
  });
  it("stops at its share of the day's budget, and when an answer is no use", async () => {
    await finish(await add("Alpha"));
    await createChallenge(db, me, { kind: "bingo", title: "Card", card, theme: "classic", ...year });
    expect(await checkBooks(db, fake(), { now, budget: 0 })).toBe(0);
    let calls = 0;
    const broken = fake({ checkBooks: async () => { calls++; throw new LibrarianError("no", usage); } });
    expect(await checkBooks(db, broken, { now })).toBe(0);
    expect(calls).toBe(1);
    // Paid for all the same.
    expect(await db.$count(librarianRuns)).toBe(1);
  });
  it("works out typed squares, and leaves them to the reader when it can't", async () => {
    const next = await understandCard(db, fake(), me, card);
    expect(readerDecides(next[1]!)).toBe(false);
    expect(category(next[1]!)?.label).toBe("Set at sea");
    expect(isValidCard(next)).toBe(true);
    const down = fake({ understand: async () => { throw new LibrarianError("down"); } });
    expect(await understandCard(db, down, me, card)).toEqual(card);
    // One Claude already left to the reader isn't asked about again.
    const settled = card.map((id, i) => (i === 1 ? ownSquare("Set at sea", null) : id));
    expect(await understandCard(db, fake(), me, settled)).toEqual(settled);
  });
  it("drafts valid cards, and limits how often one reader can ask", async () => {
    const d = await draftCard(db, fake(), me, "The sea", 24);
    expect(isValidCard(dealCard([], d.squares, 5))).toBe(true);
    await expect(draftCard(db, fake(), me, "x", 24)).rejects.toThrow(/few words/);
    for (let i = 1; i < ASKS_A_DAY; i++) await understandTheme(db, fake(), me, "the sea");
    await expect(understandTheme(db, fake(), me, "the sea")).rejects.toThrow(/today/);
    await expect(understandTheme(db, fake(), friend, "the sea")).resolves.toEqual(tidyRule({ topics: ["sea"] }));
    // An admin goes on, and what they use isn't taken from the others.
    const admin = { unlimited: true, except: [me] };
    await expect(understandTheme(db, fake(), me, "the sea", undefined, 0, admin)).resolves.toBeTruthy();
    await expect(understandTheme(db, fake(), friend, "the sea", undefined, 48_000)).rejects.toThrow(/done for today/);
    await expect(understandTheme(db, fake(), friend, "the sea", undefined, 48_000, { unlimited: false, except: [me] })).resolves.toBeTruthy();
    await deleteAccount(db, me);
    expect(await db.$count(librarianRuns, eq(librarianRuns.userId, me))).toBe(0);
  });
});
