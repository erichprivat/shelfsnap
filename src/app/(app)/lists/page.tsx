import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { todayUtc } from "@/domain/dates";
import { listsSharedWith } from "@/domain/list-shares";
import { listBooks, listGoal, listProgress, listsFor, type ListGoal } from "@/domain/lists";
import { formatDate } from "@/lib/labels";
import { Cover } from "@/components/cover";
import { ReaderPlate } from "@/components/reader-plate";
import { PageHead, ProgressBar } from "@/components/ui";
import { plural } from "@/lib/labels";
import { requireUser } from "@/server/auth";
import { NewList } from "./new-list";

export const metadata: Metadata = { title: "Lists" };

export default async function ListsPage() {
  const user = await requireUser();
  const [lists, fromFriends] = await Promise.all([listsFor(db, user.id), listsSharedWith(db, user.id)]);
  const books = await listBooks(db, user.id, [...new Set([...lists, ...fromFriends].flatMap((l) => l.items.map((it) => it.workId)))]);
  const progressOf = (l: { items: { workId: string }[] }) => listProgress(l.items.map((it) => it.workId), books);
  const today = todayUtc();
  return (
    <div className="flex flex-col gap-10">
      <PageHead eyebrow="Lists" title="Lists" actions={<NewList />}>
        Reading plans, gift ideas, the books you&apos;d save in a fire. Lists can hold books you don&apos;t own yet.
      </PageHead>
      {lists.length === 0 ? (
        <p className="py-10 text-ink-2">No lists yet. Start one above, or from any book&apos;s page.</p>
      ) : (
        <ul className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
          {lists.map((l) => (
            <li key={l.id}>
              <Link href={`/lists/${l.id}`} className="group flex flex-col gap-4">
                <Fan items={l.items} />
                <ListCaption name={l.name} shared={Boolean(l.shareSlug)} progress={progressOf(l)} goal={listGoal(l, progressOf(l), today)} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {fromFriends.length > 0 && (
        <section className="flex flex-col gap-6">
          <h2 className="border-b border-rule pb-2 font-serif text-2xl">Shared with you</h2>
          <ul className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {fromFriends.map((l) => (
              <li key={l.id}>
                <Link href={`/lists/${l.id}`} className="group flex flex-col gap-4">
                  <Fan items={l.items} />
                  <div className="flex flex-col gap-1">
                    <span className="label flex items-center gap-2">
                      {l.fromPlate && <ReaderPlate plate={l.fromPlate} size={20} />}
                      From <span className="normal-case">{l.from}</span>
                      {!l.seen && <span className="ml-2 text-accent">New</span>}
                    </span>
                    <ListCaption name={l.name} shared={false} progress={progressOf(l)} goal={null} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function ListCaption({ name, shared, progress: p, goal }: { name: string; shared: boolean; progress: ReturnType<typeof listProgress>; goal: ListGoal | null }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="font-serif text-xl group-hover:underline">{name}</span>
      <span className="text-sm text-ink-3">
        {p.total === 0 ? "No books yet" : p.read === p.total ? `All ${plural(p.total, "book")} read` : `${p.read} of ${plural(p.total, "book")} read`}
        {p.reading > 0 && ` · ${p.reading} reading`}
        {shared && " · shared"}
      </span>
      {goal && goal.status !== "done" && (
        <span className={`text-sm ${goal.status === "overdue" ? "text-accent" : "text-ink-2"}`}>
          {goal.target < p.total ? `Goal: ${goal.target}` : "Goal: all"}
          {goal.dueOn ? ` by ${formatDate(goal.dueOn, { year: false })}` : ""} · {goal.left} to go
        </span>
      )}
      {p.total > 0 && <ProgressBar done={goal ? goal.done : p.read} goal={goal ? goal.target : p.total} className="h-1" />}
    </div>
  );
}

type FanItem = { workId: string; work: { title: string; authors: string[]; editions: { coverUrl: string | null }[] } };

/** The first few covers of a list, fanned on a shelf edge. */
function Fan({ items }: { items: FanItem[] }) {
  return (
    <div className="flex h-36 items-end gap-0 border-b-[6px] border-shelf px-2">
      {items.slice(0, 5).map((it, i) => (
        <div key={it.workId} className="w-20 shrink-0 transition-transform duration-200 group-hover:-translate-y-1" style={{ marginLeft: i ? -28 : 0, zIndex: 5 - i, transform: `rotate(${(i - 2) * 1.5}deg)` }}>
          <Cover seed={it.workId} title={it.work.title} authors={it.work.authors} url={it.work.editions.find((e) => e.coverUrl)?.coverUrl ?? null} size="sm" />
        </div>
      ))}
      {items.length === 0 && <span className="pb-3 text-sm text-ink-3">Empty</span>}
    </div>
  );
}
