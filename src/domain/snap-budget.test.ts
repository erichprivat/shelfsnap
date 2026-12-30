import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createDb, migrateDb, type Db } from "@/db";
import { copies, modelUsage, readThroughs, works } from "@/db/schema";
import { SpineReaderError, type SpineReader } from "@/sources/spine-reader";
import { addBook, book, makeUser } from "@/test/db";
import { upsertBook } from "./catalogue";
import { addCopy } from "./copies";
import { createLocation, locationTree, moveLocation } from "./locations";
import { setStatus } from "./reading";
import { createSnapSession, processSnap } from "./snap";
import { claimRead, HELD_COST_MICROS, settleRead } from "./snap-budget";

// A real file: only there can two transactions be under way at once, as they are on the server.
const dir = mkdtempSync(path.join(tmpdir(), "readmoth-parallel-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

let db: Db;
let me: string;
let n = 0;
beforeEach(async () => {
  db = createDb(`file:${path.join(dir, `${n++}.db`)}`);
  await migrateDb(db);
  me = await makeUser(db);
});
const session = async (userId = me) => (await createSnapSession(db, userId, { imagePath: "x.jpg", locationId: null })).id;
const fulfilled = (r: PromiseSettledResult<unknown>[]) => r.filter((x) => x.status === "fulfilled").length;

describe("limits on photo reads", () => {
  const usage = { model: "claude-opus-5-5", inputTokens: 1000, outputTokens: 1000 };

  it("lets only as many through at once as are left this month", async () => {
    const ids = await Promise.all(Array.from({ length: 5 }, () => session()));
    const tries = await Promise.allSettled(ids.map((id) => claimRead(db, me, id, { monthly: 2, dailyMicros: null })));
    expect(fulfilled(tries)).toBe(2);
  });

  it("counts reads under way against the day's budget, across readers", async () => {
    const readers = await Promise.all(["Ada", "Bo", "Cy", "Di"].map((name) => makeUser(db, name)));
    const tries = await Promise.allSettled(readers.map(async (u) => claimRead(db, u, await session(u), { monthly: null, dailyMicros: HELD_COST_MICROS * 2 })));
    expect(fulfilled(tries)).toBe(2);
  });

  it("lets an admin read past every limit, without using up the others' budget", async () => {
    const admin = await makeUser(db, "Admin");
    for (let i = 0; i < 12; i++) await claimRead(db, admin, await session(admin), { monthly: null, dailyMicros: null });
    await expect(claimRead(db, me, await session(), { monthly: 1, dailyMicros: HELD_COST_MICROS })).rejects.toMatchObject({ code: "limit_reached" });
    await claimRead(db, me, await session(), { monthly: 1, dailyMicros: HELD_COST_MICROS, except: [admin] });
    await expect(claimRead(db, me, await session(), { monthly: 5, dailyMicros: HELD_COST_MICROS, except: [admin] })).rejects.toMatchObject({ code: "limit_reached" });
  });

  it("reads one photo once at a time, and frees a place that was never settled", async () => {
    const id = await session();
    const start = new Date();
    await claimRead(db, me, id, { monthly: 5, dailyMicros: null }, start);
    await expect(claimRead(db, me, id, { monthly: 5, dailyMicros: null }, start)).rejects.toMatchObject({ code: "conflict" });
    await claimRead(db, me, id, { monthly: 1, dailyMicros: null }, new Date(start.getTime() + 11 * 60_000));
    expect(await db.$count(modelUsage)).toBe(1);
  });

  it("puts in the real cost, or gives the place back when nothing was charged", async () => {
    const claim = await claimRead(db, me, await session(), { monthly: 5, dailyMicros: null });
    await settleRead(db, claim, usage);
    expect(await db.query.modelUsage.findMany()).toMatchObject([{ model: "claude-opus-5-5", costMicros: 24_000 }]);
    const failing: SpineReader = { name: "x", read: async () => { throw new SpineReaderError("Unavailable"); } };
    const none = { lookupIsbn: async () => null, search: async () => [], searchByTitle: async () => [] };
    const id = await session();
    await processSnap(db, failing, none, me, id, new Uint8Array(), await claimRead(db, me, id, { monthly: 5, dailyMicros: null }));
    expect(await db.$count(modelUsage)).toBe(1);
  });
});

describe("the same thing sent twice at once", () => {
  it("stores one book, one copy, one read and one shelf", async () => {
    await Promise.all([1, 2, 3].map(() => upsertBook(db, book("Lantern Harbour", "Bo Ferren"))));
    expect(await db.$count(works)).toBe(1);
    const { workId, editionId } = await addBook(db, "Lantern Harbour", "Bo Ferren");
    expect(fulfilled(await Promise.allSettled([1, 2, 3].map(() => addCopy(db, me, { editionId }))))).toBe(1);
    await Promise.all([1, 2, 3].map(() => setStatus(db, me, workId, "read")));
    expect(fulfilled(await Promise.allSettled([1, 2, 3].map(() => createLocation(db, me, { name: "Hall" }))))).toBe(1);
    expect([await db.$count(copies), await db.$count(readThroughs)]).toEqual([1, 1]);
  });

  it("never puts two rooms inside each other", async () => {
    const [a, b] = [await createLocation(db, me, { name: "A" }), await createLocation(db, me, { name: "B" })];
    expect(fulfilled(await Promise.allSettled([moveLocation(db, me, a.id, b.id), moveLocation(db, me, b.id, a.id)]))).toBe(1);
    expect(await locationTree(db, me)).toHaveLength(1);
  });
});
