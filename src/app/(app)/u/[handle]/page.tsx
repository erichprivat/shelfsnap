import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { user as userTable } from "@/db/schema";
import { DomainError } from "@/domain/errors";
import { normaliseHandle, profileByHandle } from "@/domain/profile";
import { readingOf, relationTo } from "@/domain/friends";
import { FriendButton } from "@/components/friend-button";
import { formatDate } from "@/lib/labels";
import { BadgeArt } from "@/components/badge-art";
import { ReaderMoth } from "@/components/reader-moth";
import { mothCaption } from "@/domain/moths";
import { LinkButton, Section } from "@/components/ui";
import { requireUser } from "@/server/auth";

export async function generateMetadata({ params }: PageProps<"/u/[handle]">): Promise<Metadata> {
  const session = await requireUser();
  const found = await profileByHandle(db, (await params).handle, session.id).catch(() => null);
  return { title: found?.name ?? "Reader" };
}

const since = (ym: string) => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

/** A reader as others see them: their moth, a line about them, the genres they love and the badges they've earned. */
export default async function ReaderPage({ params }: PageProps<"/u/[handle]">) {
  const session = await requireUser();
  const { handle } = await params;
  const asked = decodeURIComponent(handle);
  const p = await profileByHandle(db, asked, session.id).catch((e) => {
    if (e instanceof DomainError) notFound();
    throw e;
  });
  // A handle they've since changed leads to the one they have now.
  if (p.handle !== normaliseHandle(asked)) redirect(`/u/${p.handle}`);
  const me = await db.query.user.findFirst({ where: eq(userTable.id, session.id), columns: { handle: true } });
  const mine = me?.handle === p.handle;
  const relation = await relationTo(db, session.id, p.userId);
  if (relation === "blocked") {
    return (
      <div className="flex flex-col items-start gap-4">
        <h1 className="display max-w-full text-[2.1rem] sm:text-[2.75rem]">You blocked {p.name}</h1>
        <p className="max-w-xl">Neither of you sees the other&apos;s profile, reading or lists. Unblocking doesn&apos;t make you friends again.</p>
        <FriendButton otherId={p.userId} relation={relation} name={p.name} />
      </div>
    );
  }
  // What they're reading is for their friends (and themselves) only.
  const reading = relation === "friends" || mine ? await readingOf(db, p.userId) : null;
  const books = (list: { workId: string; title: string; author: string | null; finishedAt?: string }[]) => (
    <ul className="flex flex-col gap-2">
      {list.map((b) => (
        <li key={b.workId} className="leading-snug">
          <Link href={`/book/${b.workId}`} className="font-semibold underline-offset-4 hover:underline">
            {b.title}
          </Link>
          <span className="block text-[15px] text-ink-2">{[b.author, b.finishedAt && `finished ${formatDate(b.finishedAt, { year: false })}`].filter(Boolean).join(", ")}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="flex flex-col gap-8">
      <section className="grid items-center gap-6 lg:grid-cols-[26rem_1fr] lg:gap-10">
        <div className="drawer flex flex-col items-center gap-3 p-5">
          <ReaderMoth moth={p.moth} className="max-w-72 lg:max-w-none" />
          <p className="tag">
            <b>{mine ? "Your moth" : `${p.name}'s moth`}</b>
            {p.moth.read === 0 ? "No books read yet." : mothCaption(p.moth)}
          </p>
        </div>
        <div className="flex min-w-0 flex-col items-start gap-3">
          <h1 className="display max-w-full text-[2.4rem] sm:text-[3.25rem]">{p.name}</h1>
          <p className="data break-all">
            @{p.handle}, here since {since(p.since)}
          </p>
          {p.bio && <p className="max-w-md text-[19px] leading-snug break-words">{p.bio}</p>}
          {p.genres.length > 0 && <p className="text-ink-2">Loves {new Intl.ListFormat("en").format(p.genres.map((g) => g.genre.toLowerCase()))}.</p>}
          <div className="pt-2">
            {mine ? (
              <LinkButton href="/profile" variant="line">
                Edit profile
              </LinkButton>
            ) : (
              <FriendButton otherId={p.userId} relation={relation} name={p.name} />
            )}
          </div>
        </div>
      </section>

      {reading && (reading.now.length > 0 || reading.finished.length > 0) && (
        <section className="grid gap-3 sm:grid-cols-2">
          <div className="drawer flex flex-col gap-3 p-5">
            <h2 className="display text-xl">Reading now</h2>
            {reading.now.length === 0 ? <p>Between books.</p> : books(reading.now)}
          </div>
          <div className="drawer flex flex-col gap-3 p-5">
            <h2 className="display text-xl">Just finished</h2>
            {reading.finished.length === 0 ? <p>Nothing lately.</p> : books(reading.finished)}
          </div>
          {mine && <p className="text-[15px] text-ink-2 sm:col-span-2">Only your friends see these two.</p>}
        </section>
      )}

      <Section
        title="Badges"
        action={
          mine && (
            <Link href="/badges" className="link">
              All your badges
            </Link>
          )
        }
      >
        {p.badges.length === 0 ? (
          <p>{mine ? "Your first book of a genre earns its badge." : "No badges yet."}</p>
        ) : (
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-6 lg:grid-cols-8">
            {p.badges.map((b) => (
              <li key={b.id} className="flex flex-col items-center gap-2 text-center text-[15px] leading-tight">
                <BadgeArt id={b.id} tier={b.tier} size={104} />
                <span className="font-semibold">{b.genre}</span>
                <span className="text-ink-2">Level {b.tier}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
