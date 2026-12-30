import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { cardSize, category, isOwnSquare, randomCard, theme as themeOf } from "@/domain/bingo-categories";
import { listBoard, visibleChallenge, whatCounts, yearGoal } from "@/domain/challenges";
import { todayUtc } from "@/domain/dates";
import { listsSharedWith } from "@/domain/list-shares";
import { listsFor } from "@/domain/lists";
import { listForChallenge } from "@/server/list-for-challenge";
import { PageHead } from "@/components/ui";
import { SOURCE_NAME } from "@/lib/labels";
import { requireUser } from "@/server/auth";
import { Builder, type Kind, type Start } from "./builder";
import { draftOf } from "./list-draft";

export const metadata: Metadata = { title: "New challenge" };

const KINDS: Kind[] = ["books", "bingo", "list", "custom", "shelf"];
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** `?list=` starts from a reading list, `?from=` from a challenge to copy, `?kind=` with one kind chosen. */
export default async function NewChallengePage({ searchParams }: PageProps<"/challenges/new">) {
  const user = await requireUser();
  const query = await searchParams;
  const today = todayUtc();
  const year = Number(today.slice(0, 4));
  // Late in the year, next year is the likelier pick.
  const years = Number(today.slice(5, 7)) >= 10 ? [year + 1, year] : [year, year + 1];
  const [goals, mine, shared] = await Promise.all([
    Promise.all(years.map((y) => yearGoal(db, user.id, y))).then((all) => all.flatMap((g, i) => (g ? [{ year: years[i]!, id: g.id, title: g.title, target: g.target ?? 0, shared: Boolean(g.featuredSlug) }] : []))),
    listsFor(db, user.id),
    listsSharedWith(db, user.id),
  ]);
  const lists = [...mine.map((l) => ({ id: l.id, name: l.name, count: l.items.length, from: l.importedFrom && SOURCE_NAME[l.importedFrom] })), ...shared.map((l) => ({ id: l.id, name: l.name, count: l.items.length, from: l.from }))].filter((l) => l.count > 0);

  const start: Start = {
    kind: KINDS.find((k) => k === one(query.kind)) ?? "books",
    // Dealt on the server, so the first render matches; shuffles happen in the browser.
    card: { theme: "classic", size: 5, card: randomCard("classic"), pool: [], name: themeOf("classic").name },
    list: { source: null, name: "", books: [], picked: [], any: null },
    theme: { text: "", target: 5, meaning: null },
    title: null,
  };
  const listId = one(query.list);
  if (listId && lists.some((l) => l.id === listId)) {
    const l = await listForChallenge(user.id, listId);
    start.kind = "list";
    start.list = draftOf({ list: listId }, l.name, l.books);
  }
  const fromId = one(query.from);
  const found = fromId ? await visibleChallenge(db, user.id, fromId).catch(() => null) : null;
  if (found) {
    const c = found.challenge;
    if (c.kind === "bingo" && c.card) {
      const own = c.card.some(isOwnSquare);
      start.kind = "bingo";
      start.title = c.title;
      start.card = { theme: own ? "own" : themeOf(c.theme).id, size: cardSize(c.card), card: c.card, pool: own ? c.card.filter((id) => category(id)) : [], name: c.title };
    } else if (c.kind === "list") {
      const board = await listBoard(db, user.id, c);
      start.kind = "list";
      start.list = draftOf({ challenge: c.id }, c.title, board.map(({ workId, title, author, coverUrl, genre, read, readBefore }) => ({ workId, title, author, coverUrl, genre, read: read || readBefore })));
    } else if (c.kind === "custom") {
      start.kind = "custom";
      start.theme = { text: c.theme ?? "", target: c.target ?? 5, meaning: { rule: c.rule, text: whatCounts(c) } };
    }
  }

  const later = new Date(`${today}T12:00:00Z`);
  later.setUTCMonth(later.getUTCMonth() + 3);
  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-5">
        <Link href="/challenges" className="link flex min-h-11 items-center self-start text-[15px]">
          All challenges
        </Link>
        <PageHead title="New challenge">Do it alone, or share the link with friends once it&apos;s made.</PageHead>
      </div>
      {/* A copied challenge or another list starts the form afresh. */}
      <Builder key={`${listId ?? ""}:${fromId ?? ""}`} years={years} today={today} inThreeMonths={later.toISOString().slice(0, 10)} goals={goals} lists={lists} start={start} />
    </div>
  );
}
