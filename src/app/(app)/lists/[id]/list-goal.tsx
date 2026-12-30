"use client";

import { useState } from "react";
import { clearListGoalAction, setListGoalAction } from "@/app/actions/lists";
import { Button, ErrorText, Field, Input, ProgressBar } from "@/components/ui";
import type { ListGoal, ListProgress } from "@/domain/lists";
import { formatDate, plural } from "@/lib/labels";
import { useAction } from "@/lib/use-action";

export type GoalInput = { hasGoal: boolean; target: number | null; dueOn: string | null };

export function ProgressLine({ progress: p, goal }: { progress: ListProgress; goal: ListGoal | null }) {
  const left = p.total - p.read;
  const toFind = p.total - p.owned;
  const extras = [p.reading > 0 && `${p.reading} on the go`, toFind > 0 && left > 0 && `${toFind} not on your shelves`].filter(Boolean);
  const done = goal ? goal.done : p.read;
  const of = goal ? goal.target : p.total;
  return (
    <div className="flex max-w-xl flex-col gap-2">
      <ProgressBar done={done} goal={of} label="Books read on this list" />
      <p className="data flex flex-wrap justify-between gap-x-4">
        <span>
          {done} of {plural(of, "book")} read
          {goal && goal.target < p.total && `, out of ${p.total} on the list`}
        </span>
        <span>{extras.join(", ")}</span>
      </p>
    </div>
  );
}

const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const endOfMonth = (iso: string) => {
  const d = new Date(`${iso}T12:00:00Z`);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
};

function goalText(goal: ListGoal) {
  if (goal.status === "done") return "Goal reached.";
  if (goal.status === "overdue") return `The deadline was ${formatDate(goal.dueOn!, { year: false })}. ${plural(goal.left, "book")} to go.`;
  const pace = goal.perDay ? `about ${goal.perDay} a day` : goal.everyDays !== null && goal.left > 1 ? (goal.everyDays === 1 ? "about one a day" : `about one every ${goal.everyDays} days`) : null;
  return `${[`${plural(goal.left, "book")} to go`, goal.daysLeft !== null && (goal.daysLeft === 1 ? "last day" : `${plural(goal.daysLeft, "day")} left`), pace].filter(Boolean).join(", ")}.`;
}

/** "Read all 8 by 31 Dec": what the goal asks, how it's going, and a way to change it. */
export function GoalControl({ listId, goal, input, total, today }: { listId: string; goal: ListGoal | null; input: GoalInput; total: number; today: string }) {
  const [editing, setEditing] = useState(false);
  const [all, setAll] = useState(input.target === null);
  const [count, setCount] = useState(String(input.target ?? Math.min(total, 3)));
  const [dueOn, setDueOn] = useState(input.dueOn ?? "");
  const { pending, error, go, setError } = useAction();
  const year = today.slice(0, 4);
  const dates = [
    ["End of the month", endOfMonth(today)],
    ["In 3 months", addDays(today, 91)],
    [`End of ${year}`, `${year}-12-31`],
    ["No deadline", ""],
  ] as const;
  // On the last days of a month or year two of these fall on the same day; one is enough.
  const due = dates.filter(([, v], i) => dates.findIndex(([, w]) => w === v) === i);
  const open = () => {
    setAll(input.target === null);
    setCount(String(input.target ?? Math.min(total, 3)));
    setDueOn(input.dueOn ?? "");
    setError(null);
    setEditing(true);
  };

  if (!editing) {
    if (!goal) {
      return (
        <button type="button" onClick={open} className="link self-start py-1.5">
          Set a goal or deadline
        </button>
      );
    }
    return (
      <p className="flex max-w-xl flex-wrap items-baseline gap-x-3">
        <span className="font-semibold">
          Goal: {goal.target === total ? `all ${total}` : goal.target}
          {goal.dueOn && ` by ${formatDate(goal.dueOn, { year: goal.dueOn.slice(0, 4) !== year })}`}
        </span>
        <span className={goal.status === "overdue" ? "text-pin-text" : ""}>{goalText(goal)}</span>
        <button type="button" onClick={open} className="link py-1.5">
          Change goal
        </button>
      </p>
    );
  }

  return (
    <form
      className="drawer flex max-w-2xl flex-col gap-4 sm:p-5"
      onSubmit={(e) => {
        e.preventDefault();
        go(() => setListGoalAction(listId, { target: all ? null : Number(count), dueOn: dueOn || null }), () => setEditing(false));
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="label mb-2">How many of these books?</legend>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" aria-pressed={all} onClick={() => setAll(true)} className="choice not-aria-pressed:bg-paper">
            All {total}
          </button>
          <button type="button" aria-pressed={!all} onClick={() => setAll(false)} className="choice not-aria-pressed:bg-paper">
            Some
          </button>
          {!all && <Input value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" aria-label="How many books" className="w-20! text-center" />}
        </div>
      </fieldset>
      <Field label="By when?">
        <Input type="date" value={dueOn} min={today} onChange={(e) => setDueOn(e.target.value)} className="max-w-52" />
      </Field>
      <div className="flex flex-wrap gap-1.5">
        {due.map(([label, v]) => (
          <button key={label} type="button" aria-pressed={dueOn === v} onClick={() => setDueOn(v)} className="choice not-aria-pressed:bg-paper">
            {label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button disabled={pending || (!all && !Number(count))}>Save goal</Button>
        <Button type="button" variant="quiet" onClick={() => setEditing(false)}>
          Cancel
        </Button>
        {input.hasGoal && (
          <Button type="button" variant="quiet" disabled={pending} onClick={() => go(() => clearListGoalAction(listId), () => setEditing(false))}>
            Remove goal
          </Button>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}
