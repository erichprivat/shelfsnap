"use client";

import { useEffect, useRef, useState } from "react";
import { draftCardAction } from "@/app/actions/challenges";
import { Button, ErrorText, Field, Input } from "@/components/ui";
import { CARD_SIZES, CATEGORIES, category, dealCard, FREE, isOwnSquare, MAX_SQUARE, notLookedAt, otherSquare, ownSquare, readerDecides, squaresToFill, theme as themeOf, THEMES, type CardSize, type ThemeId } from "@/domain/bingo-categories";
import { MAX_THEME } from "@/domain/challenges-titles";
import { useAction } from "@/lib/use-action";
import { CARD_WIDTH, SQUARE, SQUARE_TEXT } from "../[id]/card-style";
import { OPTION } from "./option";

const SIZE_NOTE: Record<CardSize, string> = { 3: "8 books", 4: "16 books", 5: "24 books" };

export type CardDraft = {
  /** "own": Claude drafted it from a described theme, or it's a copy with a reader's own squares. */
  theme: ThemeId | "own";
  size: CardSize;
  card: string[];
  /** Squares drafted for an own theme, to swap in. */
  pool: string[];
  /** The name that goes with it. */
  name: string;
};

const poolOf = (d: CardDraft) => (d.theme === "own" ? d.pool : themeOf(d.theme).categories);
const own = (card: string[]) => card.filter(isOwnSquare);

export function CardMaker({ draft, onChange }: { draft: CardDraft; onChange: (d: CardDraft) => void }) {
  const [describing, setDescribing] = useState(draft.theme === "own");
  const [open, setOpen] = useState<number | null>(null);
  const grid = useRef<HTMLOListElement>(null);
  const { theme, size, card } = draft;
  const set = (patch: Partial<CardDraft>) => onChange({ ...draft, ...patch });
  const put = (i: number, id: string) => set({ card: card.map((x, n) => (n === i ? id : x)) });
  const close = () => {
    if (open !== null) grid.current?.querySelector<HTMLElement>(`[data-square="${open}"]`)?.focus();
    setOpen(null);
  };

  return (
    <>
      <section className="flex flex-col gap-3">
        <h2 className="display text-[1.4rem]">Theme</h2>
        <div role="group" aria-label="Theme" className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
          <button type="button" aria-pressed={describing} onClick={() => setDescribing(true)} className={OPTION}>
            <span className="font-semibold">Your own theme</span>
            <span className="text-[15px] leading-snug">Describe it, and Claude drafts the squares.</span>
          </button>
          {THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={!describing && t.id === theme}
              onClick={() => {
                setDescribing(false);
                setOpen(null);
                // Squares the reader wrote come along to the next theme; drafted ones belong to theirs.
                onChange({ ...draft, theme: t.id, pool: [], name: t.name, card: dealCard(theme === "own" ? [] : own(card), t.categories, size) });
              }}
              className={OPTION}
            >
              <span className="font-semibold">{t.name}</span>
              <span className="text-[15px] leading-snug">{t.blurb}</span>
            </button>
          ))}
        </div>
        {describing && (
          <DescribeTheme
            again={theme === "own"}
            onDraft={(name, squares) => {
              setOpen(null);
              onChange({ theme: "own", size, name, pool: squares, card: dealCard([], squares, size) });
            }}
          />
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="display text-[1.4rem]">Size</h2>
        <div role="group" aria-label="Card size" className="flex flex-wrap gap-1.5">
          {CARD_SIZES.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={size === n}
              onClick={() => {
                setOpen(null);
                set({ size: n, card: dealCard(card, poolOf(draft), n) });
              }}
              className="choice"
            >
              {n} by {n}, {SIZE_NOTE[n]}
            </button>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="display text-[1.4rem]">Your card</h2>
        <div className={`flex flex-wrap items-center justify-between gap-3 ${CARD_WIDTH[size]}`}>
          <p className="flex-[1_1_14rem] text-[15px]">Press a square to change it, or to write your own.</p>
          <Button
            type="button"
            variant="line"
            onClick={() => {
              setOpen(null);
              set({ card: dealCard(theme === "own" ? [] : own(card), poolOf(draft), size) });
            }}
          >
            Shuffle
          </Button>
        </div>
        <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div className="flex flex-col gap-3">
            <ol ref={grid} className={`grid w-full ${CARD_WIDTH[size]} gap-1 bg-lining p-1 sm:gap-1.5 sm:p-1.5`} style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }}>
              {card.map((id, i) => {
                if (id === FREE)
                  return (
                    <li key={i} className={`${SQUARE[size]} bg-ink font-semibold text-paper`}>
                      Free
                    </li>
                  );
                const label = category(id)?.label ?? "";
                return (
                  <li key={i}>
                    <button
                      type="button"
                      data-square={i}
                      aria-pressed={open === i}
                      aria-label={`${label}. Change it`}
                      onClick={() => setOpen(open === i ? null : i)}
                      className={`${SQUARE[size]} bg-paper hover:bg-sunk ${open === i ? "outline-4 outline-pin" : ""}`}
                    >
                      <span lang="en" className={SQUARE_TEXT[size]}>
                        {label}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            <p className="text-[15px] text-ink-2">
              {card.filter((id) => id !== FREE && !readerDecides(id)).length} of {squaresToFill(card)} squares can fill themselves when you finish a book. The rest you judge.
            </p>
          </div>
          {open !== null && <SquareEditor key={open} card={card} square={open} pool={poolOf(draft)} onPut={(id) => put(open, id)} onClose={close} />}
        </div>
      </section>
    </>
  );
}

function DescribeTheme({ again, onDraft }: { again: boolean; onDraft: (name: string, squares: string[]) => void }) {
  const [text, setText] = useState("");
  const { pending, error, go } = useAction();
  const submit = () =>
    go(async () => {
      const res = await draftCardAction(text, 24);
      if (res.ok) onDraft(res.data.name, res.data.squares);
      return res;
    });
  return (
    <form
      className="drawer flex max-w-2xl flex-col items-start gap-3 sm:p-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="w-full">
        <Field label="What's your theme?" hint="A mood, a place, a season, a plan. Only this text goes to Claude.">
          <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX_THEME} placeholder="Cosy winter evenings" />
        </Field>
      </div>
      <Button disabled={pending || text.trim().length < 3}>{pending ? "Drafting…" : again ? "Draft another card" : "Draft my card"}</Button>
      <p role="status" className={pending ? "text-[15px]" : "sr-only"}>
        {pending ? "This takes about 20 seconds." : again ? "Your card is ready below." : ""}
      </p>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}

function SquareEditor({ card, square, pool, onPut, onClose }: { card: string[]; square: number; pool: string[]; onPut: (id: string) => void; onClose: () => void }) {
  const id = card[square]!;
  const label = category(id)?.label ?? "";
  const [text, setText] = useState("");
  const [find, setFind] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  // On a phone this opens below the card.
  useEffect(() => heading.current?.focus(), []);
  const labels = new Set(card.map((x) => category(x)?.label.toLowerCase()));
  const other = otherSquare(card, square, pool);
  const typed = text.replace(/\s+/g, " ").trim();
  const taken = typed !== "" && labels.has(typed.toLowerCase());
  const q = find.trim().toLowerCase();
  const all = CATEGORIES.filter((c) => !labels.has(c.label.toLowerCase()) && (!q || c.label.toLowerCase().includes(q)));
  return (
    <section
      className="drawer flex scroll-mt-20 flex-col gap-5 sm:p-5"
      aria-labelledby="editing-square"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 id="editing-square" ref={heading} tabIndex={-1} className="display scroll-mt-24 text-[1.4rem] break-words outline-none">
            {label}
          </h3>
          <p className="text-[15px] text-ink-2">
            {!readerDecides(id)
              ? "Fills itself when you finish a book that clearly fits."
              : notLookedAt(id)
                ? "Claude works out what this means when you create the card. If it can't, you place the books."
                : "Only you can tell which books fit, so you place them."}
          </p>
        </div>
        <button type="button" className="link -my-2 min-h-11 shrink-0 text-[15px]" onClick={onClose}>
          Done
        </button>
      </div>
      {other && (
        <Button type="button" variant="line" className="self-start" onClick={() => onPut(other)}>
          Swap for another
        </Button>
      )}
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!typed || taken) return;
          onPut(ownSquare(typed));
          setText("");
        }}
      >
        <Field label="Write your own">
          <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX_SQUARE} placeholder="Set in a bookshop" />
        </Field>
        <Button className="self-start" disabled={!typed || taken}>
          Use it
        </Button>
        {taken && <ErrorText>That&apos;s on the card already.</ErrorText>}
      </form>
      <div className="flex flex-col gap-2">
        <Field label="Or pick one of Readmoth's">
          <Input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search squares" />
        </Field>
        {all.length === 0 ? (
          <p>No square like that. Write it yourself above.</p>
        ) : (
          <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto">
            {all.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => onPut(c.id)} className="min-h-11 w-full bg-paper px-3 py-2 text-left text-[15px] hover:bg-sunk">
                  {c.label}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
