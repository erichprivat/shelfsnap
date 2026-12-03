"use client";

import { useState } from "react";
import { addNoteAction, deleteNoteAction, updateNoteAction } from "@/app/actions/notes";
import { Button, ErrorText, Input } from "@/components/ui";
import { useAction } from "@/lib/use-action";

export type NoteView = { id: string; body: string; page: number | null; createdAt: string; edited: boolean };

const textareaClass = "w-full rounded-[3px] border border-rule-strong bg-paper-raised p-3 font-serif text-[15px] leading-relaxed focus:border-ink focus:outline-none";

/** "p." field: digits only; an empty field means no page. */
const pageOf = (s: string) => (s.trim() ? Number(s) : null);

function NoteForm({ initial, submitLabel, onSubmit, onCancel, pending, autoFocus }: {
  initial?: { body: string; page: number | null };
  submitLabel: string;
  onSubmit: (v: { body: string; page: number | null }, reset: () => void) => void;
  onCancel?: () => void;
  pending: boolean;
  autoFocus?: boolean;
}) {
  const [body, setBody] = useState(initial?.body ?? "");
  const [page, setPage] = useState(initial?.page ? String(initial.page) : "");
  const reset = () => {
    setBody("");
    setPage("");
  };
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({ body, page: pageOf(page) }, reset);
      }}
    >
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
        }}
        rows={initial ? 4 : 3}
        maxLength={5000}
        placeholder="A thought, a line you loved, a page to come back to…"
        aria-label="Note"
        autoFocus={autoFocus}
        className={textareaClass}
      />
      <div className="flex items-center gap-3">
        <label className="flex items-center gap-1.5 text-[13px] text-ink-3">
          p.
          <span className="w-16">
            <Input value={page} onChange={(e) => setPage(e.target.value.replace(/\D/g, "").slice(0, 5))} inputMode="numeric" placeholder="—" aria-label="Page (optional)" className="h-8 px-2 text-center text-sm" />
          </span>
        </label>
        {onCancel && (
          <button type="button" onClick={onCancel} className="ml-auto text-[13px] text-ink-3 hover:text-ink">
            Cancel
          </button>
        )}
        <Button size="sm" variant="line" disabled={pending || !body.trim()} className={onCancel ? "" : "ml-auto"}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

export function BookNotes({ workId, notes }: { workId: string; notes: NoteView[] }) {
  const { pending, error, go } = useAction();
  return (
    <div className="flex flex-col gap-5">
      <NoteForm submitLabel="Add note" pending={pending} onSubmit={(v, reset) => go(() => addNoteAction(workId, v), reset)} />
      <ErrorText>{error}</ErrorText>
      {notes.length > 0 && (
        <ol className="flex flex-col">
          {notes.map((n) => (
            <NoteRow key={n.id} note={n} />
          ))}
        </ol>
      )}
    </div>
  );
}

function NoteRow({ note }: { note: NoteView }) {
  const { pending, error, go } = useAction();
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  return (
    <li className="flex flex-col gap-2 border-t border-rule py-4">
      {editing ? (
        <NoteForm
          initial={note}
          submitLabel="Save"
          autoFocus
          pending={pending}
          onCancel={() => setEditing(false)}
          onSubmit={(v) => go(() => updateNoteAction(note.id, v), () => setEditing(false))}
        />
      ) : (
        <>
          <p className="font-serif text-[16px] leading-relaxed whitespace-pre-line">{note.body}</p>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[13px] text-ink-3">
            {note.page && <span className="num">p. {note.page}</span>}
            <span>
              {note.createdAt}
              {note.edited && " · edited"}
            </span>
            <span className="ml-auto flex gap-3">
              {confirm ? (
                <>
                  <button className="font-medium text-accent" disabled={pending} onClick={() => go(() => deleteNoteAction(note.id))}>
                    Delete note
                  </button>
                  <button className="hover:text-ink" onClick={() => setConfirm(false)}>
                    Keep
                  </button>
                </>
              ) : (
                <>
                  <button className="hover:text-ink" onClick={() => setEditing(true)}>
                    Edit
                  </button>
                  <button className="hover:text-accent" onClick={() => setConfirm(true)}>
                    Delete
                  </button>
                </>
              )}
            </span>
          </div>
        </>
      )}
      <ErrorText>{error}</ErrorText>
    </li>
  );
}
