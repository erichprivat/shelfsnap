import { and, desc, eq } from "drizzle-orm";
import type { DbLike } from "@/db";
import { readThroughs, works } from "@/db/schema";
import { genreOf, type Genre } from "@/lib/genre";
import { BADGE_BY_ID, badgeProgress, finishedBooks, newlyEarned } from "./badges";
import { bookInChallenges, challengesFor, finishedIn, type Progress } from "./challenges";
import { todayUtc } from "./dates";
import { notFound } from "./errors";

export type FinishChallenge =
  | { kind: "counts"; id: string; title: string; progress: Progress; justCompleted: boolean }
  /** Finished, and only the reader can say whether it's what the challenge asks for. */
  | { kind: "ask"; id: string; title: string; theme: string; progress: Progress }
  | {
      kind: "bingo";
      id: string;
      title: string;
      progress: Progress;
      /** The square it fills: planned there, or put there by Readmoth. */
      stampedOn: string | null;
      square: number | null;
      auto: boolean;
      /** Open squares it fits: to choose from, or to move to when Readmoth chose. */
      squares: { square: number; label: string }[];
    };

export type FinishSummary = {
  workId: string;
  title: string;
  author: string | null;
  coverUrl: string | null;
  genre: Genre;
  read: { id: string; startedAt: string | null; finishedAt: string | null; rating: number | null; review: string | null };
  /** Books finished in the finish date's year, this one included. */
  yearCount: number | null;
  challenges: FinishChallenge[];
  /** Badges this finish earned, or moved up a level. */
  badges: { id: string; tier: number; genre: string }[];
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
  const cardOf = new Map(cards.map((c) => [c.id, c]));
  const reads = await db.query.readThroughs.findMany({
    where: and(eq(readThroughs.userId, userId), eq(readThroughs.workId, workId), eq(readThroughs.outcome, "finished")),
    columns: { finishedAt: true },
  });
  const out: FinishChallenge[] = [];
  for (const n of notes) {
    const card = cardOf.get(n.challengeId);
    if (!card) continue;
    const { progress } = card;
    if (n.kind === "counts") {
      // A book counts once, so finishing it again can't be what reached the goal.
      const again = reads.filter((r) => r.finishedAt && r.finishedAt >= card.startsOn && r.finishedAt <= card.endsOn).length > 1;
      out.push({ kind: "counts", id: n.challengeId, title: n.title, progress, justCompleted: progress.goal > 0 && progress.done === progress.goal && !again });
    } else if (n.kind === "ask") {
      out.push({ kind: "ask", id: n.challengeId, title: n.title, theme: n.theme, progress });
    } else if (n.kind === "bingo" && n.finished) {
      out.push({ kind: "bingo", id: n.challengeId, title: n.title, progress, stampedOn: n.placedOn, square: n.square, auto: n.auto, squares: n.placedOn && !n.auto ? [] : n.squares });
    }
  }

  // Only a first finish can earn a badge; a re-read doesn't add to the count.
  const books = await finishedBooks(db, userId);
  const mine = books.find((b) => b.workId === workId);
  const badges =
    mine && reads.length === 1
      ? newlyEarned(badgeProgress(books), mine).map(({ id, tier }) => {
          const def = BADGE_BY_ID.get(id)!;
          return { id, tier, genre: def.genre };
        })
      : [];

  const edition = work.editions.find((e) => e.coverUrl) ?? work.editions[0];
  return {
    workId,
    title: work.title,
    author: work.authors[0] ?? null,
    coverUrl: edition?.coverUrl ?? null,
    genre: genreOf({ title: work.title, year: work.firstPublishYear, subjects: work.subjects }, mine?.tags),
    read: { id: read.id, startedAt: read.startedAt, finishedAt: read.finishedAt, rating: read.rating, review: read.review },
    yearCount,
    challenges: out,
    badges,
  };
}
