import { NO_HISTORY } from "./bingo-categories";
import { beforeEach, describe, expect, it } from "vitest";
import { book, makeUser, testDb, type TestDb } from "@/test/db";
import { BADGES, badgesFor, genresOfBook, monthlyFor, MONTHLY, newlyEarned, setGenreTag } from "./badges";
import { upsertBook } from "./catalogue";
import { bingoBoard, challengesFor, countForTheme, createChallenge, ensureFeaturedChallenges, featuredFor, joinFeatured, themeBoard, visibleChallenge } from "./challenges";
import { addCopy } from "./copies";
import { setStatus } from "./reading";

let db: TestDb;
let me: string;
beforeEach(async () => {
  db = await testDb();
  me = await makeUser(db, "Ada Quill");
});

const now = new Date("2026-12-20T12:00:00Z");
const crime = (title: string) => upsertBook(db, book(title, "Bo Ferren", undefined, { subjects: ["Detective and mystery stories"], firstPublishYear: 1990 }));
const read = (workId: string, date: string) => setStatus(db, me, workId, "read", { date, now });

describe("badges", () => {
  it("has one badge per genre, and a badge for every month", () => {
    expect(new Set(BADGES.map((b) => b.id)).size).toBe(BADGES.length);
    for (const m of Object.values(MONTHLY)) expect(BADGES.map((b) => b.id)).toContain(m.badge);
  });

  it("earns a badge with the first book of a genre and climbs a tier at five", async () => {
    expect((await badgesFor(db, me)).find((b) => b.id === "noir")).toMatchObject({ count: 0, tier: 0, nextAt: 1 });
    const days = ["2026-01-05", "2026-02-05", "2026-03-05", "2026-04-05", "2026-05-05"];
    for (const [i, d] of days.entries()) await read((await crime(`Case ${i + 1}`)).workId, d);
    const noir = (await badgesFor(db, me)).find((b) => b.id === "noir")!;
    expect(noir).toMatchObject({ count: 5, tier: 2, tierDates: ["2026-01-05", "2026-05-05"], nextAt: 15 });
    // A book with no genre details earns nothing.
    const plain = await upsertBook(db, book("Untagged", "X"));
    await read(plain.workId, "2026-06-01");
    expect((await badgesFor(db, me)).filter((b) => b.tier > 0).map((b) => b.id)).toEqual(["noir"]);
  });

  it("says which badge a finish just earned", async () => {
    const first = await crime("Case 1");
    await read(first.workId, "2026-01-05");
    const facts = { title: "Case 1", pages: null, year: 1990, subjects: ["Detective and mystery stories"], language: null, ownedSince: null, ...NO_HISTORY, finishedOn: "2026-01-05" };
    expect(newlyEarned(await badgesFor(db, me), { facts, tags: {} })).toEqual([{ id: "noir", tier: 1 }]);
    await read((await crime("Case 2")).workId, "2026-01-06");
    expect(newlyEarned(await badgesFor(db, me), { facts, tags: {} })).toEqual([]);
  });

  it("counts a classic by when it was written", async () => {
    const old = await upsertBook(db, book("Persuasion", "Jane Austen", undefined, { firstPublishYear: 1817 }));
    await read(old.workId, "2026-02-01");
    expect((await badgesFor(db, me)).find((b) => b.id === "neoclassical")).toMatchObject({ tier: 1 });
  });
});

describe("monthly challenge", () => {
  it("names each month and spans it exactly", () => {
    expect(monthlyFor("2026-12")).toMatchObject({ featuredSlug: "month-2026-12", title: "December: Fireside classics", theme: "neoclassical", startsOn: "2026-12-01", endsOn: "2026-12-31", target: 2 });
    expect(monthlyFor("2027-02")).toMatchObject({ startsOn: "2027-02-01", endsOn: "2027-02-28", theme: "rococo" });
  });

  it("is created with the yearly ones, and next month's from the 20th", async () => {
    await ensureFeaturedChallenges(db, "2026-12-03");
    const slugs = async () => (await featuredFor(db, me, "2026-12-03")).filter((c) => c.kind === "theme").map((c) => c.title);
    expect(await slugs()).toEqual(["December: Fireside classics"]);
    await ensureFeaturedChallenges(db, "2026-12-20");
    expect(await slugs()).toEqual(["December: Fireside classics", "January: Deep winter"]);
    await expect(createChallenge(db, me, { kind: "theme", title: "Mine", startsOn: "2026-12-01", endsOn: "2026-12-31", target: 2 })).rejects.toThrow(/Readmoth's own/);
  });

  it("counts books of the genre finished in the month, plus ones the reader says fit", async () => {
    await ensureFeaturedChallenges(db, "2026-04-02");
    const april = (await featuredFor(db, me, "2026-04-02")).find((c) => c.kind === "theme")!;
    expect(april.title).toBe("April: Whodunnit");
    await joinFeatured(db, me, april.id);
    const { challenge } = await visibleChallenge(db, me, april.id);

    const inMonth = await crime("Case in April");
    await read(inMonth.workId, "2026-04-10");
    await read((await crime("Case in March")).workId, "2026-03-30");
    const other = await upsertBook(db, book("A quiet novel", "X"));
    await read(other.workId, "2026-04-12");
    const unread = await crime("On the pile");
    await addCopy(db, me, { editionId: unread.editionId });

    let board = await themeBoard(db, me, challenge);
    expect(board.counted.map((b) => b.title)).toEqual(["Case in April"]);
    expect(board.others.map((b) => b.title)).toEqual(["A quiet novel"]);
    expect(board.suggestions.map((b) => b.title)).toEqual(["On the pile"]);
    expect((await challengesFor(db, me)).find((c) => c.id === april.id)!.progress).toEqual({ done: 1, goal: 2, lines: 0 });

    await countForTheme(db, me, april.id, other.workId, true);
    board = await themeBoard(db, me, challenge);
    expect(board.counted).toEqual(expect.arrayContaining([expect.objectContaining({ title: "A quiet novel", byReader: true })]));
    expect((await challengesFor(db, me)).find((c) => c.id === april.id)!.progress.done).toBe(2);

    await countForTheme(db, me, april.id, other.workId, false);
    expect((await challengesFor(db, me)).find((c) => c.id === april.id)!.progress.done).toBe(1);
    await expect(countForTheme(db, me, april.id, unread.workId, true)).rejects.toThrow(/finished this month/);
    await expect(bingoBoard(db, me, challenge)).rejects.toThrow(/bingo/);
  });
});

describe("the reader's say on a book's genres", () => {
  it("adds a genre the details miss, and removes one they got wrong", async () => {
    const thin = await upsertBook(db, book("Untagged Thriller", "X"));
    await read(thin.workId, "2026-03-01");
    expect((await badgesFor(db, me)).find((b) => b.id === "constructivist")!.tier).toBe(0);
    await setGenreTag(db, me, thin.workId, "constructivist", true);
    expect((await badgesFor(db, me)).find((b) => b.id === "constructivist")).toMatchObject({ count: 1, tier: 1 });

    const misdated = await upsertBook(db, book("Why the Whales Came", "Michael Morpurgo", undefined, { firstPublishYear: 1760 }));
    await read(misdated.workId, "2026-03-02");
    expect((await badgesFor(db, me)).find((b) => b.id === "neoclassical")!.count).toBe(1);
    await setGenreTag(db, me, misdated.workId, "neoclassical", false);
    expect((await badgesFor(db, me)).find((b) => b.id === "neoclassical")!.count).toBe(0);

    const genres = await genresOfBook(db, me, misdated.workId);
    expect(genres.find((g) => g.id === "neoclassical")).toMatchObject({ auto: true, tag: false, counts: false });
    await setGenreTag(db, me, misdated.workId, "neoclassical", null);
    expect((await genresOfBook(db, me, misdated.workId)).find((g) => g.id === "neoclassical")).toMatchObject({ tag: null, counts: true });
  });

  it("changes only that reader's badges", async () => {
    const other = await makeUser(db, "Bo Ferren");
    const thin = await upsertBook(db, book("Untagged Thriller", "X"));
    await read(thin.workId, "2026-03-01");
    await setStatus(db, other, thin.workId, "read", { date: "2026-03-01", now });
    await setGenreTag(db, me, thin.workId, "constructivist", true);
    expect((await badgesFor(db, other)).find((b) => b.id === "constructivist")!.count).toBe(0);
    await expect(setGenreTag(db, me, thin.workId, "dragons", true)).rejects.toThrow(/badge genre/);
  });
});

describe("your genres and the monthly challenge", () => {
  it("counts a book you marked as the month's genre, drops one you said doesn't fit, and moves the badge with it", async () => {
    await ensureFeaturedChallenges(db, "2026-04-02");
    const april = (await featuredFor(db, me, "2026-04-02")).find((c) => c.kind === "theme")!;
    await joinFeatured(db, me, april.id);
    const progress = async () => (await challengesFor(db, me)).find((c) => c.id === april.id)!.progress.done;

    const thin = await upsertBook(db, book("A quiet novel", "X"));
    await read(thin.workId, "2026-04-10");
    expect(await progress()).toBe(0);
    await setGenreTag(db, me, thin.workId, "noir", true);
    expect(await progress()).toBe(1);

    const tagged = await crime("Case in April");
    await read(tagged.workId, "2026-04-11");
    expect(await progress()).toBe(2);
    // "Doesn't fit" from the challenge page: the details said crime, the reader says no.
    await countForTheme(db, me, april.id, tagged.workId, false);
    expect(await progress()).toBe(1);
    expect((await badgesFor(db, me)).find((b) => b.id === "noir")!.count).toBe(1);
    // And "It fits" there is the same as marking it on the book page.
    await countForTheme(db, me, april.id, tagged.workId, true);
    expect((await genresOfBook(db, me, tagged.workId)).find((g) => g.id === "noir")).toMatchObject({ tag: null, counts: true });
    expect(await progress()).toBe(2);
  });
});
