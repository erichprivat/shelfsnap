import { and, eq, lt } from "drizzle-orm";
import type { Db } from "@/db";
import { modelUsage } from "@/db/schema";
import { conflict } from "./errors";
import { assertCanSnap, assertDailyBudget, costMicros, type TokenUsage } from "./usage";

/** Marks a read that has been let through and isn't finished: it holds its place in the limits until it's settled. */
const PENDING = "pending";
/** What a read is assumed to cost until the real figure is in: a full photo on the dearest model. */
export const HELD_COST_MICROS = 150_000;
/** A read that never reported back (a restart, a crash) stops holding its place after this long. */
const STALE_MS = 10 * 60_000;

/**
 * Lets one photo read through, checking the reader's monthly limit and the day's budget and taking a place in both
 * in a single step. Two reads started at once can't both use the last one. Returns the place, to settle afterwards.
 */
export async function claimRead(db: Db, userId: string, sessionId: string, limits: { monthly: number | null; dailyMicros: number | null; except?: string[] }, now = new Date()) {
  return db.transaction(async (tx) => {
    await tx.delete(modelUsage).where(and(eq(modelUsage.model, PENDING), lt(modelUsage.createdAt, new Date(now.getTime() - STALE_MS))));
    const running = await tx.query.modelUsage.findFirst({ where: and(eq(modelUsage.sessionId, sessionId), eq(modelUsage.model, PENDING)) });
    if (running) throw conflict("This photo is being read right now. Give it a moment.");
    await assertCanSnap(tx, userId, limits.monthly, now);
    await assertDailyBudget(tx, limits.dailyMicros, now, limits.except);
    const [row] = await tx
      .insert(modelUsage)
      .values({ userId, sessionId, purpose: "spine_read", model: PENDING, inputTokens: 0, outputTokens: 0, costMicros: HELD_COST_MICROS, createdAt: now })
      .returning({ id: modelUsage.id });
    return row!.id;
  });
}

/** Puts the real cost in place of the assumed one, or gives the place back when the model never charged for it. */
export async function settleRead(db: Db, claimId: string, usage: TokenUsage | null) {
  if (!usage) await db.delete(modelUsage).where(eq(modelUsage.id, claimId));
  else await db.update(modelUsage).set({ ...usage, costMicros: costMicros(usage) }).where(eq(modelUsage.id, claimId));
}
