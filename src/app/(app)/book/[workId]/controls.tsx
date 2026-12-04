"use client";

import Link from "next/link";
import { useState } from "react";
import {
  addCopyAction,
  changeDueDateAction,
  clearStatusAction,
  deleteReadAction,
  lendCopyAction,
  moveCopyAction,
  removeCopyAction,
  returnCopyAction,
  setStatusAction,
  startRereadAction,
  updateReadAction,
} from "@/app/actions/books";
import { addToListAction, createListAction, removeFromListAction } from "@/app/actions/lists";
import { showFinishSheet } from "@/components/finish-sheet";
import { ReaderPlate } from "@/components/reader-plate";
import type { Reader } from "@/domain/friends";
import { Rating } from "@/components/rating";
import { Button, ErrorText, Field, Input, Select } from "@/components/ui";
import type { CopyFormat, ReadingStatus } from "@/db/schema";
import { useAction } from "@/lib/use-action";
import { formatDate, STATUS_LABEL, STATUS_ORDER } from "@/lib/labels";


export function StatusControl({ workId, status, hasReads }: { workId: string; status: ReadingStatus | null; hasReads: boolean }) {
  const { pending, error, go } = useAction();
  return (
    <div className="flex flex-col gap-2">
      <span className="label">Reading</span>
      <div role="radiogroup" aria-label="Reading status" className="flex flex-wrap gap-1.5">
        {STATUS_ORDER.map((s) => (
          <button
            key={s}
            role="radio"
            aria-checked={status === s}
            title={status === s ? "Tap again to stop tracking" : undefined}
            disabled={pending}
            onClick={() =>
              go(async () => {
                if (status === s) return clearStatusAction(workId);
                const res = await setStatusAction(workId, s);
                if (res.ok) showFinishSheet(res.data);
                return res;
              })
            }
            className="rounded-full border border-rule-strong px-3.5 py-1.5 text-[13px] text-ink-2 transition-colors hover:border-ink hover:text-ink disabled:opacity-60 aria-checked:border-ink aria-checked:bg-ink aria-checked:text-paper"
          >
            {STATUS_LABEL[s]}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-4 text-[13px] text-ink-3">
        {(status === "read" || status === "dnf") && (
          <button className="underline-offset-4 hover:text-ink hover:underline" disabled={pending} onClick={() => go(() => startRereadAction(workId))}>
            Start a re-read
          </button>
        )}
        {status === null && hasReads && <span>Not currently tracking — your past reads are kept below.</span>}
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** The latest finished read's rating, up top where a reader looks first. */
export function TopRating({ workId, readId, rating, notes }: { workId: string; readId: string | null; rating: number | null; notes: number }) {
  const { pending, error, go } = useAction();
  if (!readId && notes === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
      {readId && (
        <div className="flex items-center gap-3">
          <span className="label">Your rating</span>
          <Rating value={rating} disabled={pending} onChange={(v) => go(() => updateReadAction(workId, readId, { rating: v }))} />
        </div>
      )}
      {notes > 0 && (
        <a href="#notes" className="text-[13px] text-ink-2 underline-offset-4 hover:text-ink hover:underline">
          {notes === 1 ? "1 note" : `${notes} notes`} ↓
        </a>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

type CopyView = {
  id: string;
  lentToHandle: string | null;
  format: CopyFormat;
  formatLabel: string;
  locationId: string | null;
  place: string | null;
  lentTo: string | null;
  lentAt: string | null;
  dueBackAt: string | null;
  overdue: boolean;
  edition: string;
};
type Place = { id: string; label: string };

export function CopyCard({ workId, title, today, copy, places, friends = [] }: { workId: string; title: string; today: string; copy: CopyView; places: Place[]; friends?: Reader[] }) {
  const { pending, error, go } = useAction();
  const [mode, setMode] = useState<"idle" | "lend" | "remove" | "due">("idle");
  const [to, setTo] = useState("");
  // A friend picked from the chips; typing a name instead lends to someone outside Readmoth.
  const [friend, setFriend] = useState<Reader | null>(null);
  const [due, setDue] = useState("");
  const [newDue, setNewDue] = useState("");
  return (
    <li className="flex flex-col gap-4 border border-rule bg-paper-raised p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="text-[15px]">
            {copy.formatLabel}
            {copy.edition && <span className="text-ink-3"> · {copy.edition}</span>}
          </span>
          {copy.lentTo ? (
            <span className={`text-sm ${copy.overdue ? "text-accent" : "text-ochre"}`}>
              With{" "}
              {copy.lentToHandle ? (
                <Link href={`/u/${copy.lentToHandle}`} className="underline-offset-4 hover:underline">
                  {copy.lentTo}
                </Link>
              ) : (
                copy.lentTo
              )}{" "}
              since {formatDate(copy.lentAt)}
              {copy.dueBackAt && ` · ${copy.overdue ? "was due" : "due"} ${formatDate(copy.dueBackAt)}`}
            </span>
          ) : null}
        </div>
        {copy.format === "physical" && !copy.lentTo && mode === "idle" && (
          <Button variant="line" size="sm" onClick={() => setMode("lend")}>
            Lend
          </Button>
        )}
        {copy.lentTo && (
          <Button variant="line" size="sm" disabled={pending} onClick={() => go(() => returnCopyAction(workId, copy.id))}>
            Mark returned
          </Button>
        )}
      </div>

      {copy.lentTo && mode !== "due" && (
        <div className="-mt-1 flex flex-wrap gap-x-5 gap-y-2 text-[13px]">
          <AskBack title={title} to={copy.lentTo} dueBackAt={copy.dueBackAt} overdue={copy.overdue} />
          <button
            className="text-ink-2 underline-offset-4 hover:text-ink hover:underline"
            onClick={() => {
              setNewDue(copy.dueBackAt ?? "");
              setMode("due");
            }}
          >
            {copy.dueBackAt ? "Change due date" : "Set a due date"}
          </button>
        </div>
      )}
      {copy.lentTo && mode === "due" && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            go(() => changeDueDateAction(workId, copy.id, newDue || null), () => setMode("idle"));
          }}
        >
          <Field label="Due back">
            <Input type="date" value={newDue} min={copy.lentAt ?? undefined} onChange={(e) => setNewDue(e.target.value)} className="h-10 text-sm" />
          </Field>
          <DueChips today={today} value={newDue} onPick={setNewDue} />
          <div className="flex gap-2">
            <Button size="sm" disabled={pending}>
              Save
            </Button>
            <Button size="sm" type="button" variant="quiet" onClick={() => setMode("idle")}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      {copy.format === "physical" && (
        <Field label="Shelf">
          <Select
            value={copy.locationId ?? ""}
            disabled={pending}
            onChange={(e) => go(() => moveCopyAction(workId, copy.id, e.target.value || null))}
            className="h-9 text-sm"
          >
            <option value="">Not shelved yet</option>
            {places.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {copy.format === "physical" && places.length === 0 && (
        <p className="-mt-2 text-xs text-ink-3">
          <Link href="/places" className="underline underline-offset-2">
            Add your rooms and shelves
          </Link>{" "}
          to give books a place.
        </p>
      )}

      {mode === "lend" && (
        <form
          className="flex flex-col gap-4 border-t border-rule pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            go(() => lendCopyAction(workId, copy.id, { to, friendId: friend?.id ?? null, dueBack: due || null }), () => setMode("idle"));
          }}
        >
          <Field label="Who's borrowing it?">
            <Input
              value={friend ? friend.name : to}
              onChange={(e) => {
                setFriend(null);
                setTo(e.target.value);
              }}
              placeholder={friends.length ? "A friend below, or anyone's name" : "Their name"}
              autoFocus
              required
              maxLength={80}
              autoComplete="off"
              className="h-11 text-[15px]"
            />
          </Field>
          {friends.length > 0 && (
            <div className="-mt-2 flex flex-wrap gap-1.5" aria-label="Lend to a friend">
              {friends.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={friend?.id === f.id}
                  onClick={() => setFriend(friend?.id === f.id ? null : f)}
                  className="flex items-center gap-1.5 rounded-full border border-rule-strong py-0.5 pr-3 pl-0.5 text-[13px] text-ink-2 hover:border-ink hover:text-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper"
                >
                  <ReaderPlate plate={f.plate} size={20} />
                  {f.name}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-col gap-2">
            <Field label="Due back (optional)">
              <Input type="date" value={due} min={today} onChange={(e) => setDue(e.target.value)} className="h-10 text-sm" />
            </Field>
            <DueChips today={today} value={due} onPick={setDue} />
          </div>
          <div className="flex gap-2">
            <Button size="sm" disabled={pending}>
              Lend
            </Button>
            <Button size="sm" type="button" variant="quiet" onClick={() => setMode("idle")}>
              Cancel
            </Button>
          </div>
        </form>
      )}

      <div className="flex items-center justify-between border-t border-rule pt-3 text-[13px]">
        {mode === "remove" ? (
          <span className="flex items-center gap-3">
            <span className="text-ink-2">Remove this copy? Reading history stays.</span>
            <button className="font-medium text-accent" disabled={pending} onClick={() => go(() => removeCopyAction(workId, copy.id))}>
              Remove
            </button>
            <button className="text-ink-3" onClick={() => setMode("idle")}>
              Keep
            </button>
          </span>
        ) : (
          <button className="text-ink-3 hover:text-accent" onClick={() => setMode("remove")}>
            Remove copy
          </button>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
    </li>
  );
}

const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** One-tap due dates, counted from today. */
function DueChips({ today, value, onPick }: { today: string; value: string; onPick: (v: string) => void }) {
  const options = [
    ["In 2 weeks", addDays(today, 14)],
    ["In a month", addDays(today, 30)],
    ["In 3 months", addDays(today, 91)],
    ["No date", ""],
  ] as const;
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(([label, v]) => (
        <button
          key={label}
          type="button"
          aria-pressed={value === v}
          onClick={() => onPick(v)}
          className="rounded-full border border-rule-strong px-3 py-1 text-[12px] text-ink-2 hover:border-ink hover:text-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper"
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** A friendly nudge to send the borrower: the share sheet on phones, the clipboard elsewhere. */
function AskBack({ title, to, dueBackAt, overdue }: { title: string; to: string; dueBackAt: string | null; overdue: boolean }) {
  const [copied, setCopied] = useState(false);
  const first = to.split(" ")[0];
  const due = dueBackAt ? formatDate(dueBackAt, { year: false }) : null;
  const ask = !due ? "could I have it back when you're done with it?" : overdue ? `it was due back on ${due}. Could I have it back soon?` : `could I have it back by ${due}?`;
  const text = `Hi ${first}! Just a nudge about ${title}: ${ask} Thanks!`;
  const share = async () => {
    if (navigator.share) {
      await navigator.share({ text }).catch(() => {});
      return;
    }
    await navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(true);
  };
  return (
    <button type="button" onClick={share} title={text} className={`underline-offset-4 hover:underline ${overdue ? "font-medium text-accent" : "text-ink-2 hover:text-ink"}`}>
      {copied ? "Message copied. Paste it to them" : "Ask for it back"}
    </button>
  );
}

export function AddCopy({ workId, editions, places, first }: { workId: string; editions: Place[]; places: Place[]; first: boolean }) {
  const { pending, error, go, setError } = useAction();
  const [open, setOpen] = useState(first);
  const [editionId, setEditionId] = useState(editions[0]?.id ?? "");
  const [format, setFormat] = useState<CopyFormat>("physical");
  const [locationId, setLocationId] = useState("");
  const [dupe, setDupe] = useState(false);
  if (!open) {
    return (
      <button className="self-start text-sm text-ink-2 underline underline-offset-4 hover:text-ink" onClick={() => setOpen(true)}>
        Add another copy
      </button>
    );
  }
  return (
    <form
      className="flex flex-col gap-3 border border-dashed border-rule-strong p-4"
      onSubmit={(e) => {
        e.preventDefault();
        go(async () => {
          const res = await addCopyAction(workId, { editionId, format, locationId: format === "physical" ? locationId || null : null, allowDuplicate: dupe });
          if (!res.ok && /already own/.test(res.error)) setDupe(true);
          return res;
        }, () => {
          setDupe(false);
          setOpen(false);
          setError(null);
        });
      }}
    >
      <span className="font-serif text-lg">{first ? "I own this" : "Add a copy"}</span>
      {editions.length > 1 && (
        <Field label="Edition">
          <Select value={editionId} onChange={(e) => setEditionId(e.target.value)} className="h-9 text-sm">
            {editions.map((e) => (
              <option key={e.id} value={e.id}>
                {e.label}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Format">
          <Select value={format} onChange={(e) => setFormat(e.target.value as CopyFormat)} className="h-9 text-sm">
            <option value="physical">Print</option>
            <option value="ebook">Ebook</option>
            <option value="audio">Audiobook</option>
          </Select>
        </Field>
        {format === "physical" && (
          <Field label="Shelf">
            <Select value={locationId} onChange={(e) => setLocationId(e.target.value)} className="h-9 text-sm">
              <option value="">Decide later</option>
              {places.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2">
        <Button size="sm" disabled={pending || !editionId}>
          {dupe ? "Yes, add a second copy" : "Add to library"}
        </Button>
        {!first && (
          <Button size="sm" type="button" variant="quiet" onClick={() => setOpen(false)}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

type Read = { id: string; outcome: "in_progress" | "finished" | "dnf"; startedAt: string | null; finishedAt: string | null; rating: number | null; review: string | null };

export function ReadHistory({ workId, reads }: { workId: string; reads: Read[] }) {
  if (reads.length === 0) return <p className="text-[15px] text-ink-2">No reads recorded yet.</p>;
  return (
    <ol className="flex flex-col">
      {reads.map((r) => (
        <ReadRow key={r.id} workId={workId} read={r} />
      ))}
    </ol>
  );
}

function ReadRow({ workId, read }: { workId: string; read: Read }) {
  const { pending, error, go } = useAction();
  const [editing, setEditing] = useState(false);
  const [startedAt, setStartedAt] = useState(read.startedAt ?? "");
  const [finishedAt, setFinishedAt] = useState(read.finishedAt ?? "");
  const [review, setReview] = useState(read.review ?? "");
  const closed = read.outcome !== "in_progress";
  const range =
    read.outcome === "in_progress"
      ? read.startedAt
        ? `Started ${formatDate(read.startedAt)}`
        : "In progress"
      : [read.startedAt && formatDate(read.startedAt), read.finishedAt ? formatDate(read.finishedAt) : "date unknown"].filter(Boolean).join(" – ");
  return (
    <li className="flex flex-col gap-2 border-b border-rule py-4 first:pt-0">
      <div className="flex items-baseline justify-between gap-3">
        <span className="flex items-baseline gap-2">
          <span className="text-[15px]">{read.outcome === "finished" ? "Finished" : read.outcome === "dnf" ? "Didn't finish" : "Reading"}</span>
          <span className="num text-sm text-ink-3">{range}</span>
        </span>
        <button className="text-[13px] text-ink-3 hover:text-ink" onClick={() => setEditing((v) => !v)}>
          {editing ? "Done" : "Edit"}
        </button>
      </div>
      {closed && <Rating value={read.rating} disabled={pending} onChange={(v) => go(() => updateReadAction(workId, read.id, { rating: v }))} />}
      {!editing && read.review && <p className="font-serif text-[15px] leading-relaxed whitespace-pre-line text-ink-2">{read.review}</p>}
      {editing && (
        <form
          className="flex flex-col gap-3 pt-1"
          onSubmit={(e) => {
            e.preventDefault();
            go(() => updateReadAction(workId, read.id, { startedAt: startedAt || null, finishedAt: closed ? finishedAt || null : undefined, review }), () => setEditing(false));
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="Started">
              <Input type="date" value={startedAt} onChange={(e) => setStartedAt(e.target.value)} className="h-9 text-sm" />
            </Field>
            {closed && (
              <Field label={read.outcome === "dnf" ? "Stopped" : "Finished"}>
                <Input type="date" value={finishedAt} onChange={(e) => setFinishedAt(e.target.value)} className="h-9 text-sm" />
              </Field>
            )}
          </div>
          {closed && (
            <Field label="Review">
              <textarea value={review} onChange={(e) => setReview(e.target.value)} rows={4} className="w-full rounded-[3px] border border-rule-strong bg-paper-raised p-3 font-serif text-[15px] focus:border-ink focus:outline-none" />
            </Field>
          )}
          <div className="flex items-center justify-between">
            <Button size="sm" disabled={pending}>
              Save
            </Button>
            <button type="button" className="text-[13px] text-ink-3 hover:text-accent" onClick={() => go(() => deleteReadAction(workId, read.id))}>
              Delete this read
            </button>
          </div>
        </form>
      )}
      <ErrorText>{error}</ErrorText>
    </li>
  );
}

export function ListPicker({ workId, lists, member }: { workId: string; lists: { id: string; name: string }[]; member: string[] }) {
  const { pending, error, go } = useAction();
  const [name, setName] = useState("");
  return (
    <div className="flex flex-col gap-3">
      {lists.length > 0 && (
        <ul className="flex flex-col">
          {lists.map((l) => {
            const on = member.includes(l.id);
            return (
              <li key={l.id}>
                <label className="flex cursor-pointer items-center gap-3 py-1.5 text-[15px]">
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={pending}
                    onChange={() => go(() => (on ? removeFromListAction(l.id, workId) : addToListAction(l.id, workId)))}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  {l.name}
                </label>
              </li>
            );
          })}
        </ul>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          go(async () => {
            const res = await createListAction(name);
            if (res.ok) {
              const added = await addToListAction(res.data, workId);
              if (!added.ok) return added;
            }
            return res;
          }, () => setName(""));
        }}
      >
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="New list…" className="h-9 text-sm" maxLength={80} />
        <Button size="sm" variant="line" disabled={pending || !name.trim()}>
          Create
        </Button>
      </form>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
