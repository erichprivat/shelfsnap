"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { updateReadAction } from "@/app/actions/books";
import { placeBookAction } from "@/app/actions/challenges";
import type { FinishChallenge, FinishSummary } from "@/domain/finish";
import { BadgeArt } from "@/components/badge-art";
import { Cover } from "@/components/cover";
import { Rating } from "@/components/rating";
import { Button, ErrorText, Field, Input, ProgressBar } from "@/components/ui";
import { plural } from "@/lib/labels";
import { useAction } from "@/lib/use-action";

// One sheet for the whole app: whichever control marks a book read hands its summary here.
let shown: FinishSummary | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Opens the finish sheet for a book that was just marked read. */
export function showFinishSheet(summary: FinishSummary | null | void) {
  if (!summary) return;
  shown = summary;
  emit();
}

function closeFinishSheet() {
  shown = null;
  emit();
}

/** Mounted once in the app layout. */
export function FinishSheetHost() {
  const summary = useSyncExternalStore(subscribe, () => shown, () => null);
  return summary ? <FinishSheet key={summary.read.id} summary={summary} /> : null;
}

export function ordinal(n: number) {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${{ 1: "st", 2: "nd", 3: "rd" }[n % 10] ?? "th"}`;
}

function headline(s: FinishSummary) {
  if (!s.yearCount || !s.read.finishedAt) return "Another one for the shelf.";
  const year = s.read.finishedAt.slice(0, 4);
  return s.yearCount === 1 ? `Your first book of ${year}.` : `Your ${ordinal(s.yearCount)} book of ${year}.`;
}

function FinishSheet({ summary: s }: { summary: FinishSummary }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [rating, setRating] = useState(s.read.rating);
  const [finishedAt, setFinishedAt] = useState(s.read.finishedAt ?? "");
  const [review, setReview] = useState(s.read.review ?? "");
  const { pending, error, go } = useAction();

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);

  const rate = (v: number | null) => {
    setRating(v);
    go(() => updateReadAction(s.workId, s.read.id, { rating: v }));
  };

  const changed = finishedAt !== (s.read.finishedAt ?? "") || review.trim() !== (s.read.review ?? "");
  const done = () => {
    if (!changed) return closeFinishSheet();
    go(() => updateReadAction(s.workId, s.read.id, { finishedAt: finishedAt || null, review }), closeFinishSheet);
  };

  return (
    <dialog
      ref={dialog}
      aria-labelledby="finish-title"
      onClose={closeFinishSheet}
      onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      className="finish-sheet m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-[10px] border border-rule-strong bg-paper p-0 text-ink shadow-2xl backdrop:bg-ink/40 sm:m-auto sm:max-w-lg sm:rounded-[6px]"
    >
      <form
        method="dialog"
        className="flex flex-col gap-6 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-7"
        onSubmit={(e) => {
          e.preventDefault();
          done();
        }}
      >
        <div className="mx-auto -mt-2 h-1 w-10 rounded-full bg-rule-strong sm:hidden" aria-hidden />
        <header className="flex items-center gap-4">
          <div className="relative w-16 shrink-0">
            <Cover seed={s.workId} title={s.title} authors={s.author ? [s.author] : []} url={s.coverUrl} size="sm" />
            <span className="bingo-stamp absolute -right-3 -bottom-2 -rotate-12 rounded-[3px] border-2 border-moss bg-paper px-1.5 py-0.5 text-[11px] font-bold tracking-[0.12em] text-moss">READ</span>
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="label">Finished</span>
            <h2 id="finish-title" className="font-serif text-2xl leading-tight">
              {s.title}
            </h2>
            <p className="text-sm text-ink-2">{headline(s)}</p>
          </div>
        </header>

        <section className="flex flex-col items-center gap-1.5 border-y border-rule py-5">
          <span className="font-serif text-lg">How was it?</span>
          <Rating value={rating} onChange={rate} large />
        </section>

        {s.badges.length > 0 && (
          <section className="flex flex-col gap-3">
            <span className="label">{s.badges.length === 1 ? "New badge" : "New badges"}</span>
            <ul className="flex flex-col gap-3">
              {s.badges.map((b) => (
                <li key={b.id}>
                  <Link href="/badges" onClick={closeFinishSheet} className="group flex items-center gap-4">
                    <BadgeArt id={b.id} tier={b.tier} size={64} className="finish-badge-in" />
                    <span className="flex flex-col">
                      <span className="font-serif text-lg leading-tight group-hover:underline">
                        {b.art} · {b.tierName}
                      </span>
                      <span className="text-sm text-ink-2">{b.tier === 1 ? `Your first ${b.genre.toLowerCase()} book.` : `${b.genre}: ${b.tier === 2 ? "five" : "fifteen"} books read.`}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {s.challenges.length > 0 && (
          <section className="flex flex-col gap-3">
            <span className="label">Your challenges</span>
            <ul className="flex flex-col gap-3">
              {s.challenges.map((c) => (
                <ChallengeLine key={c.id} workId={s.workId} c={c} />
              ))}
            </ul>
          </section>
        )}

        <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
          <Field label="Finished on">
            <Input type="date" value={finishedAt} onChange={(e) => setFinishedAt(e.target.value)} className="h-10 text-sm" />
          </Field>
          <Field label="A line to remember it by">
            <textarea
              value={review}
              onChange={(e) => setReview(e.target.value)}
              rows={2}
              placeholder="Optional"
              className="w-full rounded-[3px] border border-rule-strong bg-paper-raised p-2.5 font-serif text-[15px] focus:border-ink focus:outline-none"
            />
          </Field>
        </div>

        <ErrorText>{error}</ErrorText>
        <div className="flex items-center justify-between gap-3">
          <Link href={`/book/${s.workId}`} onClick={closeFinishSheet} className="text-sm text-ink-3 underline-offset-4 hover:text-ink hover:underline">
            Open the book
          </Link>
          <Button disabled={pending}>{changed ? "Save" : "Done"}</Button>
        </div>
      </form>
    </dialog>
  );
}

function ChallengeLine({ workId, c }: { workId: string; c: FinishChallenge }) {
  const [placed, setPlaced] = useState<string | null>(null);
  const { pending, error, go } = useAction();
  const title = (
    <Link href={`/challenges/${c.id}`} className="font-serif text-[17px] hover:underline">
      {c.title}
    </Link>
  );

  if (c.kind === "counts") {
    return (
      <li className="flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-3">
          {title}
          <span className="num text-sm text-ink-2">
            {c.progress.done} of {plural(c.progress.goal, "book")}
          </span>
        </div>
        <ProgressBar done={c.progress.done} goal={c.progress.goal} />
        {c.justCompleted && <span className="text-sm font-medium text-moss">Goal reached. Well read!</span>}
      </li>
    );
  }

  const stamped = c.stampedOn ?? placed;
  const squares = c.progress.done + (placed ? 1 : 0);
  return (
    <li className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        {title}
        <span className="num text-sm text-ink-2">
          {squares} of {c.progress.goal} squares
        </span>
      </div>
      {stamped ? (
        <span className="text-sm text-moss">Stamped “{stamped}”</span>
      ) : c.squares.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm text-ink-2">It fits {c.squares.length === 1 ? "a square" : "these squares"}. Stamp one:</span>
          <div className="flex flex-wrap gap-1.5">
            {c.squares.slice(0, 4).map((q) => (
              <button
                key={q.square}
                type="button"
                disabled={pending}
                onClick={() => go(() => placeBookAction(c.id, q.square, workId), () => setPlaced(q.label))}
                className="rounded-full border border-rule-strong px-3 py-1 text-[13px] text-ink-2 hover:border-moss hover:text-moss disabled:opacity-60"
              >
                {q.label}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <Link href={`/challenges/${c.id}`} className="text-sm text-ink-3 hover:text-ink">
          Put it on a square yourself →
        </Link>
      )}
      <ErrorText>{error}</ErrorText>
    </li>
  );
}
