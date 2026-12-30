import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, expect, it } from "vitest";
import { createDb, migrateDb } from ".";
import { user } from "./schema";

const dir = mkdtempSync(path.join(tmpdir(), "readmoth-db-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const row = (id: string) => ({ id, name: id, email: `${id}@readmoth.test` });
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

it("lines up transactions and single writes instead of failing with a locked database", async () => {
  const db = createDb(`file:${path.join(dir, "test.db")}`);
  await migrateDb(db);
  const jobs = Array.from({ length: 12 }, (_, i) =>
    i % 3 === 2
      ? db.insert(user).values(row(`u${i}`))
      : db.transaction(async (tx) => {
          await tx.insert(user).values(row(`u${i}`));
          await pause(5);
          if (i === 4) throw new Error("rolled back");
          await tx.update(user).set({ name: "done" }).where(eq(user.id, `u${i}`));
        }),
  );
  const results = await Promise.allSettled(jobs);
  expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
  expect(await db.$count(user)).toBe(11);
  // Reads go through while a transaction is open.
  await db.transaction(async (tx) => {
    await tx.insert(user).values(row("late"));
    expect(await db.$count(user)).toBe(11);
  });
  expect(await db.$count(user)).toBe(12);
});
