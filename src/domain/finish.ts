import { and, desc, eq } from "drizzle-orm";
import type { DbLike } from "@/db";
import { readThroughs, works } from "@/db/schema";
import { BADGE_BY_ID, badgeProgress, finishedBooks, newlyEarned, TIERS } from "./badges";
import { bookInChallenges, challengesFor, finishedIn, type Progress } from "./challenges";
import { todayUtc } from "./dates";
import { notFound } from "./errors";

export type FinishChallenge =
  | { kind: "counts"; id: string; title: string; progress: Progress; justCompleted: boolean }
  | {
      kind: "bingo";
      id: string;
      title: string;
      progress: Progress;
      /** The square it was pencilled in on, now stamped. */
      stampedOn: string | null;
      /** Open squares it fits, when it isn't on the card yet. */
      squares: { square: number; label: string }[];
    };

export type FinishSummary = {
  workId: string;
  title: string;
  author: string | null;
  coverUrl: string | null;
  read: { id: string; startedAt: string | null; finishedAt: string | null; rating: number | null; review: string | null };
  /** Books finished in the finish date's year, this one included. */
  yearCount: number | null;
  challenges: FinishChallenge[];
  /** Badges this finish earned, or moved up a tier. */
  badges: { id: string; tier: number; art: string; genre: string; tierName: string }[];
};

/**
 * What finishing a book meant: its latest finished read (for rating and notes), how many books
 * that makes this year, and the running challenges it counted toward or could fill a square on.
 */
export async function finishSummary(db: DbLike, userId: string, workId: string, today: string = todayUtc()): Promise<FinishSummary> {
  const work = await db.query.works.findFirst({ where: eq(works.id, workId), with: { editions: true } });
  if (!work) throw notFound("Book");
  const read = await db.query.readThroughs.findFirst({
    where: and(eq(readThroughs.userId, userId), eq(readThroughs.workId, workId), eq(readThroughs.outcome, "finished")),
    orderBy: [desc(readThroughs.finishedAt), desc(readThroughs.createdAt)],
  });
  if (!read) throw notFound("Finished read");

  const year = read.finishedAt?.slice(0, 4);
  const yearCount = year ? ((await finishedIn(db, [userId], `${year}-01-01`, `${year}-12-31`)).get(userId)?.size ?? 0) : null;

  const [notes, cards] = await Promise.all([bookInChallenges(db, userId, workId, today), challengesFor(db, userId)]);
  const progressOf = new Map(cards.map((c) => [c.id, c.progress]));
  const out: FinishChallenge[] = [];
  for (const n of notes) {
    const progress = progressOf.get(n.challengeId);
    if (!progress) continue;
    if (n.kind === "counts") {
      out.push({ kind: "counts", id: n.challengeId, title: n.title, progress, justCompleted: progress.goal > 0 && progress.done === progress.goal });
    } else if (n.finished) {
      out.push({ kind: "bingo", id: n.challengeId, title: n.title, progress, stampedOn: n.placedOn, squares: n.placedOn ? [] : n.squares });
    }
  }

  // Only a first finish can earn a badge; a re-read doesn't add to the count.
  const books = await finishedBooks(db, userId);
  const mine = books.find((b) => b.workId === workId);
  const badges =
    mine && mine.finishedOn === read.finishedAt
      ? newlyEarned(badgeProgress(books), mine.facts).map(({ id, tier }) => {
          const def = BADGE_BY_ID.get(id)!;
          return { id, tier, art: def.art, genre: def.genre, tierName: TIERS[tier - 1]!.name };
        })
      : [];

  const edition = work.editions.find((e) => e.coverUrl) ?? work.editions[0];
  return {
    workId,
    title: work.title,
    author: work.authors[0] ?? null,
    coverUrl: edition?.coverUrl ?? null,
    read: { id: read.id, startedAt: read.startedAt, finishedAt: read.finishedAt, rating: read.rating, review: read.review },
    yearCount,
    challenges: out,
    badges,
  };
}
