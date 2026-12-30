"use client";

import { useState } from "react";
import { changeGoalAction, createChallengeAction } from "@/app/actions/challenges";
import { Button, ErrorText, Field, Input, Select } from "@/components/ui";
import { CARD_SIZES, category, FREE, randomCard, rerollSquare, THEMES, type CardSize, type ThemeId } from "@/domain/bingo-categories";
import { goalTitle, MAX_TITLE } from "@/domain/challenges-titles";
import type { ChallengeKind } from "@/db/schema";
import { useAction } from "@/lib/use-action";
import { CARD_WIDTH, SQUARE, SQUARE_TEXT } from "../[id]/card-style";
import { NumberField } from "../number-field";

type Kind = Exclude<ChallengeKind, "theme">;
type Goal = { year: number; id: string; title: string; target: number; shared: boolean };

const KINDS: { kind: Kind; title: string; body: string }[] = [
  { kind: "books", title: "Reading goal", body: "Read a number of books in a year." },
  { kind: "bingo", title: "Book bingo", body: "Fill a card with books: one from before 1700, one you were given." },
  { kind: "shelf", title: "Read your shelf", body: "Only books you already own count." },
];

const SIZE_NOTE: Record<CardSize, string> = { 3: "8 books", 4: "16 books", 5: "24 books" };

/** Black when chosen, like every other choice. */
const option = "flex flex-col gap-1.5 bg-lining p-4 text-left hover:bg-sunk aria-pressed:bg-ink aria-pressed:text-paper";

export function Builder({ years, initialCard, goals }: { years: number[]; initialCard: string[]; goals: Goal[] }) {
  const [kind, setKind] = useState<Kind>("books");
  const [year, setYear] = useState(years[0]!);
  const [targets, setTargets] = useState({ books: 24, shelf: 12 });
  const [themeId, setThemeId] = useState<ThemeId>("classic");
  const [size, setSize] = useState<CardSize>(5);
  // Dealt on the server, so the first render matches; shuffles happen here.
  const [card, setCard] = useState(initialCard);
  const [title, setTitle] = useState<string | null>(null);
  const { pending, error, go } = useAction();
  const target = kind === "bingo" ? 0 : targets[kind];
  const shownTitle = title ?? (kind === "bingo" ? `${THEMES.find((t) => t.id === themeId)!.name} ${year}` : goalTitle(kind, target, year));
  // One reading goal a year: a second one changes the first.
  const existing = kind === "books" ? goals.find((g) => g.year === year) : undefined;

  const submit = () =>
    go(() =>
      existing
        ? changeGoalAction(existing.id, target)
        : createChallengeAction({
            kind,
            title: shownTitle,
            startsOn: `${year}-01-01`,
            endsOn: `${year}-12-31`,
            target: kind === "bingo" ? null : target,
            card: kind === "bingo" ? card : null,
            theme: kind === "bingo" ? themeId : null,
          }),
    );

  return (
    <div className="flex flex-col gap-10">
      <div role="group" aria-label="Kind of challenge" className="grid gap-3 sm:grid-cols-3">
        {KINDS.map((k) => (
          <button key={k.kind} type="button" aria-pressed={kind === k.kind} onClick={() => setKind(k.kind)} className={option}>
            <span className="display text-[1.4rem]">{k.title}</span>
            <span className="text-[15px]">{k.body}</span>
          </button>
        ))}
      </div>

      {kind === "bingo" && (
        <>
          <section className="flex flex-col gap-3">
            <h2 className="display text-[1.4rem]">Theme</h2>
            <div role="group" aria-label="Theme" className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={t.id === themeId}
                  onClick={() => {
                    setThemeId(t.id);
                    setCard(randomCard(t.id, size));
                  }}
                  className={option}
                >
                  <span className="font-semibold">{t.name}</span>
                  <span className="text-[15px] leading-snug">{t.blurb}</span>
                </button>
              ))}
            </div>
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
                    setSize(n);
                    setCard(randomCard(themeId, n));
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
              <p className="flex-[1_1_14rem] text-[15px]">Press a square to swap it for another.</p>
              <Button variant="line" onClick={() => setCard(randomCard(themeId, size))}>
                Shuffle all
              </Button>
            </div>
            <BingoPreview card={card} onReroll={(i) => setCard(rerollSquare(card, i, themeId))} />
          </section>
        </>
      )}

      <section className="flex max-w-2xl flex-col gap-5">
        <div className="flex flex-wrap items-end gap-4">
          {kind !== "bingo" && (
            <div className="flex flex-col gap-1.5">
              <span className="label">Books</span>
              <NumberField value={target} onChange={(n) => setTargets({ ...targets, [kind]: n })} />
            </div>
          )}
          <div className="w-32">
            <Field label="Year">
              <Select value={year} onChange={(e) => setYear(Number(e.target.value))}>
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          {!existing && (
            <div className="min-w-0 flex-[1_1_16rem]">
              <Field label="Name">
                <Input value={shownTitle} onChange={(e) => setTitle(e.target.value)} onBlur={() => title !== null && !title.trim() && setTitle(null)} maxLength={MAX_TITLE} />
              </Field>
            </div>
          )}
        </div>
        {existing && (
          <p className="bg-lining p-4 text-[17px]" role="status">
            You already have a goal for {year}: <b className="font-semibold">{existing.title}</b>.{" "}
            {existing.target === target ? "Pick another number to change it." : `This changes it to ${target}.`}
            {existing.shared && existing.target !== target && " You'll leave the shared goal and get one of your own."}
          </p>
        )}
        <div className="flex flex-col items-start gap-3">
          <Button size="lg" disabled={pending || existing?.target === target} onClick={submit}>
            {pending ? "Saving…" : existing ? "Change my goal" : "Create challenge"}
          </Button>
          <ErrorText>{error}</ErrorText>
        </div>
      </section>
    </div>
  );
}

function BingoPreview({ card, onReroll }: { card: string[]; onReroll: (square: number) => void }) {
  const size = Math.round(Math.sqrt(card.length));
  return (
    <ol className={`grid ${CARD_WIDTH[size]} gap-1 bg-lining p-1 sm:gap-1.5 sm:p-1.5`} style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }}>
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
            <button type="button" onClick={() => onReroll(i)} aria-label={`${label}. Swap it`} className={`${SQUARE[size]} bg-paper hover:bg-sunk`}>
              <span lang="en" className={SQUARE_TEXT[size]}>
                {label}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
