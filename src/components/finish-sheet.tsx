"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { setStatusAction, updateReadAction } from "@/app/actions/books";
import { clearSquareAction, countForThemeAction, placeBookAction } from "@/app/actions/challenges";
import type { FinishChallenge, FinishSummary } from "@/domain/finish";
import { BadgeArt } from "@/components/badge-art";
import { Cover } from "@/components/cover";
import { Rating } from "@/components/rating";
import { Button, ErrorText, Field, Input, ProgressBar, Textarea } from "@/components/ui";
import { creatureName } from "@/lib/creature";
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
  if (!s.yearCount || !s.read.finishedAt) return "One more book read.";
  const year = s.read.finishedAt.slice(0, 4);
  return s.yearCount === 1 ? `Your first book of ${year}.` : `Your ${ordinal(s.yearCount)} book of ${year}.`;
}

/** Today where the reader is, as a date input writes it. */
const localToday = () => new Date().toLocaleDateString("sv-SE");
/** A finish older than this has settled into the book's history, so "not finished yet" would start a new read. */
const isFresh = (finishedAt: string | null) => finishedAt !== null && Date.parse(`${finishedAt}T12:00:00Z`) > Date.now() - 1.5 * 86_400_000;

function FinishSheet({ summary: s }: { summary: FinishSummary }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [rating, setRating] = useState(s.read.rating);
  const [startedAt, setStartedAt] = useState(s.read.startedAt ?? "");
  const [finishedAt, setFinishedAt] = useState(s.read.finishedAt ?? "");
  const [review, setReview] = useState(s.read.review ?? "");
  const [today] = useState(localToday);
  const [canUndo] = useState(() => isFresh(s.read.finishedAt));
  const { pending, error, go, setError } = useAction();
  // The dates and note the server has. Whatever way the sheet closes, anything newer is saved first.
  const saved = { startedAt: s.read.startedAt ?? "", finishedAt: s.read.finishedAt ?? "", review: s.read.review ?? "" };

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    // Start at the top, not on half a star.
    d?.querySelector<HTMLElement>("#finish-title")?.focus();
  }, []);

  const rate = (v: number | null) => {
    const before = rating;
    setRating(v);
    go(async () => {
      const res = await updateReadAction(s.workId, s.read.id, { rating: v });
      if (!res.ok) setRating(before);
      return res;
    });
  };

  const patch = () => ({
    ...(startedAt !== saved.startedAt ? { startedAt: startedAt || null } : {}),
    ...(finishedAt !== saved.finishedAt ? { finishedAt: finishedAt || null } : {}),
    ...(review.trim() !== saved.review ? { review } : {}),
  });
  const wrongDate = () => {
    if (startedAt > today || finishedAt > today) return "That day hasn't come yet. Pick today or earlier.";
    if (startedAt && finishedAt && finishedAt < startedAt) return "You can't finish a book before you start it. Check the two dates.";
    return null;
  };

  /** Saves what's new, then leaves: closing the sheet, or for the page a link in it goes to. */
  const leave = (href?: string) => {
    const out = () => {
      closeFinishSheet();
      if (href) router.push(href);
    };
    const changes = patch();
    if (Object.keys(changes).length === 0) return out();
    const wrong = wrongDate();
    if (wrong) return setError(wrong);
    go(() => updateReadAction(s.workId, s.read.id, changes), out);
  };
  const follow = (href: string) => (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    leave(href);
  };

  /** Back to reading. The dates go with the finish; the note stays with the read. */
  const undo = () =>
    go(async () => {
      if (review.trim() !== saved.review) {
        const res = await updateReadAction(s.workId, s.read.id, { review });
        if (!res.ok) return res;
      }
      return setStatusAction(s.workId, "reading");
    }, closeFinishSheet);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="finish-title"
      onCancel={(e) => {
        // Escape: save first, and stay open if that fails.
        e.preventDefault();
        if (!pending) leave();
      }}
      onClose={() => {
        // The browser can force a dialog shut on a second Escape. The note still gets saved.
        const changes = patch();
        if (Object.keys(changes).length > 0 && !wrongDate()) void updateReadAction(s.workId, s.read.id, changes);
        closeFinishSheet();
      }}
      onClick={(e) => e.target === dialog.current && !pending && leave()}
      className="finish-sheet m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto bg-paper p-0 text-ink backdrop:bg-[#0a0c0b]/60 sm:m-auto sm:max-w-xl"
    >
      <form
        className="flex flex-col gap-7 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-7"
        onSubmit={(e) => {
          e.preventDefault();
          leave();
        }}
      >
        <header className="flex items-end gap-4">
          <Cover seed={s.workId} title={s.title} authors={s.author ? [s.author] : []} url={s.coverUrl} size="sm" genre={s.genre} fill="full" className="finish-cover w-24 shrink-0 sm:w-28" />
          <div className="flex min-w-0 flex-col gap-2">
            <h2 id="finish-title" tabIndex={-1} className="outline-none display text-[1.7rem] sm:text-[2.1rem]">
              {s.title}
            </h2>
            <p className="text-[17px]">{headline(s)}</p>
          </div>
        </header>

        <section className="flex flex-col gap-2">
          <h3 className="label">How was it?</h3>
          <Rating value={rating} onChange={rate} large />
        </section>

        {s.badges.length > 0 && (
          <section className="drawer flex flex-col gap-3">
            <h3 className="label">{s.badges.every((b) => b.tier > 1) ? (s.badges.length === 1 ? "Your badge has grown" : "Your badges have grown") : s.badges.length === 1 ? "New badge" : "New badges"}</h3>
            <ul className="flex flex-col gap-3">
              {s.badges.map((b) => (
                <li key={b.id}>
                  <Link href="/badges" onClick={follow("/badges")} className="group flex items-center gap-4">
                    <BadgeArt id={b.id} tier={b.tier} size={112} className="finish-badge-in" />
                    <span className="flex flex-col">
                      <span className="text-[17px] leading-tight font-semibold group-hover:underline">
                        {b.genre}, level {b.tier}
                      </span>
                      <span className="text-[15px]">{[`Your first one, so the ${creatureName(b.id)?.toLowerCase()} has arrived.`, `Five books read. The ${creatureName(b.id)?.toLowerCase()} has grown.`, `Fifteen books read. The ${creatureName(b.id)?.toLowerCase()} is fully grown.`][b.tier - 1]}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {s.challenges.length > 0 && (
          <section className="drawer flex flex-col gap-3">
            <h3 className="label">Your challenges</h3>
            <ul className="flex flex-col gap-5">
              {s.challenges.map((c) => (
                <ChallengeLine key={c.id} workId={s.workId} c={c} onOpen={follow(`/challenges/${c.id}`)} />
              ))}
            </ul>
          </section>
        )}

        <div className="flex flex-col gap-4">
          <div className="grid gap-4 min-[420px]:grid-cols-2">
            <Field label="Started">
              <Input type="date" value={startedAt} max={finishedAt || today} onChange={(e) => setStartedAt(e.target.value)} />
            </Field>
            <Field label="Finished">
              <Input type="date" value={finishedAt} max={today} onChange={(e) => setFinishedAt(e.target.value)} />
            </Field>
          </div>
          <Field label="Your note">
            <Textarea value={review} onChange={(e) => setReview(e.target.value)} rows={3} maxLength={20_000} placeholder="What do you want to remember about it?" />
          </Field>
        </div>

        <div className="flex flex-col gap-3">
          <ErrorText>{error}</ErrorText>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <Button size="lg" disabled={pending}>
              {pending ? "Saving…" : "Done"}
            </Button>
            <div className="flex flex-wrap gap-x-5">
              {canUndo && (
                <button type="button" disabled={pending} onClick={undo} className="link min-h-11 text-[15px]">
                  Not finished yet
                </button>
              )}
              <Link href={`/book/${s.workId}`} onClick={follow(`/book/${s.workId}`)} className="link flex min-h-11 items-center text-[15px]">
                Open the book
              </Link>
            </div>
          </div>
        </div>
      </form>
    </dialog>
  );
}

function ChallengeLine({ workId, c, onOpen }: { workId: string; c: FinishChallenge; onOpen: (e: React.MouseEvent) => void }) {
  const bingo = c.kind === "bingo" ? c : null;
  // Where it is on the card now: it can move or come off without leaving the sheet.
  const [on, setOn] = useState(bingo?.stampedOn && bingo.square !== null ? { square: bingo.square, label: bingo.stampedOn } : null);
  const [changing, setChanging] = useState(false);
  // A theme only the reader can judge: their answer.
  const [fits, setFits] = useState<boolean | null>(null);
  const { pending, error, go } = useAction();
  const href = `/challenges/${c.id}`;
  const done = c.progress.done + (bingo ? Number(on !== null) - Number(bingo.stampedOn !== null) : 0) + Number(fits === true);
  const others = [...(bingo?.auto && bingo.square !== null ? [{ square: bingo.square, label: bingo.stampedOn! }] : []), ...(bingo?.squares ?? [])].filter((q) => q.square !== on?.square);
  const settle = (next: typeof on) => () => {
    setOn(next);
    setChanging(false);
  };
  return (
    <li className="flex flex-col gap-1.5">
      <Link href={href} onClick={onOpen} className="self-start text-[17px] font-semibold underline-offset-4 hover:underline">
        {c.title}
      </Link>
      <ProgressBar done={done} goal={c.progress.goal} label={c.title} />
      <span className="data">
        {done} of {plural(c.progress.goal, bingo ? "square" : "book")}
      </span>
      {c.kind === "ask" && fits === null && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[15px]">Does it fit “{c.theme}”?</span>
          <button type="button" disabled={pending} onClick={() => go(() => countForThemeAction(c.id, workId, true), () => setFits(true))} className="choice bg-paper disabled:opacity-60">
            Yes, count it
          </button>
          <button type="button" disabled={pending} onClick={() => go(() => countForThemeAction(c.id, workId, false), () => setFits(false))} className="choice bg-paper disabled:opacity-60">
            No
          </button>
        </div>
      )}
      {c.kind === "ask" && (
        <span role="status" className={fits === null ? "sr-only" : "text-[15px]"}>
          {fits === null ? "" : fits ? (done === c.progress.goal ? "Counted. Goal reached." : "Counted.") : "Left out. You can still count it on the challenge's page."}
        </span>
      )}
      {c.kind === "counts" && c.justCompleted && <span className="font-semibold">Goal reached.</span>}
      {bingo && on && (
        <div className="flex flex-wrap items-center gap-x-4">
          <span className="text-[15px]" role="status">
            It fills <b className="font-semibold">{on.label}</b>
          </span>
          {!changing && (
            <button type="button" className="link min-h-11 text-[15px]" onClick={() => setChanging(true)}>
              Change
            </button>
          )}
        </div>
      )}
      {bingo && (!on || changing) && (
        <div className="flex flex-col gap-2">
          {others.length > 0 && (
            <>
              <span className="text-[15px]">{on ? "It also fits:" : others.length === 1 ? "It fits this square:" : "It fits these squares. Pick one:"}</span>
              <div className="flex flex-wrap gap-1.5">
                {others.slice(0, 4).map((q) => (
                  <button
                    key={q.square}
                    type="button"
                    disabled={pending}
                    onClick={() => go(() => placeBookAction(c.id, q.square, workId, { move: true }), settle(q))}
                    className="choice h-auto bg-paper text-left whitespace-normal disabled:opacity-60"
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="flex flex-wrap gap-x-5">
            {on && (
              <button type="button" disabled={pending} className="link min-h-11 text-[15px]" onClick={() => go(() => clearSquareAction(c.id, on.square), settle(null))}>
                Take it off the card
              </button>
            )}
            {(on || others.length === 0) && (
              <Link href={href} onClick={onOpen} className="link flex min-h-11 items-center text-[15px]">
                {on ? "Open the card" : "Choose a square for it"}
              </Link>
            )}
          </div>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </li>
  );
}
