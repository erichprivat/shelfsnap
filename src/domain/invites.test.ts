import { beforeEach, describe, expect, it } from "vitest";
import { challengeMembers } from "@/db/schema";
import { addBook, makeUser, testDb, type TestDb } from "@/test/db";
import { randomCard, seededRng } from "./bingo-categories";
import { bingoBoard, challengesFor, createChallenge, ensureFeaturedChallenges, expectedByNow, INVITE_SEATS, inviteAdmits, inviteFor, joinByCode, placeBook } from "./challenges";
import { setStatus } from "./reading";

let db: TestDb;
let me: string;
let friend: string;
beforeEach(async () => {
  db = await testDb();
  me = await makeUser(db, "Ada Quill");
  friend = await makeUser(db, "Bo Ferren");
});

const year = { startsOn: "2027-01-01", endsOn: "2027-12-31" };
const today = "2027-12-03";
const now = new Date(`${today}T12:00:00Z`);

describe("challenge invites", () => {
  it("names the challenge and who sent it, and admits newcomers while seats last", async () => {
    const c = await createChallenge(db, me, { kind: "bingo", title: "Classic Bingo", card: randomCard("classic", 3, seededRng(1)), theme: "classic", ...year });
    expect(await inviteFor(db, c.joinCode.toUpperCase(), today)).toEqual({ challengeId: c.id, title: "Classic Bingo", kind: "bingo", inviter: "Ada", members: 1, seatsLeft: true });
    expect(await inviteAdmits(db, c.joinCode, today)).toBe(true);

    const others = await Promise.all(Array.from({ length: INVITE_SEATS - 1 }, (_, i) => makeUser(db, `Reader ${i}`)));
    await db.insert(challengeMembers).values(others.map((userId) => ({ challengeId: c.id, userId })));
    expect(await inviteFor(db, c.joinCode, today)).toMatchObject({ seatsLeft: false });
    expect(await inviteAdmits(db, c.joinCode, today)).toBe(false);
  });

  it("isn't an invitation once the challenge ends, for a featured challenge or an unknown code", async () => {
    const c = await createChallenge(db, me, { kind: "books", title: "Read 10", target: 10, ...year });
    expect(await inviteAdmits(db, c.joinCode, "2028-01-01")).toBe(false);
    await ensureFeaturedChallenges(db, today);
    const featured = await db.query.challenges.findFirst({ where: (t, { isNotNull }) => isNotNull(t.featuredSlug) });
    expect(await inviteFor(db, featured!.joinCode, today)).toBeNull();
    expect(await inviteFor(db, "nope", today)).toBeNull();
    expect(await inviteFor(db, null, today)).toBeNull();
  });
});

describe("a friend who joins late", () => {
  it("is paced from the day they joined, not the start of the year", async () => {
    const c = await createChallenge(db, me, { kind: "books", title: "Read 24", target: 24, ...year });
    expect(Math.round(expectedByNow(c, 24, today))).toBe(22);
    expect(Math.round(expectedByNow({ ...c, joinedOn: today }, 24, today))).toBe(0);
    await joinByCode(db, friend, c.joinCode);
    const [card] = await challengesFor(db, friend);
    expect(card!.joinedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("can place a book they read earlier in the challenge, and it counts", async () => {
    const card = [...randomCard("classic", 3, seededRng(1))];
    const c = await createChallenge(db, me, { kind: "bingo", title: "Classic Bingo", card, theme: "classic", ...year });
    await joinByCode(db, friend, c.joinCode);
    const book = await addBook(db, "Lantern Harbour", "Bo Ferren");
    await placeBook(db, friend, c.id, 0, book.workId, { readOn: "2027-06-10", now });
    const board = await bingoBoard(db, friend, c, today);
    expect(board.placed).toEqual([expect.objectContaining({ workId: book.workId, counts: true })]);
    expect((await challengesFor(db, friend))[0]!.progress.done).toBe(1);
  });

  it("adds a fresh read for a book last read before the challenge", async () => {
    const card = [...randomCard("classic", 3, seededRng(1))];
    const c = await createChallenge(db, me, { kind: "bingo", title: "Classic Bingo", card, theme: "classic", ...year });
    const book = await addBook(db, "Mothwing", "Ada Quill");
    await setStatus(db, me, book.workId, "read", { date: "2026-05-01", now });
    await placeBook(db, me, c.id, 1, book.workId, { readOn: "2027-11-20", now });
    expect((await bingoBoard(db, me, c, today)).placed[0]!.counts).toBe(true);
  });

  it("refuses a read date outside the challenge", async () => {
    const card = [...randomCard("classic", 3, seededRng(1))];
    const c = await createChallenge(db, me, { kind: "bingo", title: "Classic Bingo", card, theme: "classic", ...year });
    const book = await addBook(db, "Mothwing", "Ada Quill");
    await expect(placeBook(db, me, c.id, 0, book.workId, { readOn: "2026-12-30", now })).rejects.toThrow(/during the challenge/);
    await expect(placeBook(db, me, c.id, 0, book.workId, { readOn: "not a date", now })).rejects.toThrow(/day/);
  });
});
