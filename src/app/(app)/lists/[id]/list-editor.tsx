"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { searchBooksAction, type FoundBook } from "@/app/actions/books";
import { addToListAction, copySharedListAction, deleteListAction, leaveSharedListAction, updateListAction } from "@/app/actions/lists";
import { Cover } from "@/components/cover";
import { ReaderMoth } from "@/components/reader-moth";
import { Button, ErrorText, Field, Input, LinkButton, Textarea } from "@/components/ui";
import type { Reader } from "@/domain/friends";
import type { ShareEntry } from "@/domain/list-shares";
import type { ListGoal, ListProgress } from "@/domain/lists";
import type { MothSpec } from "@/lib/moth";
import { useAction } from "@/lib/use-action";
import { GoalControl, ProgressLine, type GoalInput } from "./list-goal";
import { ListRows, type Item } from "./list-rows";
import { ListSharing } from "./list-sharing";

type ListInfo = { id: string; name: string; description: string | null };

function ListTitle({ list }: { list: ListInfo }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <h1 className="display text-[2.1rem] sm:text-[2.75rem]">{list.name}</h1>
      {list.description && <p className="max-w-xl text-[17px] break-words whitespace-pre-line text-ink-2">{list.description}</p>}
    </div>
  );
}

export function ListEditor({
  list,
  items,
  progress,
  goal,
  goalInput,
  today,
  shares,
  friends,
  canPick,
}: {
  list: ListInfo & { shareSlug: string | null };
  items: Item[];
  progress: ListProgress;
  goal: ListGoal | null;
  goalInput: GoalInput;
  today: string;
  shares: ShareEntry[];
  friends: Reader[];
  /** The reader has books of their own to pick from. */
  canPick: boolean;
}) {
  const router = useRouter();
  const { pending, error, go, setError } = useAction();
  const [panel, setPanel] = useState<"edit" | "share" | "delete" | null>(null);
  const [name, setName] = useState(list.name);
  const [description, setDescription] = useState(list.description ?? "");
  const show = (next: typeof panel) => {
    // Anything typed and then cancelled is gone the next time the form opens.
    setName(list.name);
    setDescription(list.description ?? "");
    setError(null);
    setPanel(panel === next ? null : next);
  };
  const shared = shares.length > 0 || list.shareSlug !== null;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-5">
        {panel === "edit" ? (
          <form
            className="drawer flex max-w-2xl flex-col gap-4 sm:p-5"
            onSubmit={(e) => {
              e.preventDefault();
              go(() => updateListAction(list.id, { name, description }), () => setPanel(null));
            }}
          >
            <Field label="Name">
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
            </Field>
            <Field label="What it's for (optional)">
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={1000} />
            </Field>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              <Button disabled={pending || !name.trim()}>Save</Button>
              <Button type="button" variant="quiet" onClick={() => show(null)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <ListTitle list={list} />
        )}
        {progress.total > 0 && (
          <div className="flex flex-col gap-2">
            <ProgressLine progress={progress} goal={goal} />
            <GoalControl listId={list.id} goal={goal} input={goalInput} total={progress.total} today={today} />
          </div>
        )}
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className="choice" aria-pressed={panel === "share"} onClick={() => show("share")}>
            {shared ? "Sharing" : "Share"}
          </button>
          {items.length > 0 && (
            <Link href={`/challenges/new?list=${list.id}`} className="choice">
              Make it a challenge
            </Link>
          )}
          <button type="button" className="choice" aria-pressed={panel === "edit"} onClick={() => show("edit")}>
            Rename or describe
          </button>
          <button type="button" className="choice" aria-pressed={panel === "delete"} onClick={() => show("delete")}>
            Delete…
          </button>
        </div>
        {panel === "share" && <ListSharing listId={list.id} slug={list.shareSlug} shares={shares} friends={friends} />}
        {panel === "delete" && (
          <div className="drawer flex max-w-2xl flex-col gap-3 sm:p-5">
            <p className="break-words">Delete “{list.name}”? The books stay in your library.{shared && " The people you shared it with lose it too."}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              <Button disabled={pending} onClick={() => go(() => deleteListAction(list.id), () => router.push("/lists"))}>
                Delete list
              </Button>
              <Button variant="quiet" disabled={pending} onClick={() => show(null)}>
                Keep it
              </Button>
            </div>
          </div>
        )}
        <ErrorText>{error}</ErrorText>
      </header>

      <AddToThisList listId={list.id} canPick={canPick} existing={items.map((i) => i.workId)} />
      <ListRows items={items} next={progress.next} editing={list.id} />
    </div>
  );
}

/** Finds a book and puts it on the list: at the top, where it can be seen landing, or at the end. */
function AddToThisList({ listId, existing, canPick }: { listId: string; existing: string[]; canPick: boolean }) {
  const [q, setQ] = useState("");
  const [at, setAt] = useState<"top" | "end">("top");
  const [results, setResults] = useState<FoundBook[] | null>(null);
  const { pending, error, go } = useAction();
  const close = () => (setResults(null), setQ(""));
  return (
    <section className="drawer flex flex-col gap-4 sm:p-5">
      {canPick && (
        <LinkButton href={`/lists/${listId}/add`} className="self-start">
          Pick from your books
        </LinkButton>
      )}
      <form
        className="flex max-w-xl flex-col gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          go(async () => {
            const res = await searchBooksAction(q);
            if (res.ok) setResults(res.data);
            return res;
          });
        }}
      >
        <label htmlFor="add-to-list" className="label">
          {canPick ? "Or search for any book" : "Add a book"}
        </label>
        <span className="flex">
          <Input id="add-to-list" type="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={120} placeholder="Title or author" className="min-w-0 border-r-0" />
          <Button disabled={pending || q.trim().length < 2} className="shrink-0">
            Search
          </Button>
        </span>
      </form>
      <ErrorText>{error}</ErrorText>
      {results && results.length === 0 && <p>Nothing found. Try fewer words, or only the author&apos;s surname.</p>}
      {results && results.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            {existing.length > 0 && (
              <div role="group" aria-label="Where on the list" className="flex gap-1.5">
                <button type="button" aria-pressed={at === "top"} onClick={() => setAt("top")} className="choice not-aria-pressed:bg-paper">
                  Add at the top
                </button>
                <button type="button" aria-pressed={at === "end"} onClick={() => setAt("end")} className="choice not-aria-pressed:bg-paper">
                  At the end
                </button>
              </div>
            )}
            <Button variant="quiet" className="ml-2" onClick={close}>
              Done
            </Button>
          </div>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {results.map((b) => {
              const on = existing.includes(b.workId);
              return (
                <li key={b.workId} className="min-w-0">
                  <button type="button" disabled={on || pending} onClick={() => go(() => addToListAction(listId, b.workId, at))} className="flex min-h-full w-full items-center gap-3 bg-paper p-2.5 text-left hover:bg-sunk disabled:hover:bg-paper">
                    <Cover seed={b.workId} title={b.title} authors={b.authors} url={b.coverUrl} size="sm" className="w-10 shrink-0" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-semibold break-words">{b.title}</span>
                      <span className="text-[15px] break-words text-ink-2">{b.authors[0]}</span>
                    </span>
                    <span className="shrink-0 text-[15px] font-semibold">{on ? "On the list" : "Add"}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

/** A list a friend shared: their books, the reader's own progress, and copy or remove. */
export function FriendView({ list, items, progress, from, fromHandle, fromMoth }: { list: ListInfo; items: Item[]; progress: ListProgress; from: string; fromHandle: string | null; fromMoth: MothSpec | null }) {
  const { pending, error, go } = useAction();
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-5">
        <ListTitle list={list} />
        <p className="flex min-w-0 items-center gap-2.5">
          {fromMoth && <ReaderMoth moth={fromMoth} size={40} />}
          <span className="min-w-0 break-words">
            Shared by{" "}
            {fromHandle ? (
              <Link href={`/u/${fromHandle}`} className="link">
                {from}
              </Link>
            ) : (
              from
            )}
          </span>
        </p>
        {progress.total > 0 && <ProgressLine progress={progress} goal={null} />}
        {confirm ? (
          <div className="drawer flex max-w-2xl flex-col gap-3 sm:p-5">
            <p>Take it out of your Lists? {from} keeps theirs.</p>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              <Button disabled={pending} onClick={() => go(() => leaveSharedListAction(list.id))}>
                Remove
              </Button>
              <Button variant="quiet" disabled={pending} onClick={() => setConfirm(false)}>
                Keep it
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <Button disabled={pending} onClick={() => go(() => copySharedListAction(list.id))}>
              Copy to my lists
            </Button>
            {items.length > 0 && (
              <LinkButton href={`/challenges/new?list=${list.id}`} variant="line">
                Make it a challenge
              </LinkButton>
            )}
            <Button variant="quiet" onClick={() => setConfirm(true)}>
              Remove…
            </Button>
          </div>
        )}
        <ErrorText>{error}</ErrorText>
      </header>
      <ListRows items={items} next={progress.next} />
    </div>
  );
}
