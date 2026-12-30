import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { todayUtc } from "@/domain/dates";
import { listsSharedWith } from "@/domain/list-shares";
import { listBooks, listGoal, listProgress, listsFor, type ListBook, type ListGoal } from "@/domain/lists";
import { fillOf, genreOf } from "@/lib/genre";
import { formatDate, plural, SOURCE_NAME } from "@/lib/labels";
import { Cover } from "@/components/cover";
import { ReaderMoth } from "@/components/reader-moth";
import { LibraryTabs } from "@/components/section-tabs";
import { PageHead, ProgressBar, Section } from "@/components/ui";
import { requireUser } from "@/server/auth";
import { NewList } from "./new-list";

export const metadata: Metadata = { title: "Lists" };

const SOURCES = ["goodreads", "storygraph", "kindle"] as const;

export default async function ListsPage() {
  const user = await requireUser();
  const [lists, fromFriends] = await Promise.all([listsFor(db, user.id), listsSharedWith(db, user.id)]);
  const books = await listBooks(db, user.id, [...new Set([...lists, ...fromFriends].flatMap((l) => l.items.map((it) => it.workId)))]);
  const progressOf = (l: { items: { workId: string }[] }) => listProgress(l.items.map((it) => it.workId), books);
  const today = todayUtc();
  const own = lists.filter((l) => !l.importedFrom);
  const cards = (some: typeof lists) => (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {some.map((l) => (
        <li key={l.id} className="min-w-0">
          <ListCard id={l.id} name={l.name} items={l.items} books={books} progress={progressOf(l)} goal={listGoal(l, progressOf(l), today)} note={l.shareSlug ? "Public link on" : null} />
        </li>
      ))}
    </ul>
  );
  return (
    <div className="flex flex-col gap-8">
      <LibraryTabs current="/lists" />
      <PageHead title="Lists" actions={<NewList />}>
        Reading plans, gift ideas, books for the summer. A list can hold books you don&apos;t own yet.
      </PageHead>
      {lists.length === 0 ? (
        <p>No lists yet. Start one here, or from any book&apos;s page.</p>
      ) : (
        <>
          {own.length > 0 && cards(own)}
          {SOURCES.map((s) => {
            const from = lists.filter((l) => l.importedFrom === s);
            return (
              from.length > 0 && (
                <Section key={s} title={`From ${SOURCE_NAME[s]}`}>
                  <p className="max-w-xl">Shelves you made there. They&apos;re reading lists here, apart from the shelves in your home.</p>
                  {cards(from)}
                </Section>
              )
            );
          })}
        </>
      )}
      {fromFriends.length > 0 && (
        <Section title="Shared with you">
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {fromFriends.map((l) => (
              <li key={l.id} className="min-w-0">
                <ListCard
                  id={l.id}
                  name={l.name}
                  items={l.items}
                  books={books}
                  progress={progressOf(l)}
                  goal={null}
                  from={
                    <span className="flex min-w-0 items-center gap-2 text-[15px]">
                      {l.fromMoth && <ReaderMoth moth={l.fromMoth} size={32} />}
                      <span className="min-w-0 break-words">
                        From {l.from}
                        {!l.seen && <b className="font-semibold text-pin-text">, new</b>}
                      </span>
                    </span>
                  }
                />
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

type CardItem = { workId: string; work: { title: string; authors: string[]; firstPublishYear: number | null; subjects: string[]; editions: { coverUrl: string | null }[] } };

function ListCard({ id, name, items, books, progress: p, goal, note, from }: { id: string; name: string; items: CardItem[]; books: Map<string, ListBook>; progress: ReturnType<typeof listProgress>; goal: ListGoal | null; note?: string | null; from?: React.ReactNode }) {
  const open = goal && goal.status !== "done" ? goal : null;
  return (
    <Link href={`/lists/${id}`} className="drawer group flex h-full flex-col justify-between gap-4 hover:bg-sunk">
      <span className="grid min-h-20 grid-cols-5 items-end gap-1.5">
        {items.slice(0, 5).map((it) => {
          const b = books.get(it.workId);
          return (
            <Cover
              key={it.workId}
              seed={it.workId}
              title={it.work.title}
              authors={it.work.authors}
              url={it.work.editions.find((e) => e.coverUrl)?.coverUrl ?? null}
              genre={genreOf({ title: it.work.title, year: it.work.firstPublishYear, subjects: it.work.subjects })}
              fill={fillOf(b?.read ? "read" : b?.status)}
              size="sm"
            />
          );
        })}
      </span>
      <span className="flex min-w-0 flex-col gap-1.5">
        {from}
        <span className="display text-[1.4rem] group-hover:underline">{name}</span>
        <span className="text-[15px]">
          {p.total === 0 ? "No books yet" : p.read === p.total ? `All ${plural(p.total, "book")} read` : `${p.read} of ${plural(p.total, "book")} read`}
          {p.reading > 0 && `, ${p.reading} on the go`}
        </span>
        {open && (
          <span className={`text-[15px] ${open.status === "overdue" ? "font-semibold text-pin-text" : ""}`}>
            Goal: {open.target < p.total ? open.target : "all"}
            {open.dueOn && ` by ${formatDate(open.dueOn, { year: open.dueOn.slice(0, 4) !== todayUtc().slice(0, 4) })}`}, {open.left} to go
          </span>
        )}
        {note && <span className="text-[15px] text-ink-2">{note}</span>}
        {p.total > 0 && <ProgressBar done={goal ? goal.done : p.read} goal={goal ? goal.target : p.total} label={`Read from ${name}`} className="pt-1" />}
      </span>
    </Link>
  );
}
