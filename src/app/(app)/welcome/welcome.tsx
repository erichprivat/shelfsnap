import Link from "next/link";
import { LinkButton } from "@/components/ui";

const STEPS = [
  ["Make your bookplate", "A name, a handle and an ex-libris stamp, so friends recognise you."],
  ["Bring in your first books", "A photo of a shelf, your Goodreads history, or a quick search."],
  ["Name your first shelf", "So you can always find a copy."],
  ["Say what you're reading", "One tap on the book."],
  ["Pick something to aim for", "A yearly goal, this month's challenge, or bingo with friends."],
] as const;

/** The first page a new reader sees: what the next two minutes look like, and the first step. */
export function Welcome({ name }: { name: string | null }) {
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-10">
      <header className="flex flex-col gap-3">
        <span className="label">Welcome{name ? `, ${name}` : ""}</span>
        <h1 className="font-serif text-[2.6rem] leading-[1.05] sm:text-[3.2rem]">Let&apos;s get your library going.</h1>
        <p className="text-[15px] text-ink-2">Five small steps, a couple of minutes. Each one makes Readmoth useful straight away, and Home keeps track of where you are.</p>
      </header>

      <ol className="flex flex-col border-t border-rule">
        {STEPS.map(([title, body], i) => (
          <li key={title} className="flex items-baseline gap-4 border-b border-rule py-4">
            <span className="font-mono text-xs text-ink-3">0{i + 1}</span>
            <span className="flex flex-col gap-0.5">
              <span className={`font-serif text-xl ${i === 0 ? "" : "text-ink-2"}`}>{title}</span>
              <span className="text-sm text-ink-3">{body}</span>
            </span>
          </li>
        ))}
      </ol>

      <section className="flex flex-col gap-4">
        <LinkButton href="/profile?next=/home" variant="accent" size="lg" className="self-start">
          Make my bookplate
        </LinkButton>
        <h2 className="label mt-4">Or start with your books</h2>
        <div className="flex flex-wrap gap-2">
          <LinkButton href="/snap" variant="line">
            Snap a shelf
          </LinkButton>
          <LinkButton href="/import" variant="line">
            Import from Goodreads, StoryGraph or Kindle
          </LinkButton>
          <LinkButton href="/add" variant="line">
            Find a book
          </LinkButton>
        </div>
        <Link href="/home" className="self-start text-sm text-ink-3 underline-offset-4 hover:text-ink hover:underline">
          Look around first
        </Link>
      </section>
    </div>
  );
}
