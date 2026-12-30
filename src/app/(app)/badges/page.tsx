import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { BADGES, badgesFor } from "@/domain/badges";
import { challengesFor } from "@/domain/challenges";
import { todayUtc } from "@/domain/dates";
import { BadgeArt } from "@/components/badge-art";
import { PageHead, Section } from "@/components/ui";
import { creatureName } from "@/lib/creature";
import { formatDate } from "@/lib/labels";
import { requireUser } from "@/server/auth";

export const metadata: Metadata = { title: "Badges" };

const when = (iso: string | undefined) => (iso && !iso.startsWith("0000") ? formatDate(iso) : null);

export default async function BadgesPage() {
  const user = await requireUser();
  const today = todayUtc();
  const [progress, mine] = await Promise.all([badgesFor(db, user.id), challengesFor(db, user.id)]);
  const earned = progress.filter((p) => p.tier > 0).length;
  const months = mine.filter((c) => c.kind === "theme" && c.theme).sort((a, b) => b.startsOn.localeCompare(a.startsOn));
  const byId = new Map(progress.map((p) => [p.id, p]));
  // Earned first, highest level first; the rest keep their order.
  const ordered = [...BADGES].sort((a, b) => byId.get(b.id)!.tier - byId.get(a.id)!.tier);

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-5">
        <Link href="/challenges" className="link flex min-h-11 items-center self-start text-[15px]">
          All challenges
        </Link>
        <PageHead title="Badges">A creature for each genre you read. It arrives with your first book, and grows when you reach five and again at fifteen.</PageHead>
      </div>

      <Section title="Genres" action={<span className="data">{earned} of {BADGES.length}</span>}>
        <ul className="drawer grid grid-cols-2 gap-x-4 gap-y-10 py-6 sm:grid-cols-3 sm:p-6 lg:grid-cols-4">
          {ordered.map((b) => {
            const p = byId.get(b.id)!;
            const since = when(p.tierDates.at(-1));
            return (
              <li key={b.id} className="flex flex-col items-center gap-2.5 text-center">
                <BadgeArt id={b.id} tier={p.tier} locked={p.tier === 0} size={144} />
                <span className="leading-tight font-semibold">{b.genre}</span>
                <span className="text-[15px] leading-snug text-ink-2">
                  {p.tier > 0 ? (
                    <>
                      {creatureName(b.id)}, level {p.tier}
                      <br />
                      {p.count} read, {p.nextAt ? `${p.nextAt - p.count} more to grow` : "fully grown"}
                      {since && (
                        <>
                          <br />
                          since {since}
                        </>
                      )}
                    </>
                  ) : (
                    "None read yet"
                  )}
                </span>
              </li>
            );
          })}
        </ul>
        <p className="max-w-2xl text-[15px] text-ink-2">Genres come from each book&apos;s details. If a book is missing from one, open the book and set its genres there.</p>
      </Section>

      {months.length > 0 && (
        <Section title="Monthly challenges" action={<span className="data">{months.filter((c) => c.progress.done >= c.progress.goal).length} done</span>}>
          <ul className="drawer grid grid-cols-2 gap-x-4 gap-y-8 py-6 sm:grid-cols-3 sm:p-6 lg:grid-cols-5">
            {months.map((c) => {
              const done = c.progress.done >= c.progress.goal;
              return (
                <li key={c.id}>
                  <Link href={`/challenges/${c.id}`} className="group flex flex-col items-center gap-2.5 text-center">
                    <BadgeArt id={c.theme!} tier={2} locked={!done} size={112} />
                    <span className="leading-tight font-semibold group-hover:underline">
                      {c.title.split(":")[0]} {c.startsOn.slice(0, 4)}
                    </span>
                    <span className="text-[15px] text-ink-2">{done ? "Done" : `${c.progress.done} of ${c.progress.goal}${c.endsOn < today ? ", ended" : ""}`}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Section>
      )}
    </div>
  );
}
