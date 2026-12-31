"use client";

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { searchBooksAction, type FoundBook } from "@/app/actions/books";
import { clearPlansAction, clearSquareAction, placeBookAction, planFromListAction } from "@/app/actions/challenges";
import { Cover } from "@/components/cover";
import { Button, ErrorText, Field, Input, Select } from "@/components/ui";
import { category, FREE, readerDecides } from "@/domain/bingo-categories";
import type { BingoBoard, BingoCandidate } from "@/domain/challenges";
import { GENRES } from "@/lib/genre";
import { formatDate, plural } from "@/lib/labels";
import { useAction } from "@/lib/use-action";
import { useLookAgain } from "@/lib/use-look-again";
import { CARD_WIDTH, SQUARE, SQUARE_TEXT } from "./card-style";

type PlanList = { id: string; name: string };
type Window = { startsOn: string; endsOn: string; today: string };
/** A book picked up, on its way to a square. `move`: it was on the card already. */
type Held = { workId: string; title: string; fits: number[]; move?: boolean };

const labelOf = (id: string) => category(id)?.label ?? "";

/**
 * The card. Press a square to choose its book, or pick a book first and then a square: with a mouse,
 * a finger or the keyboard. Covers can be dragged too.
 */
export function BingoCard({ challengeId, board, window, lists = [], readOnly = false }: { challengeId: string; board: BingoBoard; window: Window; lists?: PlanList[]; readOnly?: boolean }) {
  const [open, setOpen] = useState<number | null>(null);
  const [held, setHeld] = useState<Held | null>(null);
  const [dropOn, setDropOn] = useState<number | null>(null);
  const grid = useRef<HTMLOListElement>(null);
  const { pending, error, go } = useAction();
  // What Claude finds out about a book can put it on the card, or offer it for a square.
  useLookAgain(!readOnly && board.waiting > 0);
  const placed = new Map(board.placed.map((p) => [p.square, p]));
  const inLine = new Set(board.lines.flat());
  const celebrate = useCelebration(board.lines.length);
  const total = 2 * board.size + 2;

  const focusSquare = (i: number) => grid.current?.querySelector<HTMLElement>(`[data-square="${i}"]`)?.focus();
  const close = () => {
    if (open !== null) focusSquare(open);
    setOpen(null);
  };
  const place = (square: number, workId: string, opts: { readOn?: string; move?: boolean } = {}) =>
    go(
      () => placeBookAction(challengeId, square, workId, opts),
      () => {
        setHeld(null);
        setOpen(null);
        focusSquare(square);
      },
    );
  const clear = (square: number) =>
    go(
      () => clearSquareAction(challengeId, square),
      () => {
        setOpen(null);
        focusSquare(square);
      },
    );

  // Arrow keys walk the card, stepping over the free square.
  const walk = (e: KeyboardEvent, from: number) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -board.size, ArrowDown: board.size }[e.key];
    if (e.key === "Escape" && held) setHeld(null);
    if (!by) return;
    e.preventDefault();
    const sameRow = Math.abs(by) === 1;
    for (let to = from + by; to >= 0 && to < board.card.length; to += by) {
      if (sameRow && Math.floor(to / board.size) !== Math.floor(from / board.size)) return;
      if (board.card[to] !== FREE) return focusSquare(to);
    }
  };

  return (
    <section className="flex flex-col gap-3" aria-labelledby="card-title">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="card-title" className="display text-[1.4rem]">
          {readOnly ? "The card" : "Your card"}
        </h2>
        {board.lines.length > 0 && <span className="font-semibold">{board.lines.length === total ? "Every line complete" : `${plural(board.lines.length, "line")} complete`}</span>}
      </div>
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="drawer flex flex-col gap-4 p-2 sm:p-5">
          <div className={`relative w-full ${CARD_WIDTH[board.size]}`}>
            <ol ref={grid} className="grid gap-1 sm:gap-1.5" style={{ gridTemplateColumns: `repeat(${board.size}, minmax(0, 1fr))` }} aria-label="Bingo card">
              {board.card.map((id, i) => {
                if (id === FREE)
                  return (
                    <li key={i} className={`${SQUARE[board.size]} bg-ink text-[15px] font-semibold text-paper`}>
                      Free
                    </li>
                  );
                const label = labelOf(id);
                const p = placed.get(i);
                const fits = held?.fits.includes(i) && !p;
                return (
                  <li key={i}>
                    <button
                      type="button"
                      data-square={i}
                      disabled={readOnly}
                      aria-pressed={readOnly ? undefined : open === i}
                      aria-label={`${label}${p ? `: ${p.title}, ${p.counts ? "read" : "planned"}` : ""}${inLine.has(i) ? ", in a complete line" : ""}${fits ? `. ${held!.title} fits here` : ""}`}
                      onKeyDown={(e) => walk(e, i)}
                      onClick={() => (held ? place(i, held.workId, { move: held.move }) : setOpen(open === i ? null : i))}
                      onDragOver={(e) => {
                        if (!held) return;
                        e.preventDefault();
                        setDropOn(i);
                      }}
                      onDragLeave={() => setDropOn((d) => (d === i ? null : d))}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDropOn(null);
                        if (held) place(i, held.workId, { move: held.move });
                      }}
                      className={`${SQUARE[board.size]} bg-paper text-ink disabled:cursor-default ${readOnly ? "" : "hover:bg-sunk"} ${
                        open === i || dropOn === i ? "outline-4 outline-pin" : fits || (!held && inLine.has(i)) ? "outline-3 outline-ink" : ""
                      }`}
                    >
                      {p ? (
                        <PlacedBook book={p} label={label} />
                      ) : (
                        <span lang="en" className={SQUARE_TEXT[board.size]}>
                          {label}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ol>
            {celebrate && <Celebration all={board.lines.length === total} />}
          </div>
          {!readOnly && (
            <p className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[15px]">
              <span className="flex items-center gap-2">
                <span className="size-3.5 rounded-full bg-pin" aria-hidden /> Read, so it counts
              </span>
              <span>Without a pin: planned, counts once you finish it</span>
            </p>
          )}
          <ErrorText>{error}</ErrorText>
        </div>

        {!readOnly &&
          (open !== null ? (
            <SquarePicker
              key={open}
              square={open}
              label={labelOf(board.card[open]!)}
              judged={readerDecides(board.card[open]!)}
              placed={placed.get(open) ?? null}
              finished={board.finished}
              planned={board.planned}
              window={window}
              pending={pending}
              onPick={(workId, readOn) => place(open, workId, { readOn })}
              onClear={() => clear(open)}
              onMove={(b) => {
                setHeld({ workId: b.workId, title: b.title, fits: b.fits, move: true });
                close();
              }}
              onClose={close}
            />
          ) : (
            <div className="flex min-w-0 flex-col gap-3">
              <Tray finished={board.finished} planned={board.planned} held={held} onHold={setHeld} />
              {lists.length > 0 && !held && <PlanFromList challengeId={challengeId} lists={lists} />}
            </div>
          ))}
      </div>
    </section>
  );
}

function PlacedBook({ book, label }: { book: BingoBoard["placed"][number]; label: string }) {
  return (
    <>
      <Cover
        seed={book.workId}
        title={book.title}
        authors={book.author ? [book.author] : []}
        url={book.coverUrl}
        size="sm"
        genre={book.genre}
        fill={book.counts ? "full" : "blank"}
        className={`absolute! inset-0 aspect-auto! h-full w-full ${book.counts ? "" : "opacity-60 grayscale"}`}
      />
      {book.counts && <span className="bingo-stamp absolute top-1.5 right-1.5 size-4 rounded-full bg-pin outline-2 outline-label sm:size-5" aria-hidden />}
      <span className="absolute inset-x-0.5 bottom-0.5 bg-label px-0.5 py-0.5 text-[11px] leading-[1.1] sm:inset-x-1 sm:bottom-1 sm:px-1 sm:leading-tight text-label-ink sm:text-[13px]">
        <span lang="en" className="line-clamp-3 hyphens-auto [hyphenate-limit-chars:9_4_4] [overflow-wrap:anywhere] sm:line-clamp-2">{label}</span>
      </span>
    </>
  );
}

/** True for a moment after a line is completed, not on first load. */
function useCelebration(lines: number) {
  const seen = useRef(lines);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (lines <= seen.current) {
      seen.current = lines;
      return;
    }
    seen.current = lines;
    // Celebrating is a response to the server's answer, which arrives as new props.
    setOn(true);
    const t = setTimeout(() => setOn(false), 2200);
    return () => clearTimeout(t);
  }, [lines]);
  return on;
}

const CONFETTI = Object.values(GENRES).flatMap((g) => [g.deep, g.pale]);

function Celebration({ all }: { all: boolean }) {
  const pieces = Array.from({ length: 36 }, (_, i) => {
    const angle = (i / 36) * Math.PI * 2;
    const dist = 120 + ((i * 53) % 90);
    return {
      key: i,
      style: {
        background: CONFETTI[i % CONFETTI.length],
        "--dx": `${Math.cos(angle) * dist}px`,
        "--dy": `${Math.sin(angle) * dist - 40}px`,
        "--rot": `${(i * 97) % 720}deg`,
        animationDelay: `${(i % 6) * 25}ms`,
      } as CSSProperties,
    };
  });
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center" role="status">
      {pieces.map((p) => (
        <span key={p.key} className="bingo-confetti absolute h-3 w-2" style={p.style} />
      ))}
      <span className="display bingo-banner bg-ink px-5 py-3 text-3xl text-paper sm:text-5xl">{all ? "Full card" : "Bingo"}</span>
    </div>
  );
}

function SquarePicker({
  square,
  label,
  judged,
  placed,
  finished,
  planned,
  window,
  pending,
  onPick,
  onClear,
  onMove,
  onClose,
}: {
  square: number;
  label: string;
  judged: boolean;
  placed: BingoBoard["placed"][number] | null;
  finished: BingoCandidate[];
  planned: BingoCandidate[];
  window: Window;
  pending: boolean;
  onPick: (workId: string, readOn?: string) => void;
  onClear: () => void;
  onMove: (book: BingoBoard["placed"][number]) => void;
  onClose: () => void;
}) {
  // A book not finished during the challenge yet: ask before planning it, since a newcomer has often read it already.
  const [asking, setAsking] = useState<{ workId: string; title: string } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // Opening a square moves on to choosing its book; on a phone that is further down the page.
  useEffect(() => {
    heading.current?.focus();
  }, [asking]);
  const pick = (workId: string, title: string) => (finished.some((b) => b.workId === workId) ? onPick(workId) : setAsking({ workId, title }));
  const fits = (b: BingoCandidate) => b.fits.includes(square);
  const finishedFit = finished.filter(fits);
  const plannedFit = planned.filter(fits);
  return (
    <section
      className="drawer flex scroll-mt-20 flex-col gap-5 sm:p-5"
      aria-labelledby="square-title"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 id="square-title" ref={heading} tabIndex={-1} className="display scroll-mt-24 text-[1.4rem] outline-none">
          {asking ? `Have you read ${asking.title} already?` : label}
        </h3>
        <button type="button" className="link -my-2 min-h-11 shrink-0 text-[15px]" onClick={onClose}>
          Close
        </button>
      </div>
      {asking ? (
        <AlreadyRead window={window} pending={pending} onAnswer={(readOn) => onPick(asking.workId, readOn)} onBack={() => setAsking(null)} />
      ) : (
        <>
          {placed ? (
            <div className="flex flex-col items-start gap-2 bg-paper p-3.5">
              <p>
                <b className="font-semibold">{placed.title}</b> is on this square.{" "}
                {placed.auto ? "You read it and it fits, so Readmoth put it here." : placed.counts ? "You read it, so it counts." : "It counts once you finish it during the challenge."}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button variant="line" size="sm" disabled={pending} onClick={() => onMove(placed)}>
                  Move it
                </Button>
                <Button variant="line" size="sm" disabled={pending} onClick={onClear}>
                  Take it off
                </Button>
              </div>
            </div>
          ) : (
            judged && <p className="text-[15px] text-ink-2">Readmoth can&apos;t tell which books fit here. You decide.</p>
          )}
          {finishedFit.length > 0 && <Choices title="Read, and it fits" books={finishedFit} read onPick={pick} disabled={pending} />}
          {plannedFit.length > 0 && <Choices title="Fits, not read yet" books={plannedFit} onPick={pick} disabled={pending} />}
          {finished.length > finishedFit.length && (
            <Choices title={finishedFit.length || judged ? "Books you've read" : "Books you've read, if you think one fits"} books={finished.filter((b) => !fits(b))} read onPick={pick} disabled={pending} />
          )}
          {planned.length > plannedFit.length && <Choices title="Plan one from your library" books={planned.filter((b) => !fits(b))} onPick={pick} disabled={pending} />}
          <Search onPick={pick} disabled={pending} />
        </>
      )}
    </section>
  );
}

/** "Have you read it already?" Yes logs it as finished on a day inside the challenge, so it counts. */
function AlreadyRead({ window, pending, onAnswer, onBack }: { window: Window; pending: boolean; onAnswer: (readOn?: string) => void; onBack: () => void }) {
  const latest = window.today < window.endsOn ? window.today : window.endsOn;
  const [day, setDay] = useState(latest);
  const started = window.today >= window.startsOn;
  const inside = day >= window.startsOn && day <= latest;
  return (
    <div className="flex flex-col items-start gap-5">
      {started && (
        <div className="flex flex-col items-start gap-3">
          <Field label="Finished on" hint={`Between ${formatDate(window.startsOn)} and ${formatDate(latest)}. If you read it earlier, plan it: it counts when you read it again.`}>
            <Input type="date" value={day} min={window.startsOn} max={latest} onChange={(e) => setDay(e.target.value)} />
          </Field>
          <Button disabled={pending || !inside} onClick={() => onAnswer(day)}>
            Yes, it counts
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="line" disabled={pending} onClick={() => onAnswer()}>
          Not yet, plan it
        </Button>
        <Button variant="quiet" onClick={onBack}>
          Pick another book
        </Button>
      </div>
    </div>
  );
}

const FIRST = 6;

function BookOption({ b, read, disabled, onPick }: { b: { workId: string; title: string; author: string | null; coverUrl: string | null; genre?: BingoCandidate["genre"] }; read?: boolean; disabled: boolean; onPick: (workId: string, title: string) => void }) {
  return (
    <li>
      <button type="button" disabled={disabled} onClick={() => onPick(b.workId, b.title)} className="flex min-h-11 w-full items-center gap-3 bg-paper p-2 text-left hover:bg-sunk disabled:opacity-60">
        <Cover seed={b.workId} title={b.title} authors={b.author ? [b.author] : []} url={b.coverUrl} size="sm" genre={b.genre} fill={read ? "full" : "blank"} className="w-9 shrink-0" />
        <span className="flex min-w-0 flex-col">
          <span className="line-clamp-2 leading-tight font-semibold">{b.title}</span>
          {b.author && <span className="truncate text-[15px] text-ink-2">{b.author}</span>}
        </span>
      </button>
    </li>
  );
}

function Choices({ title, books, read, onPick, disabled }: { title: string; books: BingoCandidate[]; read?: boolean; onPick: (workId: string, title: string) => void; disabled: boolean }) {
  const [shown, setShown] = useState(FIRST);
  return (
    <div className="flex flex-col gap-2">
      <h4 className="label">{title}</h4>
      <ul className="flex flex-col gap-1">
        {books.slice(0, shown).map((b) => (
          <BookOption key={b.workId} b={b} read={read} disabled={disabled} onPick={onPick} />
        ))}
      </ul>
      {books.length > shown && (
        <button type="button" className="link min-h-11 self-start text-[15px]" onClick={() => setShown(shown + 30)}>
          Show more ({books.length - shown})
        </button>
      )}
    </div>
  );
}

/** Plan a book that isn't in the library yet. */
function Search({ onPick, disabled }: { onPick: (workId: string, title: string) => void; disabled: boolean }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<FoundBook[] | null>(null);
  const { pending, error, go } = useAction();
  return (
    <div className="flex flex-col gap-2">
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          go(async () => {
            const res = await searchBooksAction(q);
            if (res.ok) setFound(res.data);
            return res;
          });
        }}
      >
        <div className="min-w-0 flex-1">
          <Field label="Or find any book">
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Title or author" />
          </Field>
        </div>
        <Button variant="line" className="min-h-12" disabled={pending || q.trim().length < 2}>
          {pending ? "Looking…" : "Search"}
        </Button>
      </form>
      <ErrorText>{error}</ErrorText>
      {found && found.length === 0 && <p>Nothing found.</p>}
      {found && found.length > 0 && (
        <ul className="flex flex-col gap-1">
          {found.slice(0, 8).map((b) => (
            <BookOption key={b.workId} b={{ workId: b.workId, title: b.title, author: b.authors[0] ?? null, coverUrl: b.coverUrl }} disabled={disabled} onPick={onPick} />
          ))}
        </ul>
      )}
    </div>
  );
}

/** Puts a reading list's unread books on the open squares they fit, all at once. */
function PlanFromList({ challengeId, lists }: { challengeId: string; lists: PlanList[] }) {
  const [list, setList] = useState(lists[0]!.id);
  const [done, setDone] = useState<{ squares: number[]; left: number } | null>(null);
  const { pending, error, go } = useAction();
  return (
    <section className="drawer flex flex-col gap-3 sm:p-5" aria-labelledby="plan-title">
      <h3 id="plan-title" className="display text-[1.4rem]">
        Plan from a list
      </h3>
      <p className="text-[15px]">Puts the books you haven&apos;t read yet on open squares they fit.</p>
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setDone(null);
          go(async () => {
            const res = await planFromListAction(challengeId, list);
            if (res.ok) setDone({ squares: res.data.placed.map((p) => p.square), left: res.data.left });
            return res;
          });
        }}
      >
        <div className="min-w-0 flex-1">
          <Field label="List">
            <Select value={list} onChange={(e) => (setList(e.target.value), setDone(null))}>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Button variant="line" className="min-h-12" disabled={pending}>
          {pending ? "Planning…" : "Plan them"}
        </Button>
      </form>
      <div role="status">
        {done && (
          <p className="text-[15px]">
            {done.squares.length > 0 ? `${plural(done.squares.length, "book")} planned.` : "None of them clearly fit an open square."}
            {done.squares.length > 0 && done.left > 0 && ` No open square clearly fits the other ${done.left}.`}
          </p>
        )}
      </div>
      {done && done.squares.length > 0 && (
        <button type="button" disabled={pending} className="link min-h-11 self-start text-[15px]" onClick={() => go(() => clearPlansAction(challengeId, done.squares), () => setDone(null))}>
          Undo
        </button>
      )}
      <ErrorText>{error}</ErrorText>
    </section>
  );
}

/** Books to put on the card: pick one, then its square. The ones that fit most squares come first. */
function Tray({ finished, planned, held, onHold }: { finished: BingoCandidate[]; planned: BingoCandidate[]; held: Held | null; onHold: (b: Held | null) => void }) {
  const [tab, setTab] = useState<"finished" | "planned">(finished.length ? "finished" : "planned");
  const books = tab === "finished" ? finished : planned;
  return (
    <section className="drawer flex min-w-0 flex-col gap-4 sm:p-5" aria-labelledby="tray-title">
      <h3 id="tray-title" className="display text-[1.4rem]">
        {held?.move ? "Move a book" : "Put a book on it"}
      </h3>
      {!held && <p className="text-[15px]">Books you finish go on the card by themselves when it&apos;s clear they fit. You can move them or take them off.</p>}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Which books">
        {(["finished", "planned"] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            onClick={() => {
              setTab(t);
              onHold(null);
            }}
            className="choice bg-paper aria-pressed:bg-ink"
          >
            {t === "finished" ? "Read" : "To read"} <span className="num">{(t === "finished" ? finished : planned).length}</span>
          </button>
        ))}
      </div>
      <p className="text-[15px]" role="status">
        {held
          ? `${held.title}: ${held.fits.length ? `fits ${plural(held.fits.length, "square")}, outlined on the card.` : `no ${held.move ? "other open " : ""}square fits by its details, but you decide.`} Now press a square.`
          : books.length > 0
            ? "Press a square, or pick a book here first."
            : tab === "finished"
              ? "Books you finish during the challenge show up here."
              : "There are no unread books in your library."}
      </p>
      {held?.move && (
        <Button variant="line" size="sm" className="self-start" onClick={() => onHold(null)}>
          Leave it where it is
        </Button>
      )}
      {books.length > 0 && !held?.move && (
        <ul className="grid max-h-[26rem] grid-cols-[repeat(auto-fill,minmax(3.5rem,1fr))] gap-2 overflow-y-auto p-1">
          {books.slice(0, 60).map((b) => (
            <li key={b.workId}>
              <button
                type="button"
                draggable
                aria-pressed={held?.workId === b.workId}
                aria-label={`${b.title}${b.fits.length ? `, fits ${plural(b.fits.length, "square")}` : ""}`}
                title={b.title}
                onClick={() => onHold(held?.workId === b.workId ? null : b)}
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/plain", b.workId);
                  e.dataTransfer.effectAllowed = "copy";
                  onHold(b);
                }}
                onDragEnd={() => onHold(null)}
                className="relative block w-full cursor-grab outline-offset-2 active:cursor-grabbing aria-pressed:outline-4 aria-pressed:outline-pin"
              >
                <Cover seed={b.workId} title={b.title} authors={b.author ? [b.author] : []} url={b.coverUrl} size="sm" genre={b.genre} fill={tab === "finished" ? "full" : "blank"} />
                {b.fits.length > 0 && (
                  <span className="num absolute right-1 bottom-1 flex size-5 items-center justify-center rounded-full bg-ink text-xs font-semibold text-paper" aria-hidden>
                    {b.fits.length}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
