import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { challengeMembers, challenges, copies, user } from "@/db/schema";
import { addBook, book, makeUser, testDb, type TestDb } from "@/test/db";
import { category, type BookFacts, NO_HISTORY } from "./bingo-categories";
import { upsertBook } from "./catalogue";
import {
  bookInChallenges,
  challengesFor,
  changeGoal,
  createChallenge,
  ensureFeaturedChallenges,
  featuredFor,
  handOverChallenges,
  INVITE_SEATS,
  joinByCode,
  joinFeatured,
  justEnded,
  membersWithProgress,
  yearGoal,
} from "./challenges";
import { addCopy } from "./copies";
import { blockReader } from "./friends";
import { finishSummary } from "./finish";
import { setStatus, startReread } from "./reading";

let db: TestDb;
let me: string;
let friend: string;
beforeEach(async () => {
  db = await testDb();
  me = await makeUser(db, "Tilda Brandt");
  friend = await makeUser(db, "Bo Ferren");
});

const year = { startsOn: "2027-01-01", endsOn: "2027-12-31" };
const now = new Date("2027-12-20T12:00:00Z");
const finish = (userId: string, workId: string, date: string) => setStatus(db, userId, workId, "read", { date, now });
const goal = (target: number, extra = {}) => ({ kind: "books" as const, title: `Read ${target} books in 2027`, target, ...year, ...extra });
const settled = <T>(r: PromiseSettledResult<T>[]) => r.filter((x) => x.status === "fulfilled").length;

describe("one reading goal a year", () => {
  it("refuses a second goal for the year, also when two are created at once", async () => {
    expect(settled(await Promise.allSettled([createChallenge(db, me, goal(24)), createChallenge(db, me, goal(30))]))).toBe(1);
    await expect(createChallenge(db, me, goal(12))).rejects.toThrow(/already have a goal for 2027/);
    await createChallenge(db, me, goal(12, { title: "Next", startsOn: "2028-01-01", endsOn: "2028-12-31" }));
    await createChallenge(db, me, { ...goal(12), kind: "shelf" });
    expect(await challengesFor(db, me)).toHaveLength(3);
  });

  it("still lets the reader into a friend's challenge", async () => {
    await createChallenge(db, me, goal(24));
    const theirs = await createChallenge(db, friend, goal(10, { title: "Office ten" }));
    await joinByCode(db, me, theirs.joinCode);
    expect((await yearGoal(db, me, 2027))!.target).toBe(24);
  });

  it("changes the number, and the name with it unless the reader chose one", async () => {
    const c = await createChallenge(db, me, goal(24));
    expect(await changeGoal(db, me, c.id, 1)).toMatchObject({ id: c.id, target: 1, title: "Read 1 book in 2027" });
    await expect(changeGoal(db, me, c.id, 0)).rejects.toThrow(/between 1/);
    await expect(changeGoal(db, friend, c.id, 5)).rejects.toThrow(/not found/);
    await joinByCode(db, friend, c.joinCode);
    await expect(changeGoal(db, friend, c.id, 5)).rejects.toThrow(/Only the person/);
    const named = await createChallenge(db, friend, goal(10, { title: "Slow year" }));
    expect((await changeGoal(db, friend, named.id, 8)).title).toBe("Slow year");
  });

  it("moves a reader off Readmoth's shared goal instead of changing it for everyone", async () => {
    await ensureFeaturedChallenges(db, "2027-03-01");
    const shared = (await featuredFor(db, me, "2027-03-01")).find((c) => c.kind === "books")!;
    await joinFeatured(db, me, shared.id);
    await joinFeatured(db, friend, shared.id);
    await expect(createChallenge(db, me, goal(30))).rejects.toThrow(/Read 24 books in 2027/);
    const mine = await changeGoal(db, me, shared.id, 30);
    expect(mine).toMatchObject({ ownerId: me, target: 30, featuredSlug: null, title: "Read 30 books in 2027" });
    expect((await challengesFor(db, me)).map((c) => c.id)).toEqual([mine.id]);
    expect((await challengesFor(db, friend))[0]).toMatchObject({ id: shared.id, target: 24 });
    await expect(joinFeatured(db, me, shared.id)).rejects.toThrow(/already have a goal/);
    expect((await featuredFor(db, me, "2027-03-01")).map((c) => c.kind)).not.toContain("books");
  });
});

describe("limits", () => {
  it("never lets in more than fit, however many join at once", async () => {
    const c = await createChallenge(db, me, goal(5));
    const others = await Promise.all(Array.from({ length: INVITE_SEATS + 2 }, (_, i) => makeUser(db, `Reader ${i}`)));
    expect(settled(await Promise.allSettled(others.map((o) => joinByCode(db, o, c.joinCode))))).toBe(INVITE_SEATS - 1);
    expect(await db.$count(challengeMembers)).toBe(INVITE_SEATS);
    // Someone already in it can still open the link.
    await expect(joinByCode(db, me, c.joinCode)).resolves.toMatchObject({ id: c.id });
  });

  it("refuses to join one that has ended, unknown kinds, endless spans and blank names", async () => {
    const c = await createChallenge(db, me, goal(5));
    await expect(joinByCode(db, friend, c.joinCode, "2028-01-01")).rejects.toThrow(/ended/);
    await expect(createChallenge(db, me, { ...goal(5), kind: "nope" as never })).rejects.toThrow(/kind/);
    await expect(createChallenge(db, me, goal(5, { endsOn: "2090-01-01" }))).rejects.toThrow(/two years/);
    await expect(createChallenge(db, me, goal(5, { title: "\u200b \u0000" }))).rejects.toThrow(/name/);
    await expect(createChallenge(db, me, goal(5, { title: "x".repeat(81) }))).rejects.toThrow(/under 80/);
  });
});

describe("readers who blocked each other", () => {
  it("don't see or count each other in a shared challenge, and everything else stays", async () => {
    const third = await makeUser(db, "Oona Vale");
    const c = await createChallenge(db, me, goal(5));
    await joinByCode(db, friend, c.joinCode);
    await joinByCode(db, third, c.joinCode);
    await finish(friend, (await addBook(db, "Mothwing", "Bo Ferren")).workId, "2027-05-05");
    await blockReader(db, me, friend);
    const seenBy = async (viewer: string) => (await membersWithProgress(db, c, viewer)).map((m) => m.name).sort();
    // Both ways round, whoever did the blocking.
    expect(await seenBy(me)).toEqual(["Oona", "Tilda"]);
    expect(await seenBy(friend)).toEqual(["Bo", "Oona"]);
    expect(await seenBy(third)).toEqual(["Bo", "Oona", "Tilda"]);
    expect((await challengesFor(db, me))[0]!.members).toBe(2);
    expect((await challengesFor(db, friend))[0]).toMatchObject({ members: 2, progress: { done: 1, goal: 5 } });
    expect((await challengesFor(db, third))[0]!.members).toBe(3);
    // Still in it, and still taking up a place.
    expect(await db.$count(challengeMembers, eq(challengeMembers.challengeId, c.id))).toBe(3);
  });
});

describe("handing challenges over", () => {
  it("gives each to whoever joined first, and leaves lone and featured ones alone", async () => {
    const third = await makeUser(db, "Oona Vale");
    const shared = await createChallenge(db, me, goal(5));
    const lone = await createChallenge(db, me, { ...goal(5), kind: "shelf" });
    await db.insert(challengeMembers).values([
      { challengeId: shared.id, userId: third, joinedAt: new Date("2027-02-02") },
      { challengeId: shared.id, userId: friend, joinedAt: new Date("2027-02-01") },
    ]);
    await ensureFeaturedChallenges(db, "2027-03-01");
    await handOverChallenges(db, me);
    const owner = async (id: string) => (await db.query.challenges.findFirst({ where: eq(challenges.id, id) }))!.ownerId;
    expect(await owner(shared.id)).toBe(friend);
    expect(await owner(lone.id)).toBe(me);
    expect(await db.$count(challenges, eq(challenges.ownerId, me))).toBe(1);
  });

  it("doesn't call a challenge Readmoth's own just because nobody owns it", async () => {
    const c = await createChallenge(db, me, goal(5));
    await db.update(challenges).set({ ownerId: null }).where(eq(challenges.id, c.id));
    expect(await featuredFor(db, friend, "2027-03-01")).toEqual([]);
    await expect(joinFeatured(db, friend, c.id)).rejects.toThrow(/not found/);
  });
});

describe("books already owned", () => {
  const shelf = async (setup: { created: string; added: string; acquired?: string }) => {
    await db.update(user).set({ createdAt: new Date(setup.created) }).where(eq(user.id, me));
    await createChallenge(db, me, { ...goal(5), kind: "shelf" });
    const b = await addBook(db, "Mothwing", "Bo Ferren");
    const c = await addCopy(db, me, { editionId: b.editionId });
    await db.update(copies).set({ createdAt: new Date(setup.added), acquiredAt: setup.acquired ?? null }).where(eq(copies.id, c.id));
    await finish(me, b.workId, "2027-08-01");
    const counted = (await challengesFor(db, me))[0]!.progress.done;
    // The book page and finish sheet say the same.
    expect(await bookInChallenges(db, me, b.workId, "2027-08-02")).toHaveLength(counted);
    return counted;
  };

  it("counts what a new reader adds in their first 30 days", async () => {
    expect(await shelf({ created: "2027-05-01", added: "2027-05-20" })).toBe(1);
  });
  it("doesn't count what they add after that", async () => {
    expect(await shelf({ created: "2027-05-01", added: "2027-07-01" })).toBe(0);
  });
  it("goes by the day they got the book when it's set", async () => {
    expect(await shelf({ created: "2026-01-01", added: "2027-07-01", acquired: "2019-05-05" })).toBe(1);
  });
  it("doesn't count a book bought during the challenge, even while settling in", async () => {
    expect(await shelf({ created: "2027-05-01", added: "2027-05-02", acquired: "2027-05-02" })).toBe(0);
  });
});

describe("the turn of the year", () => {
  it("offers next year's goals in December, not this year's", async () => {
    await ensureFeaturedChallenges(db, "2026-12-10");
    const offered = async (today: string) => (await featuredFor(db, me, today)).filter((c) => c.kind !== "theme").map((c) => c.featuredSlug);
    expect((await offered("2026-12-10")).sort()).toEqual(["bingo-2027", "books-2027", "shelf-2027"]);
    expect(await offered("2026-11-20")).toContain("books-2026");
    // Someone already in this year's still sees it.
    const running = (await db.query.challenges.findFirst({ where: eq(challenges.featuredSlug, "books-2026") }))!;
    await joinFeatured(db, me, running.id);
    expect(await offered("2026-12-10")).toContain("books-2026");
  });

  it("keeps last year's results in view for two weeks, and counts a finish logged late", async () => {
    expect(justEnded(year, "2027-12-31")).toBe(false);
    expect(justEnded(year, "2028-01-14")).toBe(true);
    expect(justEnded(year, "2028-01-15")).toBe(false);
    await createChallenge(db, me, goal(5));
    const b = await addBook(db, "Mothwing", "Bo Ferren");
    expect(await bookInChallenges(db, me, b.workId, "2028-01-03")).toEqual([]);
    await finish(me, b.workId, "2027-12-20");
    expect(await bookInChallenges(db, me, b.workId, "2028-01-03")).toHaveLength(1);
    expect(await bookInChallenges(db, me, b.workId, "2028-02-03")).toEqual([]);
  });
});

describe("reaching a goal", () => {
  it("is celebrated once: not for a book read again, nor for the next one past it", async () => {
    await ensureFeaturedChallenges(db, "2027-04-02");
    const april = (await featuredFor(db, me, "2027-04-02")).find((c) => c.kind === "theme")!;
    await joinFeatured(db, me, april.id);
    const crime = async (n: number) => (await upsertBook(db, book(`Case ${n}`, "Bo Ferren", undefined, { subjects: ["Detective and mystery stories"] }))).workId;
    const at = new Date("2027-04-20T12:00:00Z");
    const read = async (workId: string, date: string) => {
      await setStatus(db, me, workId, "read", { date, now: at });
      const [c] = (await finishSummary(db, me, workId, "2027-04-20")).challenges;
      return c!.kind === "counts" && c!.justCompleted;
    };
    const [a, b, c] = [await crime(1), await crime(2), await crime(3)];
    expect(await read(a!, "2027-04-03")).toBe(false);
    expect(await read(b!, "2027-04-05")).toBe(true);
    await startReread(db, me, b!, { date: "2027-04-06", now: at });
    expect(await read(b!, "2027-04-12")).toBe(false);
    expect(await read(c!, "2027-04-15")).toBe(false);
  });
});

describe("genre rules", () => {
  const fits = (id: string, ...subjects: string[]) =>
    category(id)!.rule!({ title: "x", pages: null, year: null, subjects, language: null, ownedSince: null, ...NO_HISTORY, finishedOn: "2027-01-01" } satisfies BookFacts);

  it("match whole words, singular or plural", () => {
    expect(fits("at-sea", "Interpersonal relationships")).toBe(false);
    expect(fits("at-sea", "Ships and shipping")).toBe(true);
    expect(fits("art-book", "Political parties", "Martial law")).toBe(false);
    expect(fits("art-book", "Art, modern")).toBe(true);
    expect(fits("war-time", "Warsaw (Poland)", "Awards")).toBe(false);
    expect(fits("thriller", "Thrillers (Fiction)")).toBe(true);
    expect(fits("crime", "FICTION / Mysteries")).toBe(true);
    expect(fits("crime", "Kriminalroman")).toBe(true);
    expect(fits("memoir", "Memoirs")).toBe(true);
    expect(fits("science", "Science fiction")).toBe(false);
    expect(fits("science", "Science, history")).toBe(true);
  });
});
