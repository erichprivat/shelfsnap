import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { user as userTable } from "@/db/schema";
import { DomainError } from "@/domain/errors";
import { profileByHandle } from "@/domain/profile";
import { BadgeArt } from "@/components/badge-art";
import { BookplateCard } from "@/components/reader-plate";
import { LinkButton } from "@/components/ui";
import { requireUser } from "@/server/auth";

export const metadata: Metadata = { title: "Reader" };

const since = (ym: string) => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

/** A reader as others see them: their bookplate, a line about them, the genres they love and the badges they've earned. */
export default async function ReaderPage({ params }: PageProps<"/u/[handle]">) {
  const session = await requireUser();
  const { handle } = await params;
  const p = await profileByHandle(db, decodeURIComponent(handle)).catch((e) => {
    if (e instanceof DomainError) notFound();
    throw e;
  });
  const me = await db.query.user.findFirst({ where: eq(userTable.id, session.id), columns: { handle: true } });
  const mine = me?.handle === p.handle;
  return (
    <div className="flex flex-col gap-10">
      <section className="flex flex-col gap-8 border-b border-rule pb-10 sm:flex-row sm:items-center">
        <BookplateCard plate={p.plate} name={p.name} handle={p.handle} />
        <div className="flex flex-col gap-3">
          <span className="label">Reading with Readmoth since {since(p.since)}</span>
          <h1 className="font-serif text-[2.4rem] leading-tight">{p.name}</h1>
          {p.bio && <p className="max-w-md font-serif text-lg text-ink-2 italic">{p.bio}</p>}
          {p.genres.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Genres they love">
              {p.genres.map((g) => (
                <li key={g.id} className="flex items-center gap-1.5 rounded-full border border-rule-strong py-0.5 pr-3 pl-0.5 text-[13px] text-ink-2">
                  <BadgeArt id={g.id} size={22} />
                  {g.genre}
                </li>
              ))}
            </ul>
          )}
          {mine && (
            <div className="flex flex-wrap gap-2">
              <LinkButton href="/profile" variant="line" size="sm">
                Edit your bookplate
              </LinkButton>
              <LinkButton href="/invite" variant="line" size="sm">
                Invite friends
              </LinkButton>
            </div>
          )}
        </div>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="border-b border-rule pb-2 font-serif text-2xl">Badges</h2>
        {p.badges.length === 0 ? (
          <p className="text-[15px] text-ink-2">{mine ? "Your first book of a genre earns its badge." : "No badges yet."}</p>
        ) : (
          <ul className="flex flex-wrap gap-5">
            {p.badges.map((b) => (
              <li key={b.id} className="flex w-24 flex-col items-center gap-1.5 text-center">
                <BadgeArt id={b.id} tier={b.tier} size={72} />
                <span className="text-[13px] leading-snug">{b.art}</span>
                <span className="text-xs text-ink-3">{b.tierName}</span>
              </li>
            ))}
          </ul>
        )}
        {mine && (
          <p className="text-sm text-ink-3">
            Others see your bookplate and badges, never your library.{" "}
            <Link href="/badges" className="underline underline-offset-4 hover:text-ink">
              All your badges
            </Link>
          </p>
        )}
      </section>
    </div>
  );
}
