"use client";

import { useState } from "react";
import { changeGoalAction, createChallengeAction, understandThemeAction } from "@/app/actions/challenges";
import { Button, ErrorText, Field, Input, Select } from "@/components/ui";
import type { ChallengeKind } from "@/db/schema";
import { customTitle, goalTitle, MAX_TITLE } from "@/domain/challenges-titles";
import { useAction } from "@/lib/use-action";
import { NumberField } from "../number-field";
import { CardMaker, type CardDraft } from "./card-maker";
import type { ListChoice, ListDraft } from "./list-draft";
import { ListMaker } from "./list-maker";
import { OPTION } from "./option";
import { ThemeMaker, type ThemeDraft } from "./theme-maker";

export type Kind = Exclude<ChallengeKind, "theme">;
type Goal = { year: number; id: string; title: string; target: number; shared: boolean };

const KINDS: { kind: Kind; title: string; body: string }[] = [
  { kind: "books", title: "Reading goal", body: "Read a number of books in a year." },
  { kind: "bingo", title: "Book bingo", body: "Fill a card with books, on a theme of ours or your own." },
  { kind: "list", title: "Reading list", body: "Read the books on one of your lists, alone or with friends." },
  { kind: "custom", title: "Your own theme", body: "Five Japanese novels by June. You say what counts." },
  { kind: "shelf", title: "Read your shelf", body: "Only books you already own count." },
];

export type Start = { kind: Kind; card: CardDraft; list: ListDraft; theme: ThemeDraft; title: string | null };

export function Builder({ years, today, inThreeMonths, goals, lists, start }: { years: number[]; today: string; inThreeMonths: string; goals: Goal[]; lists: ListChoice[]; start: Start }) {
  const [kind, setKind] = useState<Kind>(start.kind);
  const [year, setYear] = useState(years[0]!);
  const [targets, setTargets] = useState({ books: 24, shelf: 12 });
  const [card, setCard] = useState(start.card);
  const [list, setList] = useState(start.list);
  const [theme, setTheme] = useState(start.theme);
  // Goals run for a year. A card does too unless it's given dates; a list or theme starts today.
  const [ownDates, setOwnDates] = useState(false);
  const [dates, setDates] = useState({ from: today, to: inThreeMonths });
  const [title, setTitle] = useState(start.title);
  const { pending, error, go } = useAction();

  const dated = kind === "list" || kind === "custom" || (kind === "bingo" && ownDates);
  const startsOn = dated ? dates.from : `${year}-01-01`;
  const endsOn = dated ? dates.to : `${year}-12-31`;
  const target = kind === "bingo" ? 0 : kind === "list" ? (list.any ?? list.picked.length) : kind === "custom" ? theme.target : targets[kind];
  const suggested =
    kind === "bingo" ? (dated ? card.name : `${card.name} ${year}`) : kind === "list" ? list.name || "Reading list" : kind === "custom" ? customTitle(target, theme.text || "books") : goalTitle(kind, target, year);
  const shownTitle = title ?? suggested;
  // One reading goal a year: a second one changes the first.
  const existing = kind === "books" ? goals.find((g) => g.year === year) : undefined;
  const datesOk = !dated || (dates.from !== "" && dates.to !== "" && dates.to >= dates.from && dates.to >= today);
  const missing =
    kind === "list" && !list.source
      ? "Pick a list first."
      : kind === "list" && list.picked.length === 0
        ? "Pick at least one book."
        : kind === "custom" && theme.text.trim().length < 3
          ? "Say which books count first."
          : !datesOk
            ? dates.to && dates.to < today
              ? "Pick an end date from today on."
              : "Pick a start and an end, in that order."
            : null;

  const submit = () =>
    go(async () => {
      if (existing) return changeGoalAction(existing.id, target);
      let { meaning } = theme;
      if (kind === "custom" && !meaning) {
        const res = await understandThemeAction(theme.text);
        // Without an answer they'd find out later that nothing counts by itself, so it's said here.
        if (!res.ok) return { ok: false, error: `${res.error}. To count them yourself, press “See what counts” first.` };
        meaning = res.data;
        setTheme({ ...theme, meaning });
      }
      return createChallengeAction({
        kind,
        title: shownTitle,
        startsOn,
        endsOn,
        target: kind === "bingo" ? null : target,
        card: kind === "bingo" ? card.card : null,
        theme: kind === "bingo" ? card.theme : kind === "custom" ? theme.text : null,
        rule: kind === "custom" ? (meaning?.rule ?? null) : null,
        books: kind === "list" ? list.picked : null,
        from: kind === "list" ? list.source : null,
      });
    });

  return (
    <div className="flex flex-col gap-10">
      <div role="group" aria-label="Kind of challenge" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {KINDS.map((k) => (
          <button
            key={k.kind}
            type="button"
            aria-pressed={kind === k.kind}
            onClick={() => {
              setKind(k.kind);
              setTitle(null);
            }}
            className={OPTION}
          >
            <span className="display text-[1.4rem]">{k.title}</span>
            <span className="text-[15px]">{k.body}</span>
          </button>
        ))}
      </div>

      {kind === "bingo" && <CardMaker draft={card} onChange={setCard} />}
      {kind === "list" && <ListMaker lists={lists} draft={list} onChange={setList} />}
      {kind === "custom" && <ThemeMaker draft={theme} onChange={setTheme} />}

      {(kind !== "list" || list.source) && (
        <section className="flex max-w-2xl flex-col gap-5">
          <div className="flex flex-wrap items-end gap-4">
            {(kind === "books" || kind === "shelf" || kind === "custom") && (
              <div className="flex flex-col gap-1.5">
                <span className="label">Books</span>
                <NumberField value={target} onChange={(n) => (kind === "custom" ? setTheme({ ...theme, target: n }) : setTargets({ ...targets, [kind]: n }))} />
              </div>
            )}
            {(kind === "books" || kind === "shelf" || kind === "bingo") && (
              <div className={kind === "bingo" ? "w-44" : "w-32"}>
                <Field label={kind === "bingo" ? "When" : "Year"}>
                  <Select
                    value={ownDates && kind === "bingo" ? "own" : year}
                    onChange={(e) => {
                      setOwnDates(e.target.value === "own");
                      if (e.target.value !== "own") setYear(Number(e.target.value));
                    }}
                  >
                    {years.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                    {kind === "bingo" && <option value="own">Other dates</option>}
                  </Select>
                </Field>
              </div>
            )}
            {dated && (
              <>
                <div className="w-44">
                  <Field label="Starts">
                    <Input type="date" value={dates.from} onChange={(e) => setDates({ ...dates, from: e.target.value })} />
                  </Field>
                </div>
                <div className="w-44">
                  <Field label="Ends">
                    <Input type="date" value={dates.to} min={dates.from > today ? dates.from : today} onChange={(e) => setDates({ ...dates, to: e.target.value })} />
                  </Field>
                </div>
              </>
            )}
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
            <Button size="lg" disabled={pending || existing?.target === target || missing !== null} onClick={submit}>
              {pending ? "Saving…" : existing ? "Change my goal" : "Create challenge"}
            </Button>
            {missing && <p className="text-[15px] text-ink-2">{missing}</p>}
            <ErrorText>{error}</ErrorText>
          </div>
        </section>
      )}
    </div>
  );
}
