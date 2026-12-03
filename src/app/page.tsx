import Link from "next/link";
import { redirect } from "next/navigation";
import { BadgeArt } from "@/components/badge-art";
import { DemoShelf } from "@/components/demo-shelf";
import { Wordmark } from "@/components/logo";
import { LinkButton } from "@/components/ui";
import { getSession } from "@/server/auth";
import { HOME } from "@/lib/next-path";
import { signupsAreInviteOnly } from "@/server/access";

const STEPS = [
  ["Snap", "Photograph a shelf. Readmoth reads every spine it can see, left to right, top shelf first."],
  ["Check", "Confident matches are ticked for you. Anything uncertain shows its best guesses — one tap to pick."],
  ["Shelve", "Books land in the room and shelf you chose, in the order they stand. Find any copy later in seconds."],
];

const PLAY = [
  ["Read your shelf", "A goal that only counts books you already owned when it started. No buying your way out of the pile."],
  ["Book bingo", "A card of prompts, from “written before 1700” to “a book you were given”. Pencil books in, stamp them when you finish, play with friends."],
  ["A challenge every month", "Readmoth sets one: two crime novels in April, two classics by the fire in December. Finish it and the month’s stamp is yours."],
  ["Badges worth collecting", "Every genre has one, drawn in the style of an art movement: Noir for crime, Ukiyo-e for the sea, Bauhaus for essays."],
];

const KEEP = [
  ["Reading lists", "Plans, gift ideas, the books you’d save in a fire. Each one shows how far through it you are, and shares with a link."],
  ["Lending", "Who has it, since when, and when it’s due back. A gentle nudge when it’s time to ask for it."],
  ["Notes", "A line you loved, a page to come back to, a thought before you forget it. On any book, read or not."],
];

const SHOWCASE = ["noir", "nouveau", "ukiyoe", "bauhaus", "deco", "popart"];

export default async function Home({ searchParams }: PageProps<"/">) {
  if (await getSession()) redirect(HOME);
  const deleted = (await searchParams).deleted === "1";
  const inviteOnly = signupsAreInviteOnly();
  return (
    <div className="grain min-h-dvh">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-6 sm:px-8">
        <Wordmark />
        <Link href="/sign-in" className="text-sm text-ink-2 underline-offset-4 hover:text-ink hover:underline">
          Sign in
        </Link>
      </header>

      {deleted && (
        <p role="status" className="mx-auto max-w-6xl px-4 text-sm text-ink-2 sm:px-8">
          Your account and everything in it has been deleted. Thanks for trying Readmoth.
        </p>
      )}
      <main className="mx-auto max-w-6xl px-4 sm:px-8">
        <section className="grid gap-12 pt-10 pb-20 lg:grid-cols-[1.05fr_1fr] lg:items-end lg:gap-16 lg:pt-20">
          <div className="flex flex-col gap-7">
            <span className="label">For people who own their books</span>
            <h1 className="font-serif text-[3.2rem] leading-[0.95] tracking-[-0.02em] text-balance sm:text-[4.6rem]">
              Your library, catalogued <em className="text-accent">in a&nbsp;snap.</em>
            </h1>
            <p className="max-w-md text-lg leading-relaxed text-ink-2">
              Photograph your shelves and Readmoth builds the catalogue: every book, which room it lives in, who borrowed it, and
              whether you&apos;ve actually read it. Then it gives you a reason to read the rest.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <LinkButton href="/sign-in" variant="accent" size="lg">
                {inviteOnly ? "Sign in" : "Start your library"}
              </LinkButton>
              <span className="max-w-xs text-sm text-ink-3">
                {inviteOnly
                  ? "Free during the private beta. You'll need an invite, or a friend's challenge link."
                  : "Free. Bring your Goodreads or StoryGraph history, and take it with you any time."}
              </span>
            </div>
          </div>
          <DemoShelf />
        </section>

        <section className="grid border-t border-rule sm:grid-cols-3">
          {STEPS.map(([title, body], i) => (
            <div key={title} className="flex flex-col gap-3 border-rule py-8 sm:border-l sm:px-8 sm:first:border-l-0 sm:first:pl-0">
              <span className="font-mono text-xs text-ink-3">0{i + 1}</span>
              <h2 className="font-serif text-2xl">{title}</h2>
              <p className="text-[15px] leading-relaxed text-ink-2">{body}</p>
            </div>
          ))}
        </section>

        <section className="grid gap-10 border-t border-rule py-16 lg:grid-cols-[1fr_1.4fr]">
          <h2 className="font-serif text-3xl leading-tight text-balance">Owning a book and reading it are two different things.</h2>
          <div className="grid gap-8 text-[15px] leading-relaxed text-ink-2 sm:grid-cols-2">
            <p>
              Reading apps lump them together, so your shelves turn into a to-do list. Readmoth keeps them apart: the copies you
              own, where each one stands, and a separate, honest record of what you&apos;ve read, abandoned or are halfway
              through.
            </p>
            <p>
              Which means questions like <span className="text-ink">“what do I own but haven&apos;t read?”</span>,{" "}
              <span className="text-ink">“who has my copy of Stoner?”</span> or{" "}
              <span className="text-ink">“what&apos;s on my wishlist that I don&apos;t own yet?”</span> each have an answer.
            </p>
          </div>
        </section>
        <section className="flex flex-col gap-10 border-t border-rule py-16">
          <div className="grid gap-8 lg:grid-cols-[1fr_1.4fr] lg:items-end">
            <div className="flex flex-col gap-3">
              <span className="label">Goals, bingo and badges</span>
              <h2 className="font-serif text-3xl leading-tight text-balance sm:text-4xl">A reason to read what you own.</h2>
              <p className="max-w-md text-[15px] leading-relaxed text-ink-2">
                Finish a book and Readmoth shows what it counted for: your yearly goal, a bingo square, this month&apos;s challenge, a new
                badge. Rate it and jot a line while it&apos;s fresh.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 lg:justify-end" aria-hidden>
              {SHOWCASE.map((id, i) => (
                <BadgeArt key={id} id={id} tier={(i % 3) + 1} size={72} />
              ))}
            </div>
          </div>
          <div className="grid gap-px overflow-hidden border border-rule bg-rule sm:grid-cols-2 lg:grid-cols-4">
            {PLAY.map(([title, body]) => (
              <div key={title} className="flex flex-col gap-2 bg-paper p-6">
                <h3 className="font-serif text-xl">{title}</h3>
                <p className="text-[15px] leading-relaxed text-ink-2">{body}</p>
              </div>
            ))}
          </div>
          <p className="text-[15px] text-ink-2">
            Challenges work with friends: send a link, they join, and you see each other&apos;s progress.{" "}
            {inviteOnly && "During the beta, a friend's challenge link is also how new readers get in."}
          </p>
        </section>

        <section className="grid gap-8 border-t border-rule py-16 sm:grid-cols-3">
          {KEEP.map(([title, body]) => (
            <div key={title} className="flex flex-col gap-2">
              <h2 className="font-serif text-2xl">{title}</h2>
              <p className="text-[15px] leading-relaxed text-ink-2">{body}</p>
            </div>
          ))}
        </section>

        <section className="flex flex-col items-start gap-5 border-t border-rule py-16 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-2">
            <h2 className="font-serif text-3xl leading-tight">Start with one shelf.</h2>
            <p className="max-w-lg text-[15px] text-ink-2">
              Or import your Goodreads or StoryGraph history, ratings and dates included. Your library exports any time, in a format
              other apps read.
            </p>
          </div>
          <LinkButton href="/sign-in" variant="accent" size="lg">
            {inviteOnly ? "Sign in" : "Start your library"}
          </LinkButton>
        </section>
      </main>

      <footer className="mx-auto flex max-w-6xl justify-between border-t border-rule px-4 py-8 text-xs text-ink-3 sm:px-8">
        <span>Readmoth</span>
        <span className="flex gap-4">
          <Link href="/privacy" className="hover:text-ink">
            Privacy
          </Link>
          <span>Book details from Open Library and Google Books</span>
        </span>
      </footer>
    </div>
  );
}
