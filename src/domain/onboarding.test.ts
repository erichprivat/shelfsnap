import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { user } from "@/db/schema";
import { addBook, makeUser, testDb, type TestDb } from "@/test/db";
import { ensureFeaturedChallenges, joinFeatured } from "./challenges";
import { addCopy } from "./copies";
import { createLocation } from "./locations";
import { finishGuide, guideFor, guideIsOpen, showsGuide } from "./onboarding";
import { updateProfile } from "./profile";
import { setStatus } from "./reading";

let db: TestDb;
let me: string;
beforeEach(async () => {
  db = await testDb();
  me = await makeUser(db, "Ada Quill");
});

const today = "2026-12-03";
const now = new Date(`${today}T12:00:00Z`);
const done = async () => Object.fromEntries((await guideFor(db, me, today)).steps.map((s) => [s.id, s.done]));

describe("getting-started guide", () => {
  it("ticks each step off from what the reader actually did", async () => {
    await ensureFeaturedChallenges(db, today);
    expect(await done()).toEqual({ profile: false, books: false, shelf: false, reading: false, goal: false });

    const a = await addBook(db, "Mothwing", "Ada Quill");
    const b = await addBook(db, "Lantern Harbour", "Bo Ferren");
    await addCopy(db, me, { editionId: a.editionId });
    await addCopy(db, me, { editionId: b.editionId });
    let guide = await guideFor(db, me, today);
    expect(guide.steps[1]).toEqual({ id: "books", done: true });
    expect(guide.toStart.map((t) => t.title)).toEqual(["Lantern Harbour", "Mothwing"]);
    // This month's challenge is offered first.
    expect(guide.goals[0]).toMatchObject({ title: "December: Fireside classics", kind: "theme" });

    await createLocation(db, me, { name: "Living room" });
    await setStatus(db, me, a.workId, "reading", { date: today, now });
    guide = await guideFor(db, me, today);
    expect(guide.toStart.map((t) => t.title)).toEqual(["Lantern Harbour"]);
    await joinFeatured(db, me, guide.goals[0]!.id);
    expect(await done()).toMatchObject({ books: true, shelf: true, reading: true, goal: true });
    await updateProfile(db, me, { name: "Ada Quill", handle: "ada_q" });
    expect(await done()).toMatchObject({ profile: true });
    expect((await guideFor(db, me, today)).goals.map((g) => g.kind)).not.toContain("theme");
  });

  it("is open for a new account until it's finished or a month has passed", async () => {
    expect(await guideIsOpen(db, me)).toBe(true);
    expect(await guideIsOpen(db, me, new Date(Date.now() + 31 * 86_400_000))).toBe(false);
    await finishGuide(db, me);
    expect(await guideIsOpen(db, me)).toBe(false);
    expect(await guideIsOpen(db, "nobody")).toBe(false);
  });

  it("offers next year's challenges when this year's are nearly over", async () => {
    await ensureFeaturedChallenges(db, "2026-12-30");
    const { goals } = await guideFor(db, me, "2026-12-30");
    expect(goals).toHaveLength(3);
    expect(goals.map((g) => g.title)).toContain("Read 24 books in 2027");
  });

  it("counts a finished book as having started reading", async () => {
    const a = await addBook(db, "Mothwing", "Ada Quill");
    await setStatus(db, me, a.workId, "read", { date: today, now });
    expect(await done()).toMatchObject({ books: true, reading: true });
  });

  it("shows for new accounts until finished or hidden, and never for old ones", async () => {
    const created = new Date("2026-11-20T12:00:00Z");
    expect(showsGuide({ createdAt: created, onboardedAt: null }, now)).toBe(true);
    expect(showsGuide({ createdAt: new Date("2026-10-01T12:00:00Z"), onboardedAt: null }, now)).toBe(false);
    await finishGuide(db, me, now);
    const row = (await db.query.user.findFirst({ where: eq(user.id, me) }))!;
    expect(showsGuide({ createdAt: created, onboardedAt: row.onboardedAt }, now)).toBe(false);
  });
});
