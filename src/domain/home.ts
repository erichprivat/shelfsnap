import { and, desc, eq, gte, isNotNull, isNull, lte } from "drizzle-orm";
import type { Db } from "@/db";
import type { Genre } from "@/lib/genre";
import { lists, readThroughs, snapSessions, works } from "@/db/schema";
import { category } from "./bingo-categories";
import { bingoBoard, challengesFor, expectedByNow, type ChallengeCard, justEnded } from "./challenges";
import { isToBuy, libraryItems, type LibraryItem } from "./library";
import { friendsOverview } from "./friends";
import { listsSharedWith } from "./list-shares";
import { listBooks, listGoal, listProgress } from "./lists";

/** One thing on Home that wants the reader's attention, with where to go about it. */
export type NeedsYou = {
  kind: "snap" | "overdue" | "due" | "friend" | "list" | "shared" | "rate" | "bingo" | "unshelved" | "behind";
  title: string;
  body: string;
  href: string;
  cta: string;
  /** Set when the card can do the job itself instead of sending the reader elsewhere. */
  returns?: { workId: string; copyId: string };
};

export type HomeBook = { workId: string; title: string; author: string | null; coverUrl: string | null; genre: Genre };

export type Home = {
  /** Books owned. */
  books: number;
  /** Everything owned or tracked. */
  tracked: number;
  reading: HomeBook[];
  needs: NeedsYou[];
  /** Running challenges, the one most behind first; then ones yet to start, then ones that just ended. */
  challenges: (ChallengeCard & { behindBy: number })[];
  counts: { wantToRead: number; wishlist: number; lent: number; unshelved: number };
};

/** At most this many cards: Home is a nudge, not a to-do list. */
export const MAX_NEEDS = 3;
const RECENT_FINISH_DAYS = 30;
const DUE_SOON_DAYS = 3;
const LIST_SOON_DAYS = 7;
const LIST_GRACE_DAYS = 7;
const daysBefore = (today: string, days: number) => new Date(Date.parse(`${today}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

const book = (i: LibraryItem): HomeBook => ({ workId: i.workId, title: i.title, author: i.authors[0] ?? null, coverUrl: i.coverUrl, genre: i.genre });
const weekday = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
const shortDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/**
 * Everything Home shows, from the reader's own data. "Needs you" cards are ordered by urgency:
 * an overdue loan, a fresh finish to rate, a bingo square a finished book fits, books without a shelf,
 * then a challenge falling behind. Reading-now is always shown separately.
 */
export async function homeFor(db: Db, userId: string, today: string): Promise<Home> {
  const items = await libraryItems(db, userId);
  const owned = items.filter((i) => i.copies.length > 0);
  const copies = items.flatMap((i) => i.copies.map((c) => ({ item: i, copy: c })));
  const reading = items.filter((i) => i.status === "reading").map(book);
  const needs: NeedsYou[] = [];

  const overdue = copies.filter(({ copy }) => copy.lentTo && copy.dueBackAt && copy.dueBackAt < today).sort((a, b) => a.copy.dueBackAt!.localeCompare(b.copy.dueBackAt!));
  if (overdue[0]) {
    const { item, copy } = overdue[0];
    needs.push({
      kind: "overdue",
      title: overdue.length === 1 ? `${item.title} is overdue` : `${overdue.length} loans are overdue`,
      body: overdue.length === 1 ? `${copy.lentTo} was due to bring it back on ${shortDate(copy.dueBackAt!)}.` : `Oldest: ${item.title}, with ${copy.lentTo}.`,
      href: overdue.length === 1 ? `/book/${item.workId}` : "/library?show=lent&view=list",
      cta: overdue.length === 1 ? "Mark returned" : "See loans",
      ...(overdue.length === 1 ? { returns: { workId: item.workId, copyId: copy.id } } : {}),
    });
  }

  // A photo that's been read but not shelved yet: easy to forget once the tab is closed.
  const openSnaps = await db.query.snapSessions.findMany({
    where: and(eq(snapSessions.userId, userId), eq(snapSessions.status, "ready")),
    orderBy: [desc(snapSessions.createdAt)],
    columns: { id: true },
  });
  if (openSnaps[0]) {
    needs.push({
      kind: "snap",
      title: openSnaps.length === 1 ? "A shelf photo is waiting to be checked" : `${openSnaps.length} shelf photos are waiting to be checked`,
      body: "Its books aren't in your library until you shelve them.",
      href: openSnaps.length === 1 ? `/snap/${openSnaps[0].id}` : "/snap",
      cta: "Check",
    });
  }

  // A loan coming due in the next few days, so the reader can nudge before it's late.
  const soon = new Date(Date.parse(`${today}T00:00:00Z`) + DUE_SOON_DAYS * 86_400_000).toISOString().slice(0, 10);
  const due = copies
    .filter(({ copy }) => copy.lentTo && copy.dueBackAt && copy.dueBackAt >= today && copy.dueBackAt <= soon)
    .sort((a, b) => a.copy.dueBackAt!.localeCompare(b.copy.dueBackAt!));
  if (due[0]) {
    const { item, copy } = due[0];
    const when = copy.dueBackAt === today ? "today" : `on ${weekday(copy.dueBackAt!)}`;
    needs.push({
      kind: "due",
      title: `${item.title} is due back ${when}`,
      body: due.length === 1 ? `It's with ${copy.lentTo}.` : `It's with ${copy.lentTo}, and ${due.length - 1} more ${due.length === 2 ? "loan is" : "loans are"} due in the next few days.`,
      href: `/book/${item.workId}#copies`,
      cta: "Ask for it back",
    });
  }

  // A reading list whose deadline is within a week (or just passed) with books still to read.
  const weekOut = new Date(Date.parse(`${today}T00:00:00Z`) + LIST_SOON_DAYS * 86_400_000).toISOString().slice(0, 10);
  const dueLists = await db.query.lists.findMany({
    where: and(eq(lists.userId, userId), eq(lists.hasGoal, true), isNotNull(lists.dueOn), lte(lists.dueOn, weekOut), gte(lists.dueOn, daysBefore(today, LIST_GRACE_DAYS))),
    with: { items: { columns: { workId: true } } },
  });
  if (dueLists.length) {
    const ids = dueLists.flatMap((l) => l.items.map((i) => i.workId));
    const states = await listBooks(db, userId, ids);
    const pending = dueLists
      .map((l) => ({ l, goal: listGoal(l, listProgress(l.items.map((i) => i.workId), states), today)! }))
      .filter((x) => x.goal.left > 0)
      .sort((a, b) => a.l.dueOn!.localeCompare(b.l.dueOn!));
    const first = pending[0];
    if (first) {
      const late = first.goal.status === "overdue";
      needs.push({
        kind: "list",
        title: late ? `${first.l.name} was due ${shortDate(first.l.dueOn!)}` : `${first.l.name} is due ${first.l.dueOn === today ? "today" : `on ${weekday(first.l.dueOn!)}`}`,
        body: `${first.goal.left} ${first.goal.left === 1 ? "book" : "books"} to go. ${late ? "Move the deadline, or keep going." : "Nearly there."}`,
        href: `/lists/${first.l.id}`,
        cta: "Open the list",
      });
    }
  }

  // Someone asking to be friends.
  const { received } = await friendsOverview(db, userId);
  if (received[0]) {
    const first = received[0];
    needs.push({
      kind: "friend",
      title: received.length === 1 ? `${first.name} wants to be friends` : `${first.name} and ${received.length - 1} more want to be friends`,
      body: "Friends see what each other is reading and has just finished.",
      href: "/friends",
      cta: "Answer",
    });
  }

  // A list a friend shared that the reader hasn't opened yet.
  const sharedNew = (await listsSharedWith(db, userId)).filter((l) => !l.seen);
  if (sharedNew[0]) {
    const l = sharedNew[0];
    needs.push({
      kind: "shared",
      title: `${l.from} shared “${l.name}” with you`,
      body: `${l.items.length} ${l.items.length === 1 ? "book" : "books"}${sharedNew.length > 1 ? `, and ${sharedNew.length - 1} more shared ${sharedNew.length === 2 ? "list" : "lists"}` : ""}. See which ones you've read.`,
      href: `/lists/${l.id}`,
      cta: "Open it",
    });
  }

  // A book finished recently and not rated yet: the moment to say how it was.
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - RECENT_FINISH_DAYS * 86_400_000).toISOString().slice(0, 10);
  const [unrated] = await db
    .select({ workId: readThroughs.workId, title: works.title, finishedAt: readThroughs.finishedAt })
    .from(readThroughs)
    .innerJoin(works, eq(readThroughs.workId, works.id))
    .where(and(eq(readThroughs.userId, userId), eq(readThroughs.outcome, "finished"), isNull(readThroughs.rating), gte(readThroughs.finishedAt, since)))
    .orderBy(desc(readThroughs.finishedAt))
    .limit(1);
  if (unrated) {
    const title = items.find((i) => i.workId === unrated.workId)?.title ?? unrated.title;
    needs.push({ kind: "rate", title: `How was ${title}?`, body: "You finished it recently. A rating and a line or two help you remember it.", href: `/book/${unrated.workId}#history`, cta: "Rate it" });
  }

  const joined = await challengesFor(db, userId);
  const running = joined.filter((c) => c.startsOn <= today && c.endsOn >= today);
  for (const c of running.filter((c) => c.kind === "bingo")) {
    const board = await bingoBoard(db, userId, c, today);
    const fit = board.finished.find((b) => b.fits.length > 0);
    if (fit) {
      const label = category(board.card[fit.fits[0]!]!)?.label ?? "a square";
      needs.push({ kind: "bingo", title: `${fit.title} fits your bingo`, body: `It could fill “${label}” on ${c.title}.`, href: `/challenges/${c.id}`, cta: "Place it" });
      break;
    }
  }

  const unshelved = copies.filter(({ copy }) => copy.format === "physical" && !copy.locationId).length;
  if (unshelved > 0) {
    needs.push({
      kind: "unshelved",
      title: unshelved === 1 ? "1 book needs a place" : `${unshelved} books need a place`,
      body: "Give them a shelf so you can always find them.",
      href: "/library/shelve",
      cta: "Shelve them",
    });
  }

  const still = running
    .map((c) => ({ ...c, behindBy: Math.round(expectedByNow(c, c.progress.goal, today) - c.progress.done) }))
    .sort((a, b) => b.behindBy - a.behindBy);
  const behind = still.find((c) => c.behindBy >= 2 && c.progress.done < c.progress.goal);
  if (behind) {
    needs.push({ kind: "behind", title: `${behind.title} needs you`, body: `${behind.behindBy} ${behind.kind === "bingo" ? "squares" : "books"} behind pace.`, href: `/challenges/${behind.id}`, cta: "Open it" });
  }

  const upcoming = joined.filter((c) => c.startsOn > today).sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  const ended = joined.filter((c) => justEnded(c, today)).sort((a, b) => b.endsOn.localeCompare(a.endsOn));
  const challenges = [...still, ...[...upcoming, ...ended].map((c) => ({ ...c, behindBy: 0 }))];

  return {
    books: owned.length,
    tracked: items.length,
    reading,
    needs: needs.slice(0, MAX_NEEDS),
    challenges,
    counts: {
      wantToRead: items.filter((i) => i.status === "want_to_read").length,
      wishlist: items.filter(isToBuy).length,
      lent: copies.filter(({ copy }) => copy.lentTo).length,
      unshelved,
    },
  };
}
