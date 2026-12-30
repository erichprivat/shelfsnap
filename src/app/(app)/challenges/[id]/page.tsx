import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { challengeMembers } from "@/db/schema";
import { cardSize, squaresToFill } from "@/domain/bingo-categories";
import { BADGE_BY_ID } from "@/domain/badges";
import { bingoBoard, fillCard, INVITE_SEATS, listBoard, membersWithProgress, themeBoard, visibleChallenge, whatCounts } from "@/domain/challenges";
import { BadgeArt } from "@/components/badge-art";
import { todayUtc } from "@/domain/dates";
import { DomainError } from "@/domain/errors";
import { listsSharedWith } from "@/domain/list-shares";
import { listsFor } from "@/domain/lists";
import { listLabel, plural } from "@/lib/labels";
import { requireUser } from "@/server/auth";
import { JoinFeatured } from "../join-button";
import { KIND_LABEL, paceText, progressText } from "../parts";
import { BingoCard } from "./bingo-card";
import { ChangeGoal, InviteLink, LeaveOrDelete } from "./controls";
import { ListBooks } from "./list-books";
import { Members, Race } from "./race";
import { ThemeBooks } from "./theme-books";

export async function generateMetadata({ params }: PageProps<"/challenges/[id]">): Promise<Metadata> {
  const user = await requireUser();
  const found = await visibleChallenge(db, user.id, (await params).id).catch(() => null);
  return { title: found?.challenge.title ?? "Challenge" };
}

const day = (d: string, year = true) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC", ...(year ? { year: "numeric" } : {}) });

export default async function ChallengePage({ params }: PageProps<"/challenges/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const { challenge: c, member } = await visibleChallenge(db, user.id, id).catch((e) => {
    if (e instanceof DomainError) notFound();
    throw e;
  });
  const today = todayUtc();
  const badge = c.kind === "theme" && c.theme ? BADGE_BY_ID.get(c.theme) : undefined;
  // A book whose details arrived after it was finished gets its square now.
  if (member) await fillCard(db, user.id, c, today);
  const [members, inIt, board, theme, books, lists] = await Promise.all([
    membersWithProgress(db, c, user.id),
    // Everyone, also readers hidden by a block: they still take up a place.
    db.$count(challengeMembers, eq(challengeMembers.challengeId, c.id)),
    member && c.kind === "bingo" ? bingoBoard(db, user.id, c) : Promise.resolve(null),
    badge || c.kind === "custom" ? themeBoard(db, user.id, c) : Promise.resolve(null),
    c.kind === "list" ? listBoard(db, user.id, c) : Promise.resolve(null),
    // To plan a card from.
    member && c.kind === "bingo" && c.endsOn >= today
      ? Promise.all([listsFor(db, user.id), listsSharedWith(db, user.id)]).then(([own, shared]) => [...own.map((l) => ({ ...l, name: listLabel(l) })), ...shared].filter((l) => l.items.length > 0).map((l) => ({ id: l.id, name: l.name })))
      : Promise.resolve([]),
  ]);
  const me = members.find((m) => m.userId === user.id) ?? null;
  const goal = c.target ?? squaresToFill(c.card ?? []);
  const counts = whatCounts(c);
  const owner = c.ownerId === user.id;
  const over = c.endsOn < today;
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const window = { startsOn: c.startsOn, endsOn: c.endsOn, today };

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-col gap-5">
        <Link href="/challenges" className="link flex min-h-11 items-center self-start text-[15px]">
          All challenges
        </Link>
        <div className="flex items-start gap-5">
          {badge && <BadgeArt id={badge.id} locked={!me || me.progress.done < me.progress.goal} tier={2} size={112} />}
          <div className="flex min-w-0 flex-col gap-3">
            <h1 className="display text-[2.1rem] sm:text-[2.75rem]">{c.title}</h1>
            <p className="max-w-xl text-[17px] text-ink-2">
              {KIND_LABEL[c.kind]}, {day(c.startsOn, c.startsOn.slice(0, 4) !== c.endsOn.slice(0, 4))} to {day(c.endsOn)}.
              {badge && ` Read ${c.target} ${badge.reads} this month.`}
              {c.kind === "shelf" && " Only books you already own count."}
              {c.kind === "list" && books && ` Read ${c.target === books.length ? (books.length === 1 ? "the book" : `all ${books.length} books`) : `any ${c.target} of ${books.length} books`} on the list.`}
            </p>
            {c.kind === "custom" && (
              <p className="max-w-xl text-[17px]">
                <b className="font-semibold">What counts:</b> {c.theme}.{" "}
                <span className="text-ink-2">{counts ? `By itself: ${counts[0]!.toLowerCase()}${counts.slice(1)}.` : "Everyone says for themselves which of their books fit."}</span>
              </p>
            )}
          </div>
        </div>
        {!me && !over && (
          <div className="flex flex-col items-start gap-3">
            <JoinFeatured id={c.id} title={c.title} />
            <p className="text-[15px] text-ink-2">Books you finish from {day(c.startsOn, false)} count, also ones from before you join.</p>
          </div>
        )}
      </header>

      {/* A bingo card is what the page is for; how everyone is doing comes after it. */}
      {board && <BingoCard challengeId={c.id} board={board} window={window} lists={lists} />}
      {!member && c.kind === "bingo" && c.card && (
        <BingoCard challengeId={c.id} board={{ card: c.card, size: cardSize(c.card), placed: [], lines: [], finished: [], planned: [] }} window={window} readOnly />
      )}

      <div className={member ? "grid items-start gap-3 lg:grid-cols-[1.5fr_1fr]" : ""}>
        <section className="drawer flex flex-col gap-5 sm:p-5">
          <h2 className="display text-[1.4rem]">{members.length > 1 ? `${plural(members.length, "reader")}` : me ? "How far you are" : "Readers"}</h2>
          {members.length > 0 && <Race members={members} me={me} goal={goal} title={c.title} />}
          {me && (
            <p className="data flex max-w-xl flex-wrap justify-between gap-x-4">
              <span>You: {progressText(c.kind, me.progress)}</span>
              <span>{paceText({ ...c, joinedOn: me.joinedOn }, me.progress, today)}</span>
            </p>
          )}
          {(members.length > 1 || !me) && <Members members={members} meId={user.id} text={(p) => progressText(c.kind, p)} />}
          {c.kind === "shelf" && me && (
            <p className="text-[15px] text-ink-2">
              A book counts if you had it before {day(c.startsOn)}. Books you added in your first 30 days on Readmoth count too.
            </p>
          )}
        </section>
        {member && (
          <aside className="drawer flex flex-col gap-5 sm:p-5">
            {!c.featuredSlug && !over && (
              <div className="flex flex-col gap-3">
                <h2 className="display text-[1.4rem]">Invite friends</h2>
                <InviteLink url={`${origin}/join/${c.joinCode}`} seats={INVITE_SEATS - inIt} />
              </div>
            )}
            <div className="flex flex-col gap-1">
              {c.kind !== "bingo" && c.kind !== "theme" && !over && (owner || c.featuredSlug) && (
                <ChangeGoal key={c.target} id={c.id} target={c.target ?? 1} shared={Boolean(c.featuredSlug)} max={books?.length} alone={members.length === 1} />
              )}
              {(c.kind === "bingo" || c.kind === "list" || c.kind === "custom") && (
                <Link href={`/challenges/new?from=${c.id}`} className="link flex min-h-11 items-center self-start text-[15px]">
                  Make your own copy
                </Link>
              )}
              <LeaveOrDelete id={c.id} owner={owner} bingo={c.kind === "bingo"} />
            </div>
          </aside>
        )}
      </div>

      {books && <ListBooks books={books} any={c.target === books.length ? null : c.target} shared={members.length > 1} />}
      {theme && <ThemeBooks challengeId={c.id} board={theme} reads={badge?.reads} judged={!badge && !c.rule} over={over} member={member} />}
    </div>
  );
}
