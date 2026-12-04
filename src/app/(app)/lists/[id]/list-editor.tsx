"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { searchBooksAction, type FoundBook } from "@/app/actions/books";
import { addToListAction, clearListGoalAction, shareWithFriendByIdAction, unshareFriendAction, copySharedListAction, deleteListAction, leaveSharedListAction, shareWithFriendAction, unshareWithFriendAction, setListGoalAction, moveInListAction, removeFromListAction, shareListAction, unshareListAction, updateListAction } from "@/app/actions/lists";
import { Cover } from "@/components/cover";
import { ReaderPlate } from "@/components/reader-plate";
import type { Plate } from "@/lib/plates";
import { Button, ErrorText, Input, ProgressBar } from "@/components/ui";
import { StatusMenu } from "@/components/status-menu";
import type { ListBook, ListGoal, ListProgress } from "@/domain/lists";
import type { ShareEntry } from "@/domain/list-shares";
import type { Reader } from "@/domain/friends";
import { formatDate } from "@/lib/labels";
import { useAction } from "@/lib/use-action";
import { plural } from "@/lib/labels";

type Item = { workId: string; title: string; authors: string[]; year: number | null; coverUrl: string | null } & ListBook;

type GoalInput = { hasGoal: boolean; target: number | null; dueOn: string | null };

export function ListEditor({
  list,
  items,
  progress,
  goal,
  goalInput,
  today,
  shares,
  friends,
}: {
  list: { id: string; name: string; description: string | null; shareSlug: string | null };
  items: Item[];
  progress: ListProgress;
  goal: ListGoal | null;
  goalInput: GoalInput;
  today: string;
  shares: ShareEntry[];
  friends: Reader[];
}) {
  const router = useRouter();
  const { pending, error, go } = useAction();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(list.name);
  const [description, setDescription] = useState(list.description ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, setCopied] = useState(false);
  const shareUrl = list.shareSlug && typeof window !== "undefined" ? `${window.location.origin}/l/${list.shareSlug}` : null;

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-col gap-5 border-b border-rule pb-6">
        {editing ? (
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); go(() => updateListAction(list.id, { name, description }), () => setEditing(false)); }}>
            <Input value={name} onChange={(e) => setName(e.target.value)} className="h-12 font-serif text-2xl" maxLength={80} />
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} placeholder="What's this list for?" maxLength={1000} className="w-full rounded-[3px] border border-rule-strong bg-paper-raised p-3 text-[15px] focus:border-ink focus:outline-none" />
            <div className="flex gap-2">
              <Button size="sm" disabled={pending}>Save</Button>
              <Button size="sm" type="button" variant="quiet" onClick={() => setEditing(false)}>Cancel</Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-2">
            <span className="label">List · {plural(items.length, "book")}</span>
            <h1 className="font-serif text-[2.4rem] leading-tight">{list.name}</h1>
            {list.description && <p className="max-w-xl text-[15px] text-ink-2">{list.description}</p>}
          </div>
        )}
        {progress.total > 0 && <ProgressLine progress={progress} goal={goal} />}
        {progress.total > 0 && <GoalControl listId={list.id} goal={goal} input={goalInput} total={progress.total} today={today} />}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px]">
          {!editing && <button className="text-ink-2 hover:text-ink" onClick={() => setEditing(true)}>Rename</button>}
          {list.shareSlug ? (
            <>
              <button
                className="text-ink-2 hover:text-ink"
                onClick={async () => {
                  if (shareUrl) await navigator.clipboard.writeText(shareUrl).catch(() => {});
                  setCopied(true);
                }}
              >
                {copied ? "Link copied" : "Copy public link"}
              </button>
              <button className="text-ink-3 hover:text-ink" disabled={pending} onClick={() => go(() => unshareListAction(list.id))}>Turn off link</button>
            </>
          ) : (
            <button className="text-ink-2 hover:text-ink" disabled={pending} onClick={() => go(() => shareListAction(list.id))}>Share with a link</button>
          )}
          <FriendShares listId={list.id} shares={shares} friends={friends} />
          {confirmDelete ? (
            <span className="flex gap-3">
              <span className="text-ink-2">Delete this list? The books stay in your library.</span>
              <button className="font-medium text-accent" onClick={() => go(() => deleteListAction(list.id), () => router.push("/lists"))}>Delete</button>
              <button className="text-ink-3" onClick={() => setConfirmDelete(false)}>Keep</button>
            </span>
          ) : (
            <button className="text-ink-3 hover:text-accent" onClick={() => setConfirmDelete(true)}>Delete list</button>
          )}
        </div>
        <ErrorText>{error}</ErrorText>
      </header>

      {items.length > 0 && (
        <ol className="flex flex-col border-t border-rule">
          {items.map((it, i) => (
            <li key={it.workId} className="flex items-center gap-4 border-b border-rule py-3">
              <span className="num w-6 text-right font-mono text-xs text-ink-3">{i + 1}</span>
              <Link href={`/book/${it.workId}`} className={`relative w-10 shrink-0 ${it.read ? "" : "opacity-95"}`}>
                <Cover seed={it.workId} title={it.title} authors={it.authors} url={it.coverUrl} size="sm" />
                {it.read && (
                  <span className="absolute -right-2 -bottom-1.5 -rotate-12 rounded-[2px] border border-moss bg-paper px-1 text-[9px] font-bold tracking-[0.1em] text-moss" aria-hidden>
                    READ
                  </span>
                )}
              </Link>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Link href={`/book/${it.workId}`} className="flex min-w-0 flex-col">
                  <span className={`truncate font-serif text-[17px] hover:underline ${it.read ? "text-ink-2" : ""}`}>{it.title}</span>
                  <span className="truncate text-sm text-ink-3">{it.authors[0]}{it.year ? ` · ${it.year}` : ""}</span>
                </Link>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusMenu key={it.status} workId={it.workId} status={it.status} />
                  {progress.next === it.workId && <span className="text-[11px] font-semibold tracking-[0.08em] text-accent uppercase">Up next</span>}
                  {!it.owned && !it.read && <span className="text-[11px] text-ink-3">Not on your shelves</span>}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1 text-ink-3">
                <button aria-label="Move up" disabled={pending || i === 0} onClick={() => go(() => moveInListAction(list.id, it.workId, i >= 2 ? items[i - 2]!.workId : null))} className="h-8 w-8 rounded-[3px] hover:bg-ink/5 hover:text-ink disabled:opacity-30">↑</button>
                <button aria-label="Move down" disabled={pending || i === items.length - 1} onClick={() => go(() => moveInListAction(list.id, it.workId, items[i + 1]!.workId))} className="h-8 w-8 rounded-[3px] hover:bg-ink/5 hover:text-ink disabled:opacity-30">↓</button>
                <button aria-label={`Remove ${it.title}`} disabled={pending} onClick={() => go(() => removeFromListAction(list.id, it.workId))} className="h-8 rounded-[3px] px-2 text-[13px] hover:bg-ink/5 hover:text-accent">Remove</button>
              </div>
            </li>
          ))}
        </ol>
      )}
      <AddToThisList listId={list.id} existing={items.map((i) => i.workId)} />
    </div>
  );
}

function ProgressLine({ progress: p, goal }: { progress: ListProgress; goal: ListGoal | null }) {
  const left = p.total - p.read;
  const toFind = p.total - p.owned;
  const extras = [p.reading > 0 && `${p.reading} reading`, toFind > 0 && left > 0 && `${toFind} not on your shelves`].filter(Boolean);
  const done = goal ? goal.done : p.read;
  const of = goal ? goal.target : p.total;
  return (
    <div className="flex max-w-md flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="num text-[15px]">
          <span className="font-medium">{done}</span> of {plural(of, "book")} read
          {goal && goal.target < p.total && <span className="text-ink-3"> (of {p.total} on the list)</span>}
        </span>
        <span className="text-sm text-ink-3">{(goal ? goal.left === 0 : left === 0) ? "All read. Well read!" : extras.join(" · ")}</span>
      </div>
      <ProgressBar done={done} goal={of} label="Books read on this list" />
    </div>
  );
}

const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const endOfMonth = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
};

/** "Read all 8 by 31 Dec": what the goal asks, how it's going, and a way to change it. */
function GoalControl({ listId, goal, input, total, today }: { listId: string; goal: ListGoal | null; input: GoalInput; total: number; today: string }) {
  const [editing, setEditing] = useState(false);
  const [all, setAll] = useState(input.target === null);
  const [count, setCount] = useState(String(input.target ?? Math.min(total, 3)));
  const [dueOn, setDueOn] = useState(input.dueOn ?? "");
  const { pending, error, go } = useAction();
  const year = today.slice(0, 4);
  const DUE = [
    ["End of the month", endOfMonth(today)],
    ["In 3 months", addDays(today, 91)],
    [`End of ${year}`, `${year}-12-31`],
    ["No deadline", ""],
  ] as const;

  if (!editing) {
    if (!goal) {
      return (
        <button type="button" onClick={() => setEditing(true)} className="self-start text-[13px] text-ink-2 underline-offset-4 hover:text-ink hover:underline">
          Set a goal or deadline
        </button>
      );
    }
    const status =
      goal.status === "done"
        ? "Goal reached."
        : goal.status === "overdue"
          ? `The deadline was ${formatDate(goal.dueOn!, { year: false })}. ${plural(goal.left, "book")} to go.`
          : [
              `${plural(goal.left, "book")} to go`,
              goal.daysLeft !== null && (goal.daysLeft === 1 ? "last day" : `${plural(goal.daysLeft, "day")} left`),
              goal.everyDays !== null && goal.left > 1 && (goal.everyDays === 1 ? "about one a day" : `about one every ${goal.everyDays} days`),
            ]
              .filter(Boolean)
              .join(" · ");
    return (
      <div className="flex max-w-md flex-wrap items-baseline gap-x-3 gap-y-1 text-[13px]">
        <span className="font-medium text-ink">
          Goal: {goal.target === total ? `all ${total}` : goal.target}
          {goal.dueOn && ` by ${formatDate(goal.dueOn, { year: goal.dueOn.slice(0, 4) !== year })}`}
        </span>
        <span className={goal.status === "overdue" ? "text-accent" : goal.status === "done" ? "text-moss" : "text-ink-2"}>{status}</span>
        <button type="button" onClick={() => setEditing(true)} className="text-ink-3 hover:text-ink">
          Change
        </button>
      </div>
    );
  }

  const save = () => go(() => setListGoalAction(listId, { target: all ? null : Number(count), dueOn: dueOn || null }), () => setEditing(false));
  return (
    <form
      className="flex max-w-md flex-col gap-3 rounded-[3px] border border-rule bg-paper-raised p-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <span className="label">Goal</span>
      <div className="flex flex-wrap items-center gap-2 text-[15px]">
        <span>Read</span>
        <button type="button" aria-pressed={all} onClick={() => setAll(true)} className="rounded-full border border-rule-strong px-3 py-1 text-[13px] text-ink-2 aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper">
          all {total}
        </button>
        <button type="button" aria-pressed={!all} onClick={() => setAll(false)} className="rounded-full border border-rule-strong px-3 py-1 text-[13px] text-ink-2 aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper">
          some
        </button>
        {!all && (
          <Input
            value={count}
            onChange={(e) => setCount(e.target.value.replace(/\D/g, "").slice(0, 4))}
            inputMode="numeric"
            aria-label="How many books"
            className="h-8 w-16 px-2 text-center text-sm"
          />
        )}
        <span>of these</span>
      </div>
      <div className="flex flex-col gap-2">
        <Input type="date" value={dueOn} min={today} onChange={(e) => setDueOn(e.target.value)} aria-label="Deadline" className="h-9 max-w-[12rem] text-sm" />
        <div className="flex flex-wrap gap-1.5">
          {DUE.map(([label, v]) => (
            <button
              key={label}
              type="button"
              aria-pressed={dueOn === v}
              onClick={() => setDueOn(v)}
              className="rounded-full border border-rule-strong px-3 py-1 text-[12px] text-ink-2 hover:border-ink hover:text-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" disabled={pending || (!all && !Number(count))}>
          Save goal
        </Button>
        <Button size="sm" type="button" variant="quiet" onClick={() => setEditing(false)}>
          Cancel
        </Button>
        {input.hasGoal && (
          <button type="button" disabled={pending} onClick={() => go(() => clearListGoalAction(listId), () => setEditing(false))} className="ml-auto text-[13px] text-ink-3 hover:text-accent">
            Remove goal
          </button>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}

function AddToThisList({ listId, existing }: { listId: string; existing: string[] }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<FoundBook[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <section className="flex flex-col gap-4">
      <h2 className="label">Add a book</h2>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); start(async () => { setError(null); const r = await searchBooksAction(q); if (r.ok) setResults(r.data); else setError(r.error); }); }}>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Title or author" className="max-w-md" />
        <Button variant="line" disabled={pending || q.trim().length < 2}>Search</Button>
      </form>
      <ErrorText>{error}</ErrorText>
      {results && (
        <ul className="grid gap-2 sm:grid-cols-2">
          {results.map((b) => {
            const on = existing.includes(b.workId);
            return (
              <li key={b.workId}>
                <button disabled={on || pending} onClick={() => start(async () => { const r = await addToListAction(listId, b.workId); if (!r.ok) setError(r.error); })} className="flex w-full items-center gap-3 rounded-[3px] border border-rule p-2 text-left hover:border-ink disabled:opacity-50">
                  <Cover seed={b.workId} title={b.title} authors={b.authors} url={b.coverUrl} size="sm" className="w-9" />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-serif">{b.title}</span>
                    <span className="truncate text-xs text-ink-3">{on ? "On this list" : b.authors[0]}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Who the list is shared with inside Readmoth, and a way to add someone. */
function FriendShares({ listId, shares, friends }: { listId: string; shares: ShareEntry[]; friends: Reader[] }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const { pending, error, go } = useAction();
  if (!open) {
    return (
      <button className="text-ink-2 hover:text-ink" onClick={() => setOpen(true)}>
        {shares.length ? `Shared with ${plural(shares.length, "friend")}` : "Share with a friend"}
      </button>
    );
  }
  return (
    <div className="flex basis-full flex-col gap-3 rounded-[3px] border border-rule bg-paper-raised p-4 text-sm">
      <div className="flex items-baseline justify-between gap-3">
        <span className="label">Share with a friend</span>
        <button className="text-[13px] text-ink-3 hover:text-ink" onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
      {friends.filter((f) => !shares.some((s) => s.friend?.id === f.id)).length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {friends
            .filter((f) => !shares.some((s) => s.friend?.id === f.id))
            .map((f) => (
              <button
                key={f.id}
                type="button"
                disabled={pending}
                onClick={() => go(() => shareWithFriendByIdAction(listId, f.id))}
                className="flex items-center gap-1.5 rounded-full border border-rule-strong py-0.5 pr-3 pl-0.5 text-[13px] text-ink-2 hover:border-ink hover:text-ink disabled:opacity-60"
              >
                <ReaderPlate plate={f.plate} size={20} />
                {f.name}
              </button>
            ))}
        </div>
      )}
      <form
        className="flex max-w-md gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          go(() => shareWithFriendAction(listId, email), () => setEmail(""));
        }}
      >
        <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={friends.length ? "Or anyone else's email address" : "Their email address"} aria-label="Email address to share with" className="h-9 text-sm" autoComplete="off" />
        <Button size="sm" variant="line" disabled={pending || !email.trim()} className="h-9">
          Share
        </Button>
      </form>
      <p className="text-xs text-ink-3">
        It shows under Lists for whoever signs in to Readmoth with that address, now or once they join. They see which books they&apos;ve read and can copy it. Nothing is emailed.
      </p>
      {shares.length > 0 && (
        <ul className="flex flex-col border-t border-rule">
          {shares.map((s) => (
            <li key={s.friend?.id ?? s.email} className="flex items-center justify-between gap-3 border-b border-rule py-2">
              {s.friend ? (
                <span className="flex min-w-0 items-center gap-2 text-ink-2">
                  <ReaderPlate plate={s.friend.plate} size={20} />
                  <span className="truncate">{s.friend.name}</span>
                </span>
              ) : (
                <span className="truncate text-ink-2">{s.email}</span>
              )}
              <button
                disabled={pending}
                onClick={() => go(() => (s.friend ? unshareFriendAction(listId, s.friend.id) : unshareWithFriendAction(listId, s.email!)))}
                className="shrink-0 text-[13px] text-ink-3 hover:text-accent"
              >
                Stop sharing
              </button>
            </li>
          ))}
        </ul>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** A list a friend shared: their books, the reader's own progress, and copy or remove. */
export function FriendView({ list, items, progress, from, fromHandle, fromPlate }: { list: { id: string; name: string; description: string | null }; items: Item[]; progress: ListProgress; from: string; fromHandle: string | null; fromPlate: Plate | null }) {
  const { pending, error, go } = useAction();
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-col gap-5 border-b border-rule pb-6">
        <div className="flex flex-col gap-2">
          <span className="label flex items-center gap-2">
            {fromPlate && <ReaderPlate plate={fromPlate} size={22} />}
            <span>
              From{" "}
              {fromHandle ? (
                <Link href={`/u/${fromHandle}`} className="normal-case hover:underline">
                  {from}
                </Link>
              ) : (
                <span className="normal-case">{from}</span>
              )}{" "}
              · {plural(items.length, "book")}
            </span>
          </span>
          <h1 className="font-serif text-[2.4rem] leading-tight">{list.name}</h1>
          {list.description && <p className="max-w-xl text-[15px] whitespace-pre-line text-ink-2">{list.description}</p>}
        </div>
        {progress.total > 0 && <ProgressLine progress={progress} goal={null} />}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px]">
          <Button size="sm" variant="line" disabled={pending} onClick={() => go(() => copySharedListAction(list.id))}>
            Copy to my lists
          </Button>
          {confirm ? (
            <span className="flex gap-3">
              <span className="text-ink-2">Remove it from your Lists? {from}&apos;s list stays as it is.</span>
              <button className="font-medium text-accent" disabled={pending} onClick={() => go(() => leaveSharedListAction(list.id))}>
                Remove
              </button>
              <button className="text-ink-3" onClick={() => setConfirm(false)}>
                Keep
              </button>
            </span>
          ) : (
            <button className="text-ink-3 hover:text-accent" onClick={() => setConfirm(true)}>
              Remove from my lists
            </button>
          )}
        </div>
        <ErrorText>{error}</ErrorText>
      </header>
      {items.length > 0 && (
        <ol className="flex flex-col border-t border-rule">
          {items.map((it, i) => (
            <li key={it.workId} className="flex items-center gap-4 border-b border-rule py-3">
              <span className="num w-6 text-right font-mono text-xs text-ink-3">{i + 1}</span>
              <Link href={`/book/${it.workId}`} className="relative w-10 shrink-0">
                <Cover seed={it.workId} title={it.title} authors={it.authors} url={it.coverUrl} size="sm" />
                {it.read && (
                  <span className="absolute -right-2 -bottom-1.5 -rotate-12 rounded-[2px] border border-moss bg-paper px-1 text-[9px] font-bold tracking-[0.1em] text-moss" aria-hidden>
                    READ
                  </span>
                )}
              </Link>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Link href={`/book/${it.workId}`} className="flex min-w-0 flex-col">
                  <span className={`truncate font-serif text-[17px] hover:underline ${it.read ? "text-ink-2" : ""}`}>{it.title}</span>
                  <span className="truncate text-sm text-ink-3">
                    {it.authors[0]}
                    {it.year ? ` · ${it.year}` : ""}
                  </span>
                </Link>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusMenu key={it.status} workId={it.workId} status={it.status} />
                  {progress.next === it.workId && <span className="text-[11px] font-semibold tracking-[0.08em] text-accent uppercase">Up next</span>}
                  {!it.owned && !it.read && <span className="text-[11px] text-ink-3">Not on your shelves</span>}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
