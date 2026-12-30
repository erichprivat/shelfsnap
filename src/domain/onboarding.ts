import { and, eq, inArray } from "drizzle-orm";
import type { DbLike } from "@/db";
import { challengeMembers, copies, editions, locations, readingStatus, readThroughs, user, works } from "@/db/schema";
import { featuredFor } from "./challenges";

/**
 * The getting-started guide: five small steps that make the app useful straight away. Each one
 * ticks itself off from what the reader has actually done, so there's nothing to keep in sync.
 */
export type GuideStepId = "profile" | "books" | "shelf" | "reading" | "goal";
export type GuideStep = { id: GuideStepId; done: boolean };

export type Guide = {
  steps: GuideStep[];
  /** Books they own and haven't started, to say which one they're reading. */
  toStart: { workId: string; title: string; author: string | null; coverUrl: string | null }[];
  /** Readmoth challenges to join in one tap: this month's first. */
  goals: { id: string; title: string; kind: string; theme: string | null; target: number | null }[];
};

/** New accounts see the guide for this long, unless they finish or hide it sooner. */
export const GUIDE_DAYS = 30;

export function showsGuide(u: { createdAt: Date; onboardedAt: Date | null }, now = new Date()) {
  return u.onboardedAt === null && now.getTime() - u.createdAt.getTime() < GUIDE_DAYS * 86_400_000;
}

export async function guideIsOpen(db: DbLike, userId: string, now = new Date()) {
  const me = await db.query.user.findFirst({ where: eq(user.id, userId), columns: { createdAt: true, onboardedAt: true } });
  return me !== undefined && showsGuide(me, now);
}

export async function guideFor(db: DbLike, userId: string, today: string): Promise<Guide> {
  const [me, owned, places, statuses, finished, memberships] = await Promise.all([
    db.query.user.findFirst({ where: eq(user.id, userId), columns: { handle: true } }),
    db.selectDistinct({ workId: editions.workId }).from(copies).innerJoin(editions, eq(copies.editionId, editions.id)).where(eq(copies.userId, userId)),
    db.$count(locations, eq(locations.userId, userId)),
    db.select({ workId: readingStatus.workId, status: readingStatus.status }).from(readingStatus).where(eq(readingStatus.userId, userId)),
    db.$count(readThroughs, and(eq(readThroughs.userId, userId), eq(readThroughs.outcome, "finished"))),
    db.$count(challengeMembers, eq(challengeMembers.userId, userId)),
  ]);
  const started = new Set(statuses.filter((s) => s.status !== "want_to_read").map((s) => s.workId));
  const steps: GuideStep[] = [
    { id: "profile", done: Boolean(me?.handle) },
    { id: "books", done: owned.length > 0 || statuses.length > 0 },
    { id: "shelf", done: places > 0 },
    // Reading something now, or a book already finished: either way the reading side has started.
    { id: "reading", done: statuses.some((s) => s.status === "reading") || finished > 0 },
    { id: "goal", done: memberships > 0 },
  ];

  const candidates = owned.map((o) => o.workId).filter((w) => !started.has(w));
  const ws = candidates.length ? await db.query.works.findMany({ where: inArray(works.id, candidates.slice(0, 40)), with: { editions: true } }) : [];
  const toStart = ws
    .map((w) => ({ workId: w.id, title: w.title, author: w.authors[0] ?? null, coverUrl: w.editions.find((e) => e.coverUrl)?.coverUrl ?? null }))
    .sort((a, b) => Number(Boolean(b.coverUrl)) - Number(Boolean(a.coverUrl)) || a.title.localeCompare(b.title))
    .slice(0, 6);

  const featured = (await featuredFor(db, userId, today)).filter((c) => !c.joined);
  // Ones already running first, then the next to start: at the end of a year most are too nearly over to offer.
  const rank = (c: (typeof featured)[number]) => [c.startsOn <= today, c.kind === "theme", c.kind === "books"].map(Number);
  const goals = featured
    .sort((a, b) => {
      const [x, y] = [rank(a), rank(b)];
      return y[0]! - x[0]! || y[1]! - x[1]! || y[2]! - x[2]!;
    })
    .slice(0, 3)
    .map((c) => ({ id: c.id, title: c.title, kind: c.kind, theme: c.theme, target: c.target }));

  return { steps, toStart, goals };
}

/** Hides the guide for good: when the reader is done with it, or doesn't want it. */
export async function finishGuide(db: DbLike, userId: string, now = new Date()) {
  await db.update(user).set({ onboardedAt: now }).where(eq(user.id, userId));
}
