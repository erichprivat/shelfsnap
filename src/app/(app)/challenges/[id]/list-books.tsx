import Link from "next/link";
import { Cover } from "@/components/cover";
import type { ListBoardBook } from "@/domain/challenges";

/** "Ada", "Ada and Bo", "Ada, Bo and 3 more". */
export function names(list: string[]) {
  if (list.length <= 2) return list.join(" and ");
  if (list.length === 3) return `${list[0]}, ${list[1]} and ${list[2]}`;
  return `${list[0]}, ${list[1]} and ${list.length - 2} more`;
}

const mine = (b: ListBoardBook) => {
  if (b.read) return "You've read it";
  if (b.reading) return "You're reading it";
  if (b.readBefore) return "Read before the challenge";
  return b.owned ? "On your shelves" : null;
};

/** The books of a reading list challenge: the reader's own state on each, and who else has finished it. */
export function ListBooks({ books, any, shared }: { books: ListBoardBook[]; any: number | null; shared: boolean }) {
  const before = books.some((b) => b.readBefore);
  return (
    <section className="flex flex-col gap-3" aria-labelledby="list-books">
      <div className="flex max-w-xl flex-col gap-1">
        <h2 id="list-books" className="display text-[1.4rem]">
          The books
        </h2>
        <p className="text-[15px] text-ink-2">
          {any !== null && `Any ${any} of these ${books.length}. `}A book ticks itself off when you finish it during the challenge.
          {before && " One you'd read before counts if you read it again."}
        </p>
      </div>
      <ul className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
        {books.map((b) => {
          const state = mine(b);
          return (
            <li key={b.workId} className="min-w-0">
              <Link href={`/book/${b.workId}`} className="group flex h-full items-center gap-3 bg-lining p-2.5 hover:bg-sunk">
                <span className="relative w-12 shrink-0">
                  <Cover seed={b.workId} title={b.title} authors={b.author ? [b.author] : []} url={b.coverUrl} size="sm" genre={b.genre} fill={b.read ? "full" : b.reading ? "part" : "blank"} className="w-12" />
                  {b.read && <span className="absolute -top-1 -right-1 size-4 rounded-full bg-pin outline-2 outline-label" aria-hidden />}
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="line-clamp-2 leading-tight font-semibold group-hover:underline">{b.title}</span>
                  <span className="truncate text-[15px] text-ink-2">{b.author}</span>
                  {state && <span className={`text-[15px] ${b.read ? "font-semibold" : ""}`}>{state}</span>}
                  {shared && b.readers.length > 0 && <span className="text-[15px]">Read by {names(b.readers)}</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
