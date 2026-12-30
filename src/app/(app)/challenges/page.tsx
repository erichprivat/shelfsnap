import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { todayUtc } from "@/domain/dates";
import { BADGES, badgesFor } from "@/domain/badges";
import { challengesFor, featuredFor, justEnded, type ChallengeCard } from "@/domain/challenges";
import { BadgeArt } from "@/components/badge-art";
import { LinkButton, PageHead, ProgressBar, Section } from "@/components/ui";
import { plural } from "@/lib/labels";
import { requireUser } from "@/server/auth";
import { JoinFeatured } from "./join-button";
import { KIND_LABEL, paceText, progressText } from "./parts";

export const metadata: Metadata = { title: "Challenges" };

export default async function ChallengesPage() {
  const user = await requireUser();
  const today = todayUtc();
  const [mine, featured, badges] = await Promise.all([challengesFor(db, user.id), featuredFor(db, user.id, today), badgesFor(db, user.id)]);
  const genreOf = new Map(BADGES.map((b) => [b.id, b.genre]));
  const earned = badges.filter((b) => b.tier > 0).sort((a, b) => b.tier - a.tier || b.count - a.count);
  const running = mine.filter((c) => c.startsOn <= today && c.endsOn >= today);
  const upcoming = mine.filter((c) => c.startsOn > today);
  const fresh = mine.filter((c) => justEnded(c, today)).reverse();
  const past = mine.filter((c) => c.endsOn < today && !justEnded(c, today)).reverse();
  // This month's challenge leads: it's the one that changes.
  const toJoin = featured.filter((c) => !c.joined).sort((a, b) => Number(b.kind === "theme") - Number(a.kind === "theme"));

  return (
    <div className="flex flex-col gap-10">
      <PageHead title="Challenges" actions={<LinkButton href="/challenges/new">New challenge</LinkButton>}>
        Set a reading goal, play book bingo, or read your way through a list or a theme. Invite friends with a link.
      </PageHead>

      {fresh.length > 0 && (
        <Section title="How it went">
          <ul className="grid gap-3 md:grid-cols-2">
            {fresh.map((c) => (
              <Result key={c.id} c={c} />
            ))}
          </ul>
          <p className="text-[15px] text-ink-2">Finished a book before the end and not marked it yet? Mark it Read with the day you finished, and it still counts.</p>
        </Section>
      )}

      <Section title="Your challenges">
        {running.length + upcoming.length === 0 ? (
          <p className="text-[17px]">
            {toJoin.length > 0 ? "You're not in a challenge right now. Join one below, or " : "You're not in a challenge right now. You can "}
            <Link href="/challenges/new" className="link">
              start your own
            </Link>
            .
          </p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {[...running, ...upcoming].map((c) => (
              <Tile key={c.id} c={c} today={today} />
            ))}
          </ul>
        )}
      </Section>

      {toJoin.length > 0 && (
        <Section title="Join a challenge">
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {toJoin.map((c) => (
              <li key={c.id} className="drawer flex flex-col justify-between gap-5">
                <div className="flex flex-col gap-2">
                  {c.kind === "theme" && c.theme && <BadgeArt id={c.theme} tier={2} size={96} />}
                  <Link href={`/challenges/${c.id}`} className="display text-[1.3rem] hover:underline">
                    {c.title}
                  </Link>
                  <span className="text-[15px] text-ink-2">{c.members ? `${plural(c.members, "reader")} in it` : "Nobody in it yet"}</span>
                </div>
                <JoinFeatured id={c.id} title={c.title} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section
        title="Badges"
        action={
          <Link href="/badges" className="link text-[15px]">
            All {BADGES.length} badges
          </Link>
        }
      >
        <div className="drawer">
          {earned.length === 0 ? (
            <p className="flex items-center gap-4 text-[17px]">
              <BadgeArt id="noir" locked size={72} />
              Finish your first book of a genre to get its badge.
            </p>
          ) : (
            <ul className="flex flex-wrap gap-x-5 gap-y-4">
              {earned.slice(0, 8).map((b) => (
                <li key={b.id} className="flex w-24 flex-col items-center gap-1.5 text-center text-sm leading-tight">
                  <BadgeArt id={b.id} tier={b.tier} size={88} />
                  <span className="font-semibold">{genreOf.get(b.id)}</span>
                  <span className="text-ink-2">Level {b.tier}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Section>

      {past.length > 0 && (
        <Section title="Finished">
          <ul className="grid gap-3 md:grid-cols-2">
            {past.map((c) => (
              <Tile key={c.id} c={c} today={today} />
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

function Tile({ c, today }: { c: ChallengeCard; today: string }) {
  return (
    <li>
      <Link href={`/challenges/${c.id}`} className="drawer group flex h-full flex-col gap-4 sm:p-5">
        <span className="flex items-start gap-3">
          {c.kind === "theme" && c.theme && <BadgeArt id={c.theme} tier={2} locked={c.progress.done < c.progress.goal} size={64} />}
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="display text-[1.4rem] group-hover:underline">{c.title}</span>
            <span className="text-[15px] text-ink-2">
              {KIND_LABEL[c.kind]}
              {c.members > 1 && `, ${plural(c.members, "reader")}`}
            </span>
          </span>
        </span>
        <span className="mt-auto flex flex-col gap-1">
          <ProgressBar done={c.progress.done} goal={c.progress.goal} label={c.title} />
          <span className="data flex max-w-xl flex-wrap justify-between gap-x-4">
            <span>{progressText(c.kind, c.progress)}</span>
            <span>{paceText(c, c.progress, today)}</span>
          </span>
        </span>
      </Link>
    </li>
  );
}

/** A challenge that has just ended, by its result. */
function Result({ c }: { c: ChallengeCard }) {
  const reached = c.progress.done >= c.progress.goal;
  return (
    <li>
      <Link href={`/challenges/${c.id}`} className="drawer group flex h-full flex-col gap-4 sm:p-5">
        <span className="flex items-end gap-3">
          <span className="display num text-[3.5rem]">{c.progress.done}</span>
          <span className="pb-1.5 text-[17px] leading-tight">
            of {plural(c.progress.goal, c.kind === "bingo" ? "square" : "book")}
            {c.kind === "bingo" && c.progress.lines > 0 && `, ${plural(c.progress.lines, "line")}`}
            <br />
            {reached ? "You made it." : "That's where it ended."}
          </span>
        </span>
        <span className="flex flex-col gap-1">
          <span className="font-semibold group-hover:underline">{c.title}</span>
          <ProgressBar done={c.progress.done} goal={c.progress.goal} label={c.title} />
        </span>
      </Link>
    </li>
  );
}
