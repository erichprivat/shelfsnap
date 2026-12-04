import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { db } from "@/db";
import { todayUtc } from "@/domain/dates";
import { homeFor, type Home, type NeedsYou } from "@/domain/home";
import { guideFor, showsGuide } from "@/domain/onboarding";
import { friendsActivity, type FriendActivity } from "@/domain/friends";
import { friendships } from "@/db/schema";
import { and, or } from "drizzle-orm";
import { ReaderPlate } from "@/components/reader-plate";
import { eq } from "drizzle-orm";
import { user as userTable } from "@/db/schema";
import { Cover } from "@/components/cover";
import { LinkButton } from "@/components/ui";
import { plural } from "@/lib/labels";
import { requireUser } from "@/server/auth";
import { KIND_LABEL, paceText, ProgressBar, progressText } from "../challenges/parts";
import { GettingStarted } from "./getting-started";

export const metadata: Metadata = { title: "Home" };

const firstName = (name: string | null | undefined) => (name && !name.includes("@") ? name.trim().split(/\s+/)[0] : null);

/** Where every session starts: what needs the reader now, what they're reading, how their goals stand, and a door per job. */
export default async function HomePage() {
  const user = await requireUser();
  const today = todayUtc();
  const [home, me] = await Promise.all([homeFor(db, user.id, today), db.query.user.findFirst({ where: eq(userTable.id, user.id), columns: { createdAt: true, onboardedAt: true } })]);
  const guide = me && showsGuide(me) ? await guideFor(db, user.id, today) : null;
  const [activity, friendCount] = await Promise.all([
    friendsActivity(db, user.id, today),
    db.$count(friendships, and(eq(friendships.status, "accepted"), or(eq(friendships.requesterId, user.id), eq(friendships.addresseeId, user.id)))),
  ]);
  const name = firstName(user.name);
  const fresh = home.books === 0 && home.reading.length === 0;

  return (
    <div className="flex flex-col gap-12">
      <header className="flex flex-col gap-2 border-b border-rule pb-6">
        <h1 className="font-serif text-[2.4rem] leading-[1.05] tracking-[-0.01em] sm:text-[3rem]">{name ? `Hello, ${name}.` : "Hello."}</h1>
        <p className="text-[15px] text-ink-2">{summary(home, fresh)}</p>
      </header>

      {fresh && home.challenges.length > 0 && <InvitedStart home={home} today={today} />}
      {guide && <GettingStarted guide={guide} />}
      {fresh && !guide && <BringBooks first={home.challenges.length === 0} />}

      {!fresh && (
        <>
          <NeedsSection needs={home.needs} />
          {home.reading.length > 0 && <ReadingNow home={home} />}
          <FriendsStrip activity={activity} friends={friendCount} today={today} />
          {home.challenges.length > 0 && <Challenges home={home} today={today} />}
        </>
      )}

      <Doors home={home} />
    </div>
  );
}

function summary(home: Home, fresh: boolean) {
  if (fresh && home.challenges.length > 0) return "You're in a challenge. Add a few books you've read this year and they'll count straight away.";
  if (fresh) return "Your library starts here. Bring your books in whichever way is quickest.";
  const parts = [plural(home.books, "book") + " on your shelves"];
  if (home.reading.length) parts.push(`${home.reading.length} on the go`);
  if (home.counts.wantToRead) parts.push(`${home.counts.wantToRead} waiting to be read`);
  return parts.join(" · ") + ".";
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-4 border-b border-rule pb-2">
        <h2 className="font-serif text-2xl">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const NEED_TONE: Record<NeedsYou["kind"], string> = {
  overdue: "border-l-accent",
  due: "border-l-ochre",
  list: "border-l-ochre",
  shared: "border-l-moss",
  friend: "border-l-moss",
  rate: "border-l-moss",
  bingo: "border-l-moss",
  unshelved: "border-l-ochre",
  behind: "border-l-ochre",
};

function NeedsSection({ needs }: { needs: NeedsYou[] }) {
  if (needs.length === 0) {
    return <p className="text-[15px] text-ink-2">All caught up. Nothing needs you right now.</p>;
  }
  return (
    <Section title="Needs you">
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {needs.map((n) => (
          <li key={n.kind}>
            <Link href={n.href} className={`group flex h-full flex-col gap-1.5 rounded-[3px] border border-l-[3px] border-rule bg-paper-raised p-4 transition-colors hover:border-rule-strong ${NEED_TONE[n.kind]}`}>
              <span className="font-serif text-lg leading-snug">{n.title}</span>
              <span className="text-sm text-ink-2">{n.body}</span>
              <span className="mt-auto pt-2 text-sm font-medium text-accent group-hover:underline">{n.cta} →</span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function ReadingNow({ home }: { home: Home }) {
  return (
    <Section
      title="Reading now"
      action={
        <Link href="/library?view=board" className="text-sm text-ink-3 hover:text-ink">
          Finished one? Move it on the board →
        </Link>
      }
    >
      <ul className="grid grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-4 lg:grid-cols-6">
        {home.reading.slice(0, 6).map((b) => (
          <li key={b.workId}>
            <Link href={`/book/${b.workId}`} className="group flex flex-col gap-2">
              <Cover seed={b.workId} title={b.title} authors={b.author ? [b.author] : []} url={b.coverUrl} className="transition-transform duration-200 group-hover:-translate-y-1" />
              <span className="line-clamp-2 font-serif text-[15px] leading-snug">{b.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

const ago = (on: string, today: string) => {
  const days = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${on}T00:00:00Z`)) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return new Date(`${on}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
};

/** What friends started and finished lately; without friends, a nudge to bring some in. */
function FriendsStrip({ activity, friends, today }: { activity: FriendActivity[]; friends: number; today: string }) {
  if (friends === 0) {
    return (
      <section className="flex flex-col gap-3 rounded-[4px] border border-dashed border-rule-strong p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <span className="font-serif text-xl">Reading is better with friends</span>
          <span className="text-sm text-ink-2">See what they&apos;re reading, share lists, and play challenges together.</span>
        </div>
        <div className="flex shrink-0 gap-2">
          <LinkButton href="/invite" variant="accent" size="sm">
            Invite a friend
          </LinkButton>
          <LinkButton href="/friends" variant="line" size="sm">
            Find by handle
          </LinkButton>
        </div>
      </section>
    );
  }
  return (
    <Section
      title="Friends"
      action={
        <Link href="/friends" className="text-sm text-ink-3 hover:text-ink">
          All friends →
        </Link>
      }
    >
      {activity.length === 0 ? (
        <p className="text-[15px] text-ink-2">Quiet lately. When friends start or finish a book, it shows up here.</p>
      ) : (
        <ul className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0">
          {activity.map((a) => (
            <li key={`${a.reader.id}:${a.workId}`} className="w-60 shrink-0 snap-start">
              <div className="flex h-full gap-3 rounded-[3px] border border-rule bg-paper-raised p-3">
                <Link href={`/book/${a.workId}`} className="w-12 shrink-0">
                  <Cover seed={a.workId} title={a.title} authors={a.author ? [a.author] : []} url={a.coverUrl} size="sm" />
                </Link>
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="flex items-center gap-1.5 text-[13px] text-ink-2">
                    <ReaderPlate plate={a.reader.plate} size={18} />
                    {a.reader.handle ? (
                      <Link href={`/u/${a.reader.handle}`} className="truncate hover:text-ink hover:underline">
                        {a.reader.name}
                      </Link>
                    ) : (
                      <span className="truncate">{a.reader.name}</span>
                    )}
                  </span>
                  <span className="text-xs text-ink-3">
                    <span className={a.kind === "finished" ? "font-medium text-moss" : "text-ink-2"}>{a.kind === "finished" ? "Finished" : "Started"}</span> · {ago(a.on, today)}
                  </span>
                  <Link href={`/book/${a.workId}`} className="line-clamp-2 font-serif text-[15px] leading-snug hover:underline">
                    {a.title}
                  </Link>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function Challenges({ home, today }: { home: Home; today: string }) {
  return (
    <Section
      title="Your challenges"
      action={
        <Link href="/challenges" className="text-sm text-ink-3 hover:text-ink">
          All challenges →
        </Link>
      }
    >
      <ul className="grid gap-3 sm:grid-cols-2">
        {home.challenges.slice(0, 2).map((c) => (
          <li key={c.id}>
            <Link href={`/challenges/${c.id}`} className="group flex h-full flex-col gap-3 rounded-[3px] border border-rule bg-paper-raised p-4 hover:border-rule-strong">
              <span className="flex flex-col">
                <span className="label">{KIND_LABEL[c.kind]}</span>
                <span className="font-serif text-lg group-hover:underline">{c.title}</span>
              </span>
              <ProgressBar done={c.progress.done} goal={c.progress.goal} />
              <span className="flex flex-wrap justify-between gap-2 text-sm">
                <span className="num">{progressText(c.kind, c.progress)}</span>
                <span className="text-ink-3">{paceText(c, c.progress, today)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** An invited friend lands here with no books: show them the challenge they came for, not an empty shelf. */
function InvitedStart({ home, today }: { home: Home; today: string }) {
  const c = home.challenges[0]!;
  return (
    <Link href={`/challenges/${c.id}`} className="group flex flex-col gap-3 rounded-[3px] border border-l-[3px] border-rule border-l-accent bg-paper-raised p-5 hover:border-rule-strong sm:max-w-xl">
      <span className="label">You&apos;re in · {KIND_LABEL[c.kind]}</span>
      <span className="font-serif text-2xl group-hover:underline">{c.title}</span>
      <ProgressBar done={c.progress.done} goal={c.progress.goal} />
      <span className="flex flex-wrap justify-between gap-2 text-sm">
        <span className="num">{progressText(c.kind, c.progress)}</span>
        <span className="text-ink-3">{paceText(c, c.progress, today)}</span>
      </span>
      <span className="text-sm font-medium text-accent">Open the challenge →</span>
    </Link>
  );
}

function BringBooks({ first }: { first: boolean }) {
  const ways = [
    { href: "/snap", title: "Snap a shelf", body: "Photograph a bookshelf. Readmoth reads the spines and you confirm.", cta: "Open the camera", accent: true },
    { href: "/import", title: "Import your history", body: "Bring your Goodreads or StoryGraph export: ratings, dates and all.", cta: "Upload a CSV" },
    { href: "/add", title: "Find a book", body: "Search by title or author, or scan the barcode on the back.", cta: "Search" },
  ];
  return (
    <Section title={first ? "Bring your books" : "Add the books you've read"}>
      <ol className="grid gap-px overflow-hidden border border-rule bg-rule sm:grid-cols-3">
        {ways.map((w) => (
          <li key={w.href} className="flex flex-col gap-3 bg-paper p-5">
            <h3 className="font-serif text-xl">{w.title}</h3>
            <p className="flex-1 text-sm leading-relaxed text-ink-2">{w.body}</p>
            <LinkButton href={w.href} variant={w.accent ? "accent" : "line"} size="sm" className="self-start">
              {w.cta}
            </LinkButton>
          </li>
        ))}
      </ol>
    </Section>
  );
}

/** One door per job, from the reader's own jobs-to-be-done. */
function Doors({ home }: { home: Home }) {
  const doors = [
    { href: "/snap", title: "Add books", body: "Snap a shelf, scan a barcode, search or import.", links: [["/snap", "Snap"], ["/add", "Scan or search"], ["/import", "Import"]] },
    { href: "/library", title: "My library", body: home.books ? `${plural(home.books, "book")}, by shelf, cover or board.` : "Every book you own, by room and shelf.", links: [["/library", "Shelves"], ["/library?view=board", "Board"], ["/places", "Rooms"]] },
    { href: "/library?show=wishlist", title: "Wishlist", body: home.counts.wishlist ? `${plural(home.counts.wishlist, "book")} you want but don't own.` : "Books you want but don't own yet.", links: [] },
    { href: "/lists", title: "Reading lists", body: "Plans, gift ideas and lists to share.", links: [] },
    { href: "/challenges", title: "Challenges", body: "Reading goals and book bingo, with friends.", links: [] },
  ] as const;
  return (
    <Section title="Everything else">
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {doors.map((d) => (
          <li key={d.title} className="flex flex-col gap-2 rounded-[3px] border border-rule p-4">
            <Link href={d.href} className="font-serif text-lg hover:underline">
              {d.title}
            </Link>
            <p className="text-sm text-ink-2">{d.body}</p>
            {d.links.length > 0 && (
              <p className="mt-auto flex flex-wrap gap-x-3 gap-y-1 pt-1 text-[13px]">
                {d.links.map(([href, label]) => (
                  <Link key={href} href={href} className="text-ink-3 underline-offset-4 hover:text-ink hover:underline">
                    {label}
                  </Link>
                ))}
              </p>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
}
