import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { user } from "@/db/schema";
import { makeUser, testDb, type TestDb } from "@/test/db";
import { createChallenge, INVITE_SEATS, joinByCode } from "./challenges";
import { keepSeat, takeSeat } from "./invite-seats";
import { acceptInvite, inviteCodeOf, INVITES_PER_READER, personalInvite } from "./personal-invites";

let db: TestDb;
let host: string;
let path: string;
beforeEach(async () => {
  db = await testDb();
  host = await makeUser(db, "Host Reader");
  path = `/i/${await inviteCodeOf(db, host)}`;
});

const now = new Date("2027-06-01T12:00:00Z");
const crowd = (n: number, p: string, at = now) => Promise.all(Array.from({ length: n }, () => takeSeat(db, p, crypto.randomUUID(), { now: at })));

describe("seats on a reader's link", () => {
  it("holds the limit when everyone arrives at once", async () => {
    expect((await crowd(INVITES_PER_READER + 7, path)).filter(Boolean)).toHaveLength(INVITES_PER_READER);
  });

  it("frees a seat whose account was never made", async () => {
    await crowd(INVITES_PER_READER, path);
    const later = new Date(now.getTime() + 11 * 60_000);
    expect(await takeSeat(db, path, "late", { now: later })).toBe(true);
  });

  it("counts a finished account once, by who invited it", async () => {
    const invite = (await personalInvite(db, path.slice(3)))!;
    const guest = await makeUser(db, "Guest");
    expect(await takeSeat(db, path, guest, { now })).toBe(true);
    await acceptInvite(db, guest, invite);
    await keepSeat(db, guest, now);
    expect((await crowd(INVITES_PER_READER, path)).filter(Boolean)).toHaveLength(INVITES_PER_READER - 1);
  });

  it("has no limit for admins, and no seats on an unknown link", async () => {
    const all = await Promise.all(Array.from({ length: INVITES_PER_READER + 3 }, (_, i) => takeSeat(db, path, `u${i}`, { now, unlimited: () => true })));
    expect(all.every(Boolean)).toBe(true);
    expect(await takeSeat(db, "/i/zzzzzzzz", "x", { now })).toBe(false);
    expect(await takeSeat(db, "/home", "x", { now })).toBe(false);
    expect(await takeSeat(db, null, "x", { now })).toBe(false);
  });
});

describe("seats on a challenge link", () => {
  it("stay taken by new accounts that never joined, and count joiners once", async () => {
    const c = await createChallenge(db, host, { kind: "books", title: "Read 10", target: 10, startsOn: "2027-01-01", endsOn: "2027-12-31" });
    const join = `/join/${c.joinCode}`;
    const guest = await makeUser(db, "Guest");
    expect(await takeSeat(db, join, guest, { now })).toBe(true);
    await keepSeat(db, guest, now);
    await joinByCode(db, guest, c.joinCode);
    const visitor = await makeUser(db, "Visitor");
    expect(await takeSeat(db, join, visitor, { now })).toBe(true);
    await keepSeat(db, visitor, now);

    const later = new Date("2027-08-01T12:00:00Z");
    // The host, the guest and the visitor hold three.
    expect((await crowd(INVITE_SEATS, join, later)).filter(Boolean)).toHaveLength(INVITE_SEATS - 3);
    expect(await db.query.user.findFirst({ where: eq(user.id, visitor) })).toBeTruthy();
  });
});

it("keeps the last place in a challenge for a newcomer who just made an account through its link", async () => {
  const year = new Date().getUTCFullYear();
  const c = await createChallenge(db, host, { kind: "books", title: "Together", target: 5, startsOn: `${year}-01-01`, endsOn: `${year + 1}-12-31` });
  for (let i = 0; i < INVITE_SEATS - 2; i++) await joinByCode(db, await makeUser(db), c.joinCode);
  const newcomer = await makeUser(db, "Newcomer");
  expect(await takeSeat(db, `/join/${c.joinCode}`, newcomer)).toBe(true);
  await keepSeat(db, newcomer);
  await expect(joinByCode(db, await makeUser(db, "Late"), c.joinCode)).rejects.toThrow("full");
  expect((await joinByCode(db, newcomer, c.joinCode)).id).toBe(c.id);
});
