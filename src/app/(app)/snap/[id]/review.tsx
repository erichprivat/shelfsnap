"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  addMissedBookAction,
  confirmSpineAction,
  correctSpineAction,
  rejectSpineAction,
  rematchSnapAction,
  retrySnapAction,
  shelveSnapAction,
  undoSpineAction,
} from "@/app/actions/snap";
import { NextStepButton, useGuideOpen } from "@/components/guide-link";
import { BookLine, type BookSummary } from "@/components/book-line";
import { BookPicker } from "@/components/book-picker";
import { Button, ErrorText, LinkButton, PageHead, ProgressBar, Select } from "@/components/ui";
import type { BoundingBox } from "@/db/schema";
import { plural } from "@/lib/labels";
import { snapTally, tallyText } from "@/lib/snap-tally";
import { labelRows } from "@/lib/spine-labels";
import { useAction } from "@/lib/use-action";

type State = "matched" | "ambiguous" | "unmatched" | "duplicate" | "confirmed" | "rejected";
export type ReviewSpine = {
  id: string;
  ordinal: number;
  rawText: string;
  state: State;
  box: BoundingBox | null;
  chosen: BookSummary | null;
  candidates: BookSummary[];
  /** Where the same book also stands in this photo. */
  twin: number | null;
};

const isReady = (s: ReviewSpine) => s.state === "matched" || s.state === "confirmed";
const isOpen = (s: ReviewSpine) => s.state === "ambiguous" || s.state === "unmatched" || s.state === "duplicate";

type Props = {
  sessionId: string;
  status: string;
  error: string | null;
  place: string | null;
  placeId: string | null;
  hasPhoto: boolean;
  catalogueError: boolean;
  /** Re-run matching as soon as the page opens, without waiting for a click. */
  autoMatch?: boolean;
  spines: ReviewSpine[];
};

export function Review(props: Props) {
  const { sessionId, status, place, placeId, hasPhoto, catalogueError, autoMatch = false, spines } = props;
  const { pending, error: actionError, go } = useAction();
  const [active, setActive] = useState<number | null>(null);
  const again = `/snap${placeId ? `?place=${placeId}` : ""}`;

  if (status === "failed" || status === "processing") return <NotRead {...props} again={again} />;
  if (status === "committed") return <Shelved spines={spines} place={place} />;

  const toCheck = spines.filter(isOpen);
  const ready = spines.filter(isReady);
  const out = spines.filter((s) => s.state === "rejected");
  const tally = snapTally(spines.map((s) => s.state));
  const show = (ordinal: number) => {
    setActive(ordinal);
    document.getElementById(`spine-${ordinal}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  if (spines.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <PageHead title="No spines found" actions={<LinkButton href={again}>Take another photo</LinkButton>}>
          Move closer and hold the phone straight, so the spines fill the picture. Or add the books by name.
        </PageHead>
        <MissedBook sessionId={sessionId} spines={spines} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      <PageHead
        title={
          toCheck.length > 0 ? (
            <>
              <span className="text-pin-text">{plural(toCheck.length, "spine")}</span> to check
            </>
          ) : (
            "Nothing left to check"
          )
        }
        actions={
          <LinkButton href={again} variant="line">
            Retake photo
          </LinkButton>
        }
      >
        {place ?? "No shelf chosen"}. {tallyText(tally)}.
      </PageHead>
      <ProgressBar done={tally.recognised} goal={tally.books} label="Books recognised" className="w-full max-w-md!" />

      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
        {hasPhoto && spines.some((s) => s.box) && <Photo sessionId={sessionId} spines={spines} active={active} onPick={show} />}

        <div className="flex min-w-0 flex-col gap-3 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          {(catalogueError || toCheck.some((s) => s.state !== "duplicate")) && <MatchAgain sessionId={sessionId} catalogueError={catalogueError} auto={autoMatch} />}
          {toCheck.map((s) => (
            <Check key={s.id} sessionId={sessionId} spine={s} unreachable={catalogueError} active={active === s.ordinal} onFocus={() => setActive(s.ordinal)} />
          ))}
        </div>

        <div className="flex min-w-0 flex-col gap-6 lg:col-start-1">
          {ready.length > 0 && (
            <Group title={`${ready.length} matched`}>
              {ready.map((s) => (
                <Matched key={s.id} sessionId={sessionId} spine={s} active={active === s.ordinal} onFocus={() => setActive(s.ordinal)} />
              ))}
            </Group>
          )}
          {out.length > 0 && (
            <Group title={`${out.length} left out`}>
              {out.map((s) => (
                <LeftOut key={s.id} sessionId={sessionId} spine={s} />
              ))}
            </Group>
          )}
          <MissedBook sessionId={sessionId} spines={spines} />
        </div>
      </div>
      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 flex flex-wrap items-center gap-x-4 gap-y-2 bg-ink p-4 text-paper lg:bottom-3 lg:ml-auto lg:w-[42.2%]">
        <p className="min-w-0 flex-1 basis-36">
          <b className="num text-[1.4rem]">{ready.length}</b> ready to shelve
          {toCheck.length > 0 && <span className="block text-[15px] opacity-80">The {toCheck.length === 1 ? "one" : toCheck.length} still to check would be left out.</span>}
        </p>
        <button
          type="button"
          disabled={pending || ready.length === 0}
          onClick={() => go(() => shelveSnapAction(sessionId))}
          className="min-h-11 shrink-0 bg-paper px-4 py-2 font-semibold text-ink hover:bg-pin hover:text-on-pin disabled:pointer-events-none disabled:opacity-60"
        >
          {pending ? "Shelving…" : `Shelve ${plural(ready.length, "book")}`}
        </button>
        {actionError && (
          <p role="alert" className="basis-full font-medium">
            {actionError}
          </p>
        )}
      </div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="label px-1">{title}</h2>
      <ul className="flex flex-col gap-1">{children}</ul>
    </section>
  );
}

/** The reader's photo with a number on each spine: orange ones match the cards to check. */
function Photo({ sessionId, spines, active, onPick }: { sessionId: string; spines: ReviewSpine[]; active: number | null; onPick: (ordinal: number) => void }) {
  const marks = spines.map((s) => ({ id: s.id, box: s.box, first: isOpen(s) }));
  const small = labelRows(marks, 350);
  const large = labelRows(marks, 680);
  return (
    <figure className="relative min-w-0 self-start overflow-hidden bg-[#0a0c0b]">
      {/* eslint-disable-next-line @next/next/no-img-element -- private, auth-checked photo */}
      <img src={`/api/snaps/${sessionId}/photo`} alt="Your shelf" className="block h-auto w-full" />
      {spines.map((s) => {
        if (!s.box) return null;
        const [at, wide] = [small.get(s.id) ?? null, large.get(s.id) ?? null];
        const on = active === s.ordinal;
        // The number that was picked always shows, whatever it covers.
        const shown = on ? "z-[2] flex" : `z-[1] ${at === null ? "hidden" : "flex"} ${wide === null ? "sm:hidden" : "sm:flex"}`;
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => onPick(s.ordinal)}
            className={`absolute ${on ? "outline-3 outline-pin" : isOpen(s) ? "outline-2 outline-pin" : "hover:outline-2 hover:outline-white"}`}
            style={{ left: `${s.box.x * 100}%`, top: `${s.box.y * 100}%`, width: `${s.box.w * 100}%`, height: `${s.box.h * 100}%`, ["--at" as string]: `${at ?? 0}px`, ["--wide" as string]: `${wide ?? 0}px` }}
            aria-label={`Spine ${s.ordinal + 1}${isOpen(s) ? ", to check" : s.chosen ? `, ${s.chosen.title}` : ""}`}
          >
            <span
              aria-hidden
              className={`data absolute top-(--at) left-1/2 h-[21px] min-w-[25px] -translate-x-1/2 items-center justify-center px-1 sm:top-(--wide) ${shown} ${isOpen(s) || on ? "bg-pin text-on-pin" : s.state === "rejected" ? "bg-[#48544f] text-white" : "bg-white text-[#0a0c0b]"}`}
            >
              {s.ordinal + 1}
            </span>
          </button>
        );
      })}
    </figure>
  );
}

function reasonFor(s: ReviewSpine, unreachable: boolean) {
  if (s.state === "duplicate") {
    return s.twin !== null
      ? `Spine ${s.twin + 1} is the same book. Add this one only if you have it twice.`
      : "You already have this book. Add it only if this is a second copy.";
  }
  if (s.candidates.length > 1) return "More than one book fits what we could read. Which is it?";
  if (s.candidates.length === 1) return "Not enough of the spine was readable to be sure. Is it this one?";
  return unreachable ? "We couldn't look this one up." : "No book in the catalogue matches this.";
}

/** One spine that needs the reader: what we read, why we're unsure, and the likely book. */
function Check({ sessionId, spine, unreachable, active, onFocus }: { sessionId: string; spine: ReviewSpine; unreachable: boolean; active: boolean; onFocus: () => void }) {
  const { pending, error, go } = useAction();
  const [searching, setSearching] = useState(false);
  const twice = spine.state === "duplicate";
  const options = twice && spine.chosen ? [spine.chosen] : spine.candidates;
  const [picked, setPicked] = useState(options[0]?.editionId ?? null);
  const choice = options.find((o) => o.editionId === picked) ?? options[0];
  const no = spine.ordinal + 1;
  return (
    <section
      id={`spine-${spine.ordinal}`}
      aria-label={`Spine ${no}, to check`}
      onFocusCapture={onFocus}
      className={`drawer flex scroll-mt-24 flex-col gap-3 ${active ? "outline-3 outline-pin" : ""}`}
    >
      <h2 className="label">Spine {no} reads</h2>
      <p className="flex items-baseline gap-2.5 text-[1.2rem] leading-snug font-semibold break-words">
        <span className="size-3 shrink-0 rounded-full bg-pin" aria-hidden />
        <span className="min-w-0">{spine.rawText || "Nothing we could make out"}</span>
      </p>
      <p>{reasonFor(spine, unreachable)}</p>
      {options.length === 1 && choice && (
        <div className="bg-paper p-2">
          <BookLine book={choice} />
        </div>
      )}
      {options.length > 1 && (
        <div role="radiogroup" aria-label={`Which book is spine ${no}?`} className="flex flex-col gap-1">
          {options.map((o) => (
            <label key={o.editionId} className="flex cursor-pointer items-center gap-3 bg-paper p-2 hover:bg-sunk">
              <input type="radio" name={`pick-${spine.id}`} checked={o.editionId === choice?.editionId} onChange={() => setPicked(o.editionId)} className="ml-1 size-5 shrink-0" />
              <BookLine book={o} />
            </label>
          ))}
        </div>
      )}
      {searching ? (
        <BookPicker initialQuery={spine.rawText} pending={pending} onPick={(book) => go(() => correctSpineAction(sessionId, spine.id, book))} onCancel={() => setSearching(false)} />
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {choice && (
            <Button disabled={pending} onClick={() => go(() => confirmSpineAction(sessionId, spine.id, choice.editionId))}>
              {twice ? "Add a second copy" : "That's it"}
            </Button>
          )}
          <Button variant={choice ? "line" : "ink"} disabled={pending} onClick={() => setSearching(true)}>
            Search
          </Button>
          <Button variant="quiet" disabled={pending} onClick={() => go(() => rejectSpineAction(sessionId, spine.id))}>
            {twice ? "Leave it out" : "Not a book"}
          </Button>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </section>
  );
}

function Matched({ sessionId, spine, active, onFocus }: { sessionId: string; spine: ReviewSpine; active: boolean; onFocus: () => void }) {
  const { pending, error, go } = useAction();
  const [changing, setChanging] = useState(false);
  const title = spine.chosen?.title ?? spine.rawText;
  return (
    <li id={`spine-${spine.ordinal}`} onFocusCapture={onFocus} className={`flex scroll-mt-24 flex-col gap-3 bg-lining px-3 py-1.5 ${active ? "outline-3 outline-pin" : ""}`}>
      <div className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-2">
        <span className="data">{spine.ordinal + 1}</span>
        <span className="min-w-0 leading-snug">
          <span className="block font-semibold break-words">{title}</span>
          <span className="block truncate text-[15px] text-ink-2">{spine.chosen?.authors[0] ?? "Unknown author"}</span>
        </span>
        <Button size="sm" variant="quiet" aria-expanded={changing} aria-label={`${changing ? "Close" : "Change"} ${title}`} onClick={() => setChanging((v) => !v)}>
          {changing ? "Close" : "Change"}
        </Button>
      </div>
      {changing && (
        <div className="flex flex-col gap-3 pb-2">
          {spine.rawText && <p className="text-[15px]">The spine reads “{spine.rawText}”.</p>}
          <BookPicker pending={pending} onPick={(book) => go(() => correctSpineAction(sessionId, spine.id, book), () => setChanging(false))} />
          <Button size="sm" variant="line" className="self-start" disabled={pending} onClick={() => go(() => rejectSpineAction(sessionId, spine.id))}>
            Leave this book out
          </Button>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </li>
  );
}

function LeftOut({ sessionId, spine }: { sessionId: string; spine: ReviewSpine }) {
  const { pending, error, go } = useAction();
  const text = spine.rawText || spine.candidates[0]?.title || "A book you added";
  return (
    <li id={`spine-${spine.ordinal}`} className="flex scroll-mt-24 flex-col bg-lining px-3 py-1.5">
      <div className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-2">
        <span className="data">{spine.ordinal + 1}</span>
        <span className="min-w-0 truncate text-ink-2">{text}</span>
        <Button size="sm" variant="quiet" disabled={pending} aria-label={`Put ${text} back`} onClick={() => go(() => undoSpineAction(sessionId, spine.id))}>
          Put back
        </Button>
      </div>
      <ErrorText>{error}</ErrorText>
    </li>
  );
}

/** For books the photo didn't pick up: choose where on the shelf it stands, then find or type it. */
function MissedBook({ sessionId, spines }: { sessionId: string; spines: ReviewSpine[] }) {
  const { pending, error, go } = useAction();
  const [open, setOpen] = useState(false);
  const last = spines.length - 1;
  const [after, setAfter] = useState<string>(last >= 0 ? String(last) : "start");
  if (!open) {
    return (
      <Button variant="line" className="self-start" onClick={() => setOpen(true)}>
        {spines.length ? "Add a book we missed" : "Add a book by name"}
      </Button>
    );
  }
  const label = (s: ReviewSpine) => s.chosen?.title ?? s.rawText.slice(0, 40);
  return (
    <section className="drawer flex flex-col gap-4">
      <h2 className="display text-[1.4rem]">{spines.length ? "Add a book we missed" : "Add a book"}</h2>
      {spines.length > 0 && (
        <label className="flex flex-col gap-1.5">
          <span className="label">Where does it stand?</span>
          <Select value={after} onChange={(e) => setAfter(e.target.value)}>
            <option value="start">At the start of the shelf</option>
            {spines.map((s) => (
              <option key={s.id} value={String(s.ordinal)}>
                After {s.ordinal + 1}, {label(s)}
              </option>
            ))}
          </Select>
        </label>
      )}
      <BookPicker
        pending={pending}
        onPick={(book) => go(() => addMissedBookAction(sessionId, book, after === "start" ? null : Number(after)), () => setOpen(false))}
        onCancel={() => setOpen(false)}
      />
      <ErrorText>{error}</ErrorText>
    </section>
  );
}

/** A photo with nothing to check yet: it couldn't be read, or reading never started. */
function NotRead({ sessionId, status, error, hasPhoto, place, again }: Props & { again: string }) {
  const { pending, error: actionError, go } = useAction();
  const failed = status === "failed";
  return (
    <div className="flex flex-col gap-6">
      <PageHead title={failed ? "We couldn't read that photo" : "This photo hasn't been read yet"}>
        {failed
          ? error
          : hasPhoto
            ? `${place ? `${place}. ` : ""}Your photo arrived, but its spines haven't been read. That takes about half a minute.`
            : "It waited more than a week, so the photo was deleted. Take a new one."}
      </PageHead>
      {hasPhoto && (
        // eslint-disable-next-line @next/next/no-img-element -- private, auth-checked photo
        <img src={`/api/snaps/${sessionId}/photo`} alt="Your shelf" className="block h-auto max-h-[60vh] w-auto max-w-full self-start" />
      )}
      <div className="flex flex-wrap gap-2">
        {hasPhoto && (
          <Button disabled={pending} onClick={() => go(() => retrySnapAction(sessionId))}>
            {pending ? "Reading the spines…" : failed ? "Try again" : "Read it now"}
          </Button>
        )}
        <LinkButton href={again} variant={hasPhoto ? "line" : "ink"}>
          Take a new photo
        </LinkButton>
        <LinkButton href="/add" variant="quiet">
          Add books by name
        </LinkButton>
      </div>
      <ErrorText>{actionError}</ErrorText>
    </div>
  );
}

const WHY_NOT: Partial<Record<State, string>> = { duplicate: "You already have it", rejected: "You left it out", ambiguous: "Never checked", unmatched: "Never checked" };

/** The shelf once its books are in the library: what went in, and what didn't and why. */
function Shelved({ spines, place }: { spines: ReviewSpine[]; place: string | null }) {
  const guided = useGuideOpen();
  const added = spines.filter((s) => s.state === "confirmed");
  const rest = spines.filter((s) => s.state !== "confirmed");
  const row = (s: ReviewSpine, note?: string) => (
    <li key={s.id} className="grid grid-cols-[1.75rem_minmax(0,1fr)] items-center gap-2 bg-lining px-3 py-2">
      <span className="data">{s.ordinal + 1}</span>
      <span className="min-w-0 leading-snug">
        <span className="block font-semibold break-words">{s.chosen?.title ?? (s.rawText || "A book you added")}</span>
        <span className="block text-[15px] text-ink-2">{note ?? s.chosen?.authors[0] ?? "Unknown author"}</span>
      </span>
    </li>
  );
  return (
    <div className="flex flex-col gap-6">
      <PageHead
        title={added.length ? `${plural(added.length, "book")} shelved` : "No books shelved"}
        actions={
          <>
            {guided && <NextStepButton />}
            <LinkButton href="/snap" variant={guided ? "line" : "ink"}>
              Snap the next shelf
            </LinkButton>
            <LinkButton href="/library" variant="line">
              See your shelves
            </LinkButton>
          </>
        }
      >
        {place ? `${place}.` : added.length ? "They don't have a shelf yet. You can give them one from your library." : "This photo is done."}
      </PageHead>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {added.length > 0 && <Group title="In your library now">{added.map((s) => row(s))}</Group>}
        {rest.length > 0 && <Group title="Not added">{rest.map((s) => row(s, WHY_NOT[s.state]))}</Group>}
      </div>
    </div>
  );
}

/** Looks the spines up again from their stored text. No photo read, so it's free and works after the photo is gone. */
function MatchAgain({ sessionId, catalogueError, auto }: { sessionId: string; catalogueError: boolean; auto: boolean }) {
  const { pending, error, go } = useAction();
  const [result, setResult] = useState<string | null>(null);
  const started = useRef(false);
  const run = () =>
    go(async () => {
      setResult(null);
      const res = await rematchSnapAction(sessionId);
      if (res.ok) {
        const { matched, unreachable } = res.data;
        setResult(unreachable ? "Still can't reach the catalogue. Try again in a few minutes." : matched > 0 ? `Found ${plural(matched, "more book")}.` : "No new matches. Search for the rest by name.");
      }
      return res;
    });
  useEffect(() => {
    if (!auto || started.current) return;
    started.current = true;
    void run();
    // Once per page view; run is recreated each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1" role="status">
      <p className="min-w-0 flex-1 basis-56">
        {pending ? "Looking the open ones up in the catalogue…" : (result ?? (catalogueError ? "We read the spines but couldn't reach the book catalogue." : "We can look the open ones up once more."))}
      </p>
      <Button size="sm" variant={catalogueError ? "line" : "quiet"} disabled={pending} onClick={run}>
        Look up again
      </Button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
