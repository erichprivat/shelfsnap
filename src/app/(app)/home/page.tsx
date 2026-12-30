import type { Metadata } from "next";
import { and, eq, or } from "drizzle-orm";
import Link from "next/link";
import { Cover } from "@/components/cover";
import { ReaderMoth } from "@/components/reader-moth";
import { AddTabs } from "@/components/section-tabs";
import { LinkButton, ProgressBar, Section } from "@/components/ui";
import { db } from "@/db";
import { friendships, user as userTable } from "@/db/schema";
import { todayUtc } from "@/domain/dates";
import { friendsActivity, type FriendActivity } from "@/domain/friends";
import { homeFor, type Home } from "@/domain/home";
import { mothCaption, mothOf } from "@/domain/moths";
import { guideFor, showsGuide } from "@/domain/onboarding";
import type { MothSpec } from "@/lib/moth";
import { plural } from "@/lib/labels";
import { requireUser } from "@/server/auth";
import { KIND_LABEL, paceText, progressText } from "../challenges/parts";
import { FinishButton } from "./finish-button";
import { GettingStarted } from "./getting-started";
import { NeedRow } from "./need-row";

export const metadata: Metadata = { title: "Home" };

/** Where every session starts: the reader's moth, the book they're in, what's waiting, and how friends are doing. */
export default async function HomePage() {
  const user = await requireUser();
  const today = todayUtc();
  const [home, me, moth, activity, friendCount] = await Promise.all([
    homeFor(db, user.id, today),
    db.query.user.findFirst({ where: eq(userTable.id, user.id), columns: { createdAt: true, onboardedAt: true } }),
    mothOf(db, user.id),
    friendsActivity(db, user.id, today),
    db.$count(friendships, and(eq(friendships.status, "accepted"), or(eq(friendships.requesterId, user.id), eq(friendships.addresseeId, user.id)))),
  ]);
  const guide = me && showsGuide(me) ? await guideFor(db, user.id, today) : null;
  const fresh = home.tracked === 0;

  return (
    <div className="flex flex-col gap-10">
      <h1 className="sr-only">Home</h1>
      <div className="grid gap-3 lg:grid-cols-[1.15fr_1fr]">
        <MothDrawer moth={moth} home={home} />
        {fresh ? guide ? <GettingStarted guide={guide} /> : <BringBooks /> : <CurrentBook home={home} />}
      </div>
      {!fresh && guide && <GettingStarted guide={guide} />}
      {(home.needs.length > 0 || home.challenges.length > 0) && (
        <div className="grid items-start gap-3 lg:grid-cols-2">
          {home.needs.length > 0 && (
            <section className={`drawer flex flex-col gap-3 sm:p-5 ${home.challenges.length === 0 ? "lg:col-span-2" : ""}`}>
              <h2 className="display text-[1.4rem]">Waiting for you</h2>
              <ul className="flex flex-col gap-1">
                {home.needs.map((n) => (
                  <NeedRow key={n.kind} need={n} />
                ))}
              </ul>
            </section>
          )}
          {home.challenges.length > 0 && <Challenges home={home} today={today} wide={home.needs.length === 0} />}
        </div>
      )}
      {(!fresh || friendCount > 0) && <Friends activity={activity} friends={friendCount} today={today} />}
    </div>
  );
}

function MothDrawer({ moth, home }: { moth: MothSpec; home: Home }) {
  return (
    <section className="drawer flex flex-col items-center justify-between gap-4 p-5 sm:p-7" aria-label="Your moth">
      <Link href="/account" className="my-auto block w-full max-w-[34rem]" aria-label="Your moth. Open your page">
        <ReaderMoth moth={moth} />
      </Link>
      <p className="tag self-start">
        <b>Your moth</b>
        {mothCaption(moth)}
        {home.books > 0 && (
          <>
            <br />
            {plural(home.books, "book")} owned{home.counts.wantToRead > 0 && `, ${home.counts.wantToRead.toLocaleString("en")} you want to read`}.
          </>
        )}
      </p>
    </section>
  );
}

/** The book the reader is in, large; any others beside it. */
function CurrentBook({ home }: { home: Home }) {
  const [first, ...rest] = home.reading;
  if (!first) {
    return (
      <section className="drawer flex flex-col items-start justify-end gap-4 p-5 sm:p-7">
        <h2 className="display text-[2rem] sm:text-[2.6rem]">What are you reading next?</h2>
        <p className="max-w-md text-[17px]">
          {home.counts.wantToRead > 0 ? `${plural(home.counts.wantToRead, "book")} you want to read. Pick one and mark it Reading.` : "Open a book from your library and mark it Reading. It shows up here."}
        </p>
        <LinkButton href={home.counts.wantToRead > 0 ? "/library?show=want&view=covers" : "/library?view=covers"}>Pick a book</LinkButton>
      </section>
    );
  }
  return (
    <section className="drawer flex flex-col justify-between gap-6 p-5 sm:p-7">
      <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-5 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-7">
        <Link href={`/book/${first.workId}`} tabIndex={-1} aria-hidden>
          <Cover seed={first.workId} title={first.title} authors={first.author ? [first.author] : []} url={first.coverUrl} genre={first.genre} fill="part" />
        </Link>
        <div className="flex min-w-0 flex-col items-start gap-3">
          <p className="label">Reading now</p>
          <h2 className="display max-w-full text-[1.7rem] sm:text-[2.5rem]">
            <Link href={`/book/${first.workId}`} className="hover:underline">
              {first.title}
            </Link>
          </h2>
          {first.author && <p className="text-[17px]">{first.author}</p>}
          <FinishButton workId={first.workId} />
        </div>
      </div>
      {rest.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <h3 className="label">Also reading</h3>
          <ul className="flex flex-wrap gap-2.5">
            {rest.slice(0, 5).map((b) => (
              <li key={b.workId} className="w-16 sm:w-20">
                <Link href={`/book/${b.workId}`} aria-label={b.title} title={b.title} className="block hover:-translate-y-1">
                  <Cover seed={b.workId} title={b.title} authors={b.author ? [b.author] : []} url={b.coverUrl} genre={b.genre} fill="part" />
                </Link>
              </li>
            ))}
            {rest.length > 5 && (
              <li className="self-end">
                <Link href="/library?show=reading&view=covers" className="link text-[15px]">
                  {rest.length - 5} more
                </Link>
              </li>
            )}
          </ul>
        </div>
      )}
    </section>
  );
}

function Challenges({ home, today, wide }: { home: Home; today: string; wide: boolean }) {
  return (
    <section className={`drawer flex flex-col gap-4 sm:p-5 ${wide ? "lg:col-span-2" : ""}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="display text-[1.4rem]">Your challenges</h2>
        <Link href="/challenges" className="link text-[15px]">
          All challenges
        </Link>
      </div>
      <ul className="flex flex-col gap-5">
        {home.challenges.slice(0, 3).map((c) => (
          <li key={c.id}>
            <Link href={`/challenges/${c.id}`} className="group flex flex-col gap-1">
              <span className="font-semibold group-hover:underline">{c.title}</span>
              {c.title !== KIND_LABEL[c.kind] && <span className="sr-only">{KIND_LABEL[c.kind]}</span>}
              <ProgressBar done={c.progress.done} goal={c.progress.goal} label={c.title} />
              <span className="data flex flex-wrap justify-between gap-x-4">
                <span>{progressText(c.kind, c.progress)}</span>
                <span>{paceText(c, c.progress, today)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const ago = (on: string, today: string) => {
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${on}T00:00:00Z`)) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return new Date(`${on}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
};

/** Friends as their moths, each with the last thing they started or finished. */
function Friends({ activity, friends, today }: { activity: FriendActivity[]; friends: number; today: string }) {
  if (friends === 0) {
    return (
      <section className="drawer flex flex-col items-start gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <h2 className="display text-[1.4rem]">Read with friends</h2>
          <p>See what they&apos;re reading, share lists and do challenges together.</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <LinkButton href="/invite">Invite a friend</LinkButton>
          <LinkButton href="/friends" variant="line">
            Find by handle
          </LinkButton>
        </div>
      </section>
    );
  }
  const latest = [...new Map([...activity].reverse().map((a) => [a.reader.id, a])).values()].reverse();
  return (
    <Section
      title="Friends' moths"
      action={
        <Link href="/friends" className="link text-[15px]">
          All friends
        </Link>
      }
    >
      {latest.length === 0 ? (
        <p>Quiet lately. When a friend starts or finishes a book, it shows up here.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {latest.slice(0, 8).map((a) => (
            <li key={a.reader.id} className="drawer flex flex-col justify-between gap-3">
              {a.reader.handle ? (
                <Link href={`/u/${a.reader.handle}`} aria-label={a.reader.name}>
                  <ReaderMoth moth={a.reader.moth} />
                </Link>
              ) : (
                <ReaderMoth moth={a.reader.moth} />
              )}
              <p className="tag">
                <b>{a.reader.name}</b>
                {a.kind === "finished" ? "Finished" : "Started"}{" "}
                <Link href={`/book/${a.workId}`} className="underline underline-offset-2">
                  {a.title}
                </Link>{" "}
                {ago(a.on, today)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function BringBooks() {
  return (
    <section className="drawer flex flex-col items-start justify-end gap-4 p-5 sm:p-7">
      <h2 className="display text-[2rem] sm:text-[2.6rem]">Add your first books</h2>
      <p className="max-w-md text-[17px]">Photograph a shelf, look a book up, or import your history from Goodreads, StoryGraph or Kindle.</p>
      <AddTabs />
    </section>
  );
}
