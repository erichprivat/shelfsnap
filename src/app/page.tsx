import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { DemoShelf } from "@/components/demo-shelf";
import { Wordmark } from "@/components/logo";
import { ReaderMoth } from "@/components/reader-moth";
import { Spine } from "@/components/spine";
import { LinkButton, ProgressBar } from "@/components/ui";
import type { ReadingStatus } from "@/db/schema";
import type { MothSpec } from "@/lib/moth";
import { HOME } from "@/lib/next-path";
import { signupsAreInviteOnly } from "@/server/access";
import { getSession } from "@/server/auth";

const HERO: MothSpec = { genres: { lit: 74, fan: 38, his: 22, cla: 18, sci: 12 }, lead: "lit", languages: 3, read: 164, seed: 11 };

const GROWTH: { moth: MothSpec; title: string; text: string }[] = [
  { moth: { genres: {}, lead: null, languages: 1, read: 0, seed: 4 }, title: "No books yet", text: "The wings are blank." },
  { moth: { genres: { cri: 9, non: 7, sci: 4 }, lead: "cri", languages: 1, read: 20, seed: 4 }, title: "20 books", text: "Mostly crime, some non-fiction." },
  { moth: { genres: { fan: 92, sci: 48, cla: 34, non: 26 }, lead: "fan", languages: 2, read: 200, seed: 4 }, title: "200 books", text: "Mostly fantasy, in two languages." },
];

const HOW = [
  ["Photograph a shelf", "Readmoth reads the spines, left to right, and looks each book up."],
  ["Check what it found", "Sure matches are ticked for you. For the rest, pick the right book from a short list."],
  ["Find any book later", "Every book has a room and a shelf, in the order they stand. If you lend one, Readmoth remembers who has it."],
];

const STATES: { status: ReadingStatus; title: string; text: string; spines: [string, string, number, "lit" | "fan" | "his" | "cla" | "sci"][] }[] = [
  { status: "want_to_read", title: "Owned, not read", text: "Blank until you read it.", spines: [["The Waves", "Virginia Woolf", 228, "lit"], ["Dracula", "Bram Stoker", 418, "cla"], ["Kindred", "Octavia E. Butler", 287, "sci"]] },
  { status: "reading", title: "Reading now", text: "Partly coloured in.", spines: [["Middlemarch", "George Eliot", 880, "cla"], ["Circe", "Madeline Miller", 393, "fan"]] },
  { status: "read", title: "Read", text: "In the colour of its genre.", spines: [["Emma", "Jane Austen", 474, "cla"], ["Wolf Hall", "Hilary Mantel", 653, "his"], ["Solaris", "Stanislaw Lem", 214, "sci"], ["The Hobbit", "J. R. R. Tolkien", 310, "fan"]] },
];

const CHALLENGES = [
  ["Read your shelf", "Only books you already owned count, so you can't buy your way to the end."],
  ["Book bingo", "A card of prompts, such as a book you were given or one from before 1900. Fill it alone or with friends."],
  ["Monthly challenge", "Two books on a theme, a new one each month."],
];

const Heading = ({ children }: { children: ReactNode }) => <h2 className="display text-[2rem] sm:text-[2.75rem]">{children}</h2>;

export default async function LandingPage({ searchParams }: PageProps<"/">) {
  if (await getSession()) redirect(HOME);
  const deleted = (await searchParams).deleted === "1";
  const inviteOnly = signupsAreInviteOnly();
  const start = (
    <LinkButton href="/sign-in" size="lg">
      {inviteOnly ? "Sign in" : "Start your library"}
    </LinkButton>
  );
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <Wordmark className="text-[1.4rem] sm:text-[1.7rem]" />
        <Link href="/sign-in" className="link py-2.5">
          Sign in
        </Link>
      </header>

      {deleted && (
        <p role="status" className="mx-auto max-w-7xl px-4 pb-4 sm:px-6">
          Your account and everything in it has been deleted. Thanks for trying Readmoth.
        </p>
      )}

      <main className="mx-auto flex max-w-7xl flex-col gap-20 px-4 pb-20 sm:gap-28 sm:px-6">
        <section className="flex flex-col gap-3">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-8 pb-3 lg:grid-cols-[repeat(2,minmax(0,1fr))] lg:gap-6">
            <div className="flex flex-col items-start justify-center gap-6 pt-4 lg:pt-0">
              <h1 className="display text-[2.7rem] sm:text-[4rem] xl:text-[4.6rem]">A collection of books, and the moth it makes.</h1>
              <p className="max-w-lg text-lg sm:text-xl">Photograph your shelves and Readmoth lists every book you own. As you read them, they colour a moth that is only yours.</p>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                {start}
                <p className="max-w-xs text-[15px]">{inviteOnly ? "Free during the beta. New readers need an invite or a friend's challenge link." : "Free. You can bring your Goodreads or StoryGraph history."}</p>
              </div>
            </div>
            <figure className="drawer flex flex-col gap-4 p-5 sm:p-8">
              <ReaderMoth moth={HERO} title="A moth with banded, many-coloured wings" />
              <figcaption className="tag">
                <b>164 books read</b>
                Mostly literary, in 3 languages.
              </figcaption>
            </figure>
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-14 lg:grid-cols-[repeat(2,minmax(0,1fr))] lg:gap-6">
            <DemoShelf />
            <div className="flex flex-col justify-center gap-6 lg:pl-4">
              <Heading>How it works</Heading>
              {HOW.map(([title, text]) => (
                <div key={title}>
                  <h3 className="display text-[1.4rem]">{title}</h3>
                  <p className="mt-1 text-[17px]">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="flex flex-col gap-8">
          <div className="flex max-w-2xl flex-col gap-3">
            <Heading>Your moth grows as you read</Heading>
            <p className="text-lg">The genre you read most shapes the wings. The others add bands of colour, and each language adds a pair of eyes.</p>
          </div>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-3">
            {GROWTH.map((g) => (
              <li key={g.title} className="drawer flex flex-col justify-between gap-4 sm:p-6">
                <ReaderMoth moth={g.moth} className="mx-auto my-auto max-w-72 sm:max-w-none" />
                <p className="tag">
                  <b>{g.title}</b>
                  {g.text}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-col gap-8">
          <div className="flex max-w-2xl flex-col gap-3">
            <Heading>Owning a book isn&apos;t reading it</Heading>
            <p className="text-lg">Readmoth keeps the two apart, so you can see what&apos;s on your shelves that you haven&apos;t read yet, and what you&apos;ve read but don&apos;t own.</p>
          </div>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-3">
            {STATES.map((s) => (
              <li key={s.title} className="drawer flex flex-col justify-end gap-4 sm:p-6">
                <div className="flex items-end gap-1 overflow-hidden" aria-hidden>
                  {s.spines.map(([title, author, pages, genre]) => (
                    <Spine key={title} seed={title} title={title} authors={[author]} pageCount={pages} genre={genre} status={s.status} />
                  ))}
                </div>
                <p className="tag">
                  <b>{s.title}</b>
                  {s.text}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-2 lg:gap-12">
          <div className="flex flex-col gap-6">
            <Heading>Challenges, alone or with friends</Heading>
            <p className="text-lg">Finish a book and it counts by itself. Send friends a link and you see each other&apos;s progress.</p>
            <dl className="flex flex-col gap-5">
              {CHALLENGES.map(([title, text]) => (
                <div key={title}>
                  <dt className="display text-[1.4rem]">{title}</dt>
                  <dd className="mt-1 text-[17px]">{text}</dd>
                </div>
              ))}
            </dl>
          </div>
          <figure className="drawer flex flex-col justify-center gap-7 p-5 sm:p-8" aria-label="An example: three friends in one challenge">
            <figcaption className="display text-[1.4rem]">Read 24 books in 2027</figcaption>
            {(
              [
                ["Ines", 17, HERO],
                ["Tom", 11, GROWTH[1]!.moth],
                ["Noor", 6, GROWTH[2]!.moth],
              ] as const
            ).map(([name, done, moth]) => (
              <div key={name} className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-4">
                <ReaderMoth moth={moth} />
                <div>
                  <p className="flex justify-between gap-4">
                    <span className="font-semibold">{name}</span>
                    <span className="data">{done} of 24 books</span>
                  </p>
                  <ProgressBar done={done} goal={24} label={`${name}'s progress`} />
                </div>
              </div>
            ))}
          </figure>
        </section>

        <section className="drawer flex flex-col items-start gap-6 p-6 sm:p-10 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex max-w-2xl flex-col gap-3">
            <Heading>Start with one shelf</Heading>
            <p className="text-lg">Or import what you have from Goodreads, StoryGraph or Kindle. You can export your library whenever you want.</p>
          </div>
          {start}
        </section>
      </main>

      <footer className="mx-auto flex max-w-7xl flex-wrap justify-between gap-x-6 gap-y-2 px-4 pb-8 text-[15px] sm:px-6">
        <Link href="/privacy" className="link">
          What Readmoth stores about you
        </Link>
        <span>Book details from Open Library and Google Books</span>
      </footer>
    </div>
  );
}
