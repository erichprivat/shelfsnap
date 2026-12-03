import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { BADGES, badgesFor, TIERS } from "@/domain/badges";
import { challengesFor } from "@/domain/challenges";
import { todayUtc } from "@/domain/dates";
import { BadgeArt } from "@/components/badge-art";
import { PageHead } from "@/components/ui";
import { formatDate, plural } from "@/lib/labels";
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
  // Earned first, highest tier first; the rest keep their order.
  const ordered = [...BADGES].sort((a, b) => byId.get(b.id)!.tier - byId.get(a.id)!.tier);

  return (
    <div className="flex flex-col gap-12">
      <Link href="/challenges" className="text-sm text-ink-3 hover:text-ink">
        ← Challenges
      </Link>
      <PageHead eyebrow="Goals & challenges" title="Badges">
        One for every genre, each drawn in the style of an art movement. Your first book of a genre earns the sketch; five make it a study, fifteen a masterpiece.
      </PageHead>

      {months.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="flex items-baseline justify-between border-b border-rule pb-2">
            <span className="font-serif text-2xl">Monthly stamps</span>
            <span className="label num">{months.filter((c) => c.progress.done >= c.progress.goal).length} collected</span>
          </h2>
          <ul className="flex flex-wrap gap-6">
            {months.map((c) => {
              const done = c.progress.done >= c.progress.goal;
              const running = c.endsOn >= today;
              return (
                <li key={c.id}>
                  <Link href={`/challenges/${c.id}`} className="group flex w-28 flex-col items-center gap-2 text-center">
                    <BadgeArt id={c.theme!} tier={done ? 3 : 1} locked={!done} size={88} />
                    <span className="text-[13px] leading-snug group-hover:underline">
                      {c.title.split(":")[0]} {c.startsOn.slice(0, 4)}
                    </span>
                    <span className="text-xs text-ink-3">{done ? "Collected" : running ? `${c.progress.done} of ${c.progress.goal}` : "Missed"}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-4">
        <h2 className="flex items-baseline justify-between border-b border-rule pb-2">
          <span className="font-serif text-2xl">Genres</span>
          <span className="label num">
            {earned} of {BADGES.length} earned
          </span>
        </h2>
        <ul className="grid gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {ordered.map((b) => {
            const p = byId.get(b.id)!;
            const tierName = p.tier ? TIERS[p.tier - 1]!.name : null;
            return (
              <li key={b.id} className="flex items-start gap-4">
                <BadgeArt id={b.id} tier={p.tier} locked={p.tier === 0} size={92} />
                <div className="flex min-w-0 flex-col gap-1 pt-1">
                  <span className="label">{b.art}</span>
                  <span className="font-serif text-xl leading-tight">{b.genre}</span>
                  <span className="text-sm text-ink-2">
                    {tierName ? (
                      <>
                        <span className="font-medium text-ink">{tierName}</span> · {plural(p.count, "book")}
                        {when(p.tierDates.at(-1)) && <span className="text-ink-3"> · {when(p.tierDates.at(-1))}</span>}
                      </>
                    ) : (
                      "Not yet"
                    )}
                  </span>
                  <span className="text-xs text-ink-2">
                    {p.nextAt ? `${plural(p.nextAt - p.count, "more book")} for the ${TIERS.find((t) => t.books === p.nextAt)!.name.toLowerCase()}.` : "Top tier reached."}
                  </span>
                  <span className="text-xs text-ink-3 italic">{b.blurb}</span>
                </div>
              </li>
            );
          })}
        </ul>
        <p className="text-sm text-ink-3">
          Genres come from each book&apos;s details. If a book you&apos;ve read doesn&apos;t count where it should, its details may be thin; monthly challenges let you count it yourself.
        </p>
      </section>
    </div>
  );
}

