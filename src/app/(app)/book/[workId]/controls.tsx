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
  updateCopyAction,
  updateReadAction,
} from "@/app/actions/books";
import { addToListAction, createListAction, removeFromListAction } from "@/app/actions/lists";
import { showFinishSheet } from "@/components/finish-sheet";
import { ReaderMoth } from "@/components/reader-moth";
import type { Reader } from "@/domain/friends";
import { Rating } from "@/components/rating";
import { Button, ErrorText, Field, Input, Select, Textarea } from "@/components/ui";
import type { CopyFormat, ReadingStatus } from "@/db/schema";
import { useAction } from "@/lib/use-action";
import { formatDate, STATUS_LABEL, STATUS_ORDER } from "@/lib/labels";


export function StatusControl({ workId, status, hasReads }: { workId: string; status: ReadingStatus | null; hasReads: boolean }) {
  const { pending, error, go } = useAction();
  const pick = (s: ReadingStatus) =>
    go(async () => {
      const res = await setStatusAction(workId, s);
      if (res.ok) showFinishSheet(res.data);
      return res;
    });
  return (
    <fieldset className="flex flex-col gap-2" disabled={pending}>
      <legend className="label mb-2">Status</legend>
      <div className="grid grid-cols-2 gap-1 sm:grid-cols-6">
        {STATUS_ORDER.map((s, i) => (
          <label
            key={s}
            className={`relative flex min-h-13 items-center gap-2.5 bg-lining px-3 py-2 leading-tight font-semibold hover:bg-sunk has-checked:bg-ink has-checked:text-paper has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-pin ${i < 3 ? "sm:col-span-2" : i === 3 ? "sm:col-span-3" : "col-span-2 sm:col-span-3"}`}
          >
            <input type="radio" name="status" value={s} checked={status === s} onChange={() => pick(s)} className="peer absolute inset-0 size-full cursor-pointer opacity-0" />
            <span className="size-3.5 shrink-0 rounded-full shadow-[inset_0_0_0_2px_var(--ink-2)] peer-checked:bg-pin peer-checked:shadow-none" aria-hidden />
            {STATUS_LABEL[s]}
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[15px]">
        {(status === "read" || status === "dnf") && (
          <button type="button" className="link py-1" onClick={() => go(() => startRereadAction(workId))}>
            Read it again
          </button>
        )}
        {status !== null && (
          <button type="button" className="link py-1" onClick={() => go(() => clearStatusAction(workId))}>
            Clear status
          </button>
        )}
        {status === null && hasReads && <span className="text-ink-2">No status now. Your past reads are kept below.</span>}
      </div>
      <ErrorText>{error}</ErrorText>
    </fieldset>
  );
}

/** The latest finished read's rating, up top where a reader looks first. */
export function TopRating({ workId, readId, rating }: { workId: string; readId: string | null; rating: number | null }) {
  const { pending, error, go } = useAction();
  if (!readId) return null;
  return (
    <div className="drawer flex flex-wrap items-center justify-between gap-x-6 gap-y-2 sm:px-5">
      <span className="label">Your rating</span>
      <Rating value={rating} disabled={pending} onChange={(v) => go(() => updateReadAction(workId, readId, { rating: v }))} />
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

const CONDITIONS = { new: "New", fine: "Fine", good: "Good", worn: "Worn", poor: "Poor" } as const;
type Condition = keyof typeof CONDITIONS;

type CopyView = {
  id: string;
  lentToHandle: string | null;
  format: CopyFormat;
  formatLabel: string;
  locationId: string | null;
  lentTo: string | null;
  lentAt: string | null;
  dueBackAt: string | null;
  overdue: boolean;
  condition: Condition | null;
  acquiredAt: string | null;
  notes: string | null;
  edition: string;
};
type Place = { id: string; label: string };

export function CopyCard({ workId, title, today, copy, places, friends = [] }: { workId: string; title: string; today: string; copy: CopyView; places: Place[]; friends?: Reader[] }) {
  const { pending, error, go } = useAction();
  const [mode, setMode] = useState<"idle" | "lend" | "remove" | "due" | "details">("idle");
  const [newDue, setNewDue] = useState("");
  const idle = () => setMode("idle");
  const details = [copy.condition && `${CONDITIONS[copy.condition]} condition`, copy.acquiredAt && `yours since ${formatDate(copy.acquiredAt)}`].filter(Boolean).join(", ");
  return (
    <li className="flex flex-col gap-3 bg-paper p-3.5">
      <div className="flex flex-col gap-0.5">
        <span className="font-semibold">{copy.formatLabel}</span>
        {copy.edition && <span className="text-[15px] text-ink-2">{copy.edition}</span>}
        {details && <span className="text-[15px] text-ink-2">{details}</span>}
        {copy.notes && mode !== "details" && <span className="text-[15px] whitespace-pre-line">{copy.notes}</span>}
      </div>

      {copy.lentTo && (
        <div className="flex flex-col gap-3 bg-lining p-3">
          <p className="flex items-baseline gap-2.5">
            <span className="size-2.5 shrink-0 rounded-full bg-pin" aria-hidden />
            <span>
              With{" "}
              {copy.lentToHandle ? (
                <Link href={`/u/${copy.lentToHandle}`} className="link">
                  {copy.lentTo}
                </Link>
              ) : (
                <b className="font-semibold">{copy.lentTo}</b>
              )}{" "}
              since {formatDate(copy.lentAt)}
              {copy.dueBackAt ? `, ${copy.overdue ? "was due" : "due"} ${formatDate(copy.dueBackAt)}` : ", no due date"}.
            </span>
          </p>
          {mode === "due" ? (
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                go(() => changeDueDateAction(workId, copy.id, newDue || null), idle);
              }}
            >
              <Field label="Due back">
                <Input type="date" value={newDue} min={copy.lentAt ?? undefined} onChange={(e) => setNewDue(e.target.value)} />
              </Field>
              <DueChips today={today} value={newDue} onPick={setNewDue} />
              <FormButtons label="Save" pending={pending} onCancel={idle} />
            </form>
          ) : (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Button size="sm" disabled={pending} onClick={() => go(() => returnCopyAction(workId, copy.id))}>
                Mark returned
              </Button>
              <AskBack title={title} to={copy.lentTo} dueBackAt={copy.dueBackAt} overdue={copy.overdue} />
              <button
                type="button"
                className="link py-1 text-[15px]"
                onClick={() => {
                  setNewDue(copy.dueBackAt ?? "");
                  setMode("due");
                }}
              >
                {copy.dueBackAt ? "Change due date" : "Set a due date"}
              </button>
            </div>
          )}
        </div>
      )}

      {copy.format === "physical" && (
        <Field label="Shelf" hint={places.length === 0 ? <Link href="/places" className="link">Add your rooms and shelves</Link> : undefined}>
          <Select value={copy.locationId ?? ""} disabled={pending} onChange={(e) => go(() => moveCopyAction(workId, copy.id, e.target.value || null))}>
            <option value="">Without a shelf</option>
            {places.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </Select>
        </Field>
      )}

      {mode === "lend" && <LendForm workId={workId} copyId={copy.id} today={today} friends={friends} onDone={idle} />}
      {mode === "details" && <CopyDetails workId={workId} copy={copy} today={today} onDone={idle} />}
      {mode === "remove" && (
        <div className="flex flex-col gap-3 bg-lining p-3" role="group" aria-label="Remove this copy">
          <p>
            {copy.lentTo ? (
              <>
                <b className="font-semibold">{copy.lentTo} still has this copy.</b> Removing it also removes the record of the loan.
              </>
            ) : (
              "Remove this copy from your library?"
            )}{" "}
            Your reads and notes stay.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={pending} onClick={() => go(() => removeCopyAction(workId, copy.id))}>
              Remove copy
            </Button>
            <Button size="sm" variant="line" onClick={idle}>
              Keep it
            </Button>
          </div>
        </div>
      )}
      {mode === "idle" && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {copy.format === "physical" && !copy.lentTo && (
            <Button variant="line" size="sm" onClick={() => setMode("lend")}>
              Lend it
            </Button>
          )}
          <button type="button" className="link py-1 text-[15px]" onClick={() => setMode("details")}>
            Edit details
          </button>
          <button type="button" className="link py-1 text-[15px]" onClick={() => setMode("remove")}>
            Remove
          </button>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </li>
  );
}

function FormButtons({ label, pending, onCancel }: { label: string; pending: boolean; onCancel: () => void }) {
  return (
    <div className="flex items-center gap-4">
      <Button size="sm" disabled={pending}>
        {label}
      </Button>
      <Button size="sm" type="button" variant="quiet" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}

function LendForm({ workId, copyId, today, friends, onDone }: { workId: string; copyId: string; today: string; friends: Reader[]; onDone: () => void }) {
  const { pending, error, go } = useAction();
  const [to, setTo] = useState("");
  // A friend picked from the chips; typing a name instead lends to someone outside Readmoth.
  const [friend, setFriend] = useState<Reader | null>(null);
  const [due, setDue] = useState("");
  return (
    <form
      className="flex flex-col gap-3 bg-lining p-3"
      onSubmit={(e) => {
        e.preventDefault();
        go(() => lendCopyAction(workId, copyId, { to, friendId: friend?.id ?? null, dueBack: due || null }), onDone);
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
        />
      </Field>
      {friends.length > 0 && (
        <div className="flex flex-wrap gap-1" role="group" aria-label="Lend to a friend">
          {friends.map((f) => (
            <button key={f.id} type="button" aria-pressed={friend?.id === f.id} onClick={() => setFriend(friend?.id === f.id ? null : f)} className="choice max-w-full bg-paper">
              <ReaderMoth moth={f.moth} size={24} />
              <span className="truncate">{f.name}</span>
            </button>
          ))}
        </div>
      )}
      <Field label="Due back (optional)">
        <Input type="date" value={due} min={today} onChange={(e) => setDue(e.target.value)} />
      </Field>
      <DueChips today={today} value={due} onPick={setDue} />
      <FormButtons label="Lend it" pending={pending} onCancel={onDone} />
      <ErrorText>{error}</ErrorText>
    </form>
  );
}

function CopyDetails({ workId, copy, today, onDone }: { workId: string; copy: CopyView; today: string; onDone: () => void }) {
  const { pending, error, go } = useAction();
  const [condition, setCondition] = useState<Condition | "">(copy.condition ?? "");
  const [acquiredAt, setAcquiredAt] = useState(copy.acquiredAt ?? "");
  const [notes, setNotes] = useState(copy.notes ?? "");
  return (
    <form
      className="flex flex-col gap-3 bg-lining p-3"
      onSubmit={(e) => {
        e.preventDefault();
        go(() => updateCopyAction(workId, copy.id, { condition: condition || null, acquiredAt: acquiredAt || null, notes }), onDone);
      }}
    >
      <Field label="Condition">
        <Select value={condition} onChange={(e) => setCondition(e.target.value as Condition | "")}>
          <option value="">Not noted</option>
          {Object.entries(CONDITIONS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Yours since">
        <Input type="date" value={acquiredAt} max={today} onChange={(e) => setAcquiredAt(e.target.value)} />
      </Field>
      <Field label="About this copy">
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={1000} placeholder="Signed, a gift, missing its jacket" />
      </Field>
      <FormButtons label="Save" pending={pending} onCancel={onDone} />
      <ErrorText>{error}</ErrorText>
    </form>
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
    <div className="flex flex-wrap gap-1">
      {options.map(([label, v]) => (
        <button
          key={label}
          type="button"
          aria-pressed={value === v}
          onClick={() => onPick(v)}
          className="choice bg-paper"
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
    <button type="button" onClick={share} title={text} className="link py-1 text-[15px]">
      {copied ? "Message copied. Paste it to them" : "Ask for it back"}
    </button>
  );
}

export function AddCopy({ workId, editions, places, first }: { workId: string; editions: Place[]; places: Place[]; first: boolean }) {
  const { pending, error, go, setError } = useAction();
  const [open, setOpen] = useState(false);
  const [editionId, setEditionId] = useState(editions[0]?.id ?? "");
  const [format, setFormat] = useState<CopyFormat>("physical");
  const [locationId, setLocationId] = useState("");
  const [dupe, setDupe] = useState(false);
  if (!open) {
    return (
      <Button variant={first ? "ink" : "line"} size="sm" className="self-start" onClick={() => setOpen(true)}>
        {first ? "I own it" : "Add another copy"}
      </Button>
    );
  }
  return (
    <form
      className="flex flex-col gap-3 bg-paper p-3.5"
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
            {editions.length > 1 && (
        <Field label="Edition">
          <Select value={editionId} onChange={(e) => setEditionId(e.target.value)} >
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
          <Select value={format} onChange={(e) => setFormat(e.target.value as CopyFormat)} >
            <option value="physical">Print</option>
            <option value="ebook">Ebook</option>
            <option value="audio">Audiobook</option>
          </Select>
        </Field>
        {format === "physical" && (
          <Field label="Shelf">
            <Select value={locationId} onChange={(e) => setLocationId(e.target.value)} >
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
      <div className="flex items-center gap-4">
        <Button size="sm" disabled={pending || !editionId}>
          {dupe ? "Yes, add a second copy" : "Add to my library"}
        </Button>
          <Button size="sm" type="button" variant="quiet" onClick={() => setOpen(false)}>
            Cancel
          </Button>
        </div>
    </form>
  );
}

type Read = { id: string; outcome: "in_progress" | "finished" | "dnf"; startedAt: string | null; finishedAt: string | null; rating: number | null; review: string | null };

export function ReadHistory({ workId, reads }: { workId: string; reads: Read[] }) {
  return (
    <ol className="flex flex-col gap-2">
      {reads.map((r) => (
        // A new form whenever the saved read changes, so finishing a book doesn't leave old fields behind.
        <ReadRow key={[r.id, r.outcome, r.startedAt, r.finishedAt, r.review].join("|")} workId={workId} read={r} />
      ))}
    </ol>
  );
}

function ReadRow({ workId, read }: { workId: string; read: Read }) {
  const { pending, error, go } = useAction();
  const [mode, setMode] = useState<"idle" | "edit" | "delete">("idle");
  const [startedAt, setStartedAt] = useState(read.startedAt ?? "");
  const [finishedAt, setFinishedAt] = useState(read.finishedAt ?? "");
  const [review, setReview] = useState(read.review ?? "");
  const closed = read.outcome !== "in_progress";
  const range = !closed
    ? read.startedAt
      ? `since ${formatDate(read.startedAt)}`
      : ""
    : read.finishedAt
      ? `${read.startedAt ? `${formatDate(read.startedAt)} to ` : ""}${formatDate(read.finishedAt)}`
      : "date unknown";
  // Only what was changed is sent, so nothing else on the read can be overwritten.
  const patch = {
    ...(startedAt !== (read.startedAt ?? "") && { startedAt: startedAt || null }),
    ...(closed && finishedAt !== (read.finishedAt ?? "") && { finishedAt: finishedAt || null }),
    ...(closed && review !== (read.review ?? "") && { review }),
  };
  return (
    <li className="flex flex-col gap-2 bg-paper p-3.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="font-semibold">{read.outcome === "finished" ? "Read" : read.outcome === "dnf" ? "Didn't finish" : "Reading"}</span>
        <span className="data">{range}</span>
      </div>
      {closed && <Rating value={read.rating} disabled={pending} onChange={(v) => go(() => updateReadAction(workId, read.id, { rating: v }))} />}
      {mode !== "edit" && read.review && <p className="leading-relaxed whitespace-pre-line">{read.review}</p>}
      {mode === "idle" && (
        <div className="flex gap-5 text-[15px]">
          <button type="button" className="link py-1" onClick={() => setMode("edit")}>
            {closed && !read.review ? "Write a review or change dates" : "Edit"}
          </button>
          <button type="button" className="link py-1" onClick={() => setMode("delete")}>
            Delete
          </button>
        </div>
      )}
      {mode === "delete" && (
        <div className="flex flex-col gap-3 bg-lining p-3">
          <p>Delete this read{read.review || read.rating ? ", with its rating and review" : ""}? It can&apos;t be undone.</p>
          <div className="flex gap-2">
            <Button size="sm" disabled={pending} onClick={() => go(() => deleteReadAction(workId, read.id))}>
              Delete read
            </Button>
            <Button size="sm" variant="line" onClick={() => setMode("idle")}>
              Keep it
            </Button>
          </div>
        </div>
      )}
      {mode === "edit" && (
        <form
          className="flex flex-col gap-3 pt-1"
          onSubmit={(e) => {
            e.preventDefault();
            go(() => updateReadAction(workId, read.id, patch), () => setMode("idle"));
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Started">
              <Input type="date" value={startedAt} onChange={(e) => setStartedAt(e.target.value)} />
            </Field>
            {closed && (
              <Field label={read.outcome === "dnf" ? "Stopped" : "Finished"}>
                <Input type="date" value={finishedAt} onChange={(e) => setFinishedAt(e.target.value)} />
              </Field>
            )}
          </div>
          {closed && (
            <Field label="Review">
              <Textarea value={review} onChange={(e) => setReview(e.target.value)} rows={4} maxLength={20000} />
            </Field>
          )}
          <FormButtons label="Save" pending={pending} onCancel={() => setMode("idle")} />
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
                <label className="flex min-h-11 items-center gap-3">
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={pending}
                    onChange={() => go(() => (on ? removeFromListAction(l.id, workId) : addToListAction(l.id, workId)))}
                    className="size-5"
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
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="New list" aria-label="Name of a new list" maxLength={80} />
        <Button size="sm" variant="line" disabled={pending || !name.trim()}>
          Create
        </Button>
      </form>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
