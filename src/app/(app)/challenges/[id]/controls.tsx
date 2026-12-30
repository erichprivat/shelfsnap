"use client";

import { useState } from "react";
import { changeGoalAction, deleteChallengeAction, leaveChallengeAction } from "@/app/actions/challenges";
import { Button, ErrorText, Input } from "@/components/ui";
import { useAction } from "@/lib/use-action";
import { NumberField } from "../number-field";

export function InviteLink({ url, seats }: { url: string; seats: number }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  if (seats <= 0) return <p className="text-[15px]">This challenge is full.</p>;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[15px]">Anyone with this link and a Readmoth account can join. They&apos;ll see first names and progress.</p>
      <div className="flex gap-2">
        <Input readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1" aria-label="Invite link" />
        <Button
          onClick={async () => {
            const ok = await navigator.clipboard.writeText(url).then(
              () => true,
              () => false,
            );
            setState(ok ? "copied" : "failed");
            setTimeout(() => setState("idle"), 2500);
          }}
        >
          {state === "copied" ? "Copied" : "Copy"}
        </Button>
      </div>
      <span role="status" className={state === "failed" ? "text-[15px]" : "sr-only"}>
        {state === "copied" ? "Link copied" : state === "failed" ? "Couldn't copy. Select the link and copy it yourself." : ""}
      </span>
    </div>
  );
}

/** A new number for a goal. On Readmoth's shared goal it moves the reader to one of their own. */
export function ChangeGoal({ id, target, shared, max, alone }: { id: string; target: number; shared: boolean; max?: number; alone: boolean }) {
  const [open, setOpen] = useState(false);
  const [n, setN] = useState(target);
  const { pending, error, go } = useAction();
  if (!open) {
    return (
      <button type="button" className="link min-h-11 self-start text-[15px]" onClick={() => setOpen(true)}>
        Change the goal
      </button>
    );
  }
  return (
    <form
      className="flex flex-col items-start gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (n === target) return setOpen(false);
        go(() => changeGoalAction(id, n), () => setOpen(false));
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <NumberField value={n} max={max} onChange={setN} />
        <Button disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
        <Button
          type="button"
          variant="quiet"
          onClick={() => {
            setN(target);
            setOpen(false);
          }}
        >
          Cancel
        </Button>
      </div>
      {shared && <p className="text-[15px] text-ink-2">You&apos;ll get a goal of your own and leave the shared one. Books you&apos;ve finished still count.</p>}
      {!shared && !alone && <p className="text-[15px] text-ink-2">This changes it for anyone else in the challenge too.</p>}
      <ErrorText>{error}</ErrorText>
    </form>
  );
}

export function LeaveOrDelete({ id, owner, bingo }: { id: string; owner: boolean; bingo: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const { pending, error, go } = useAction();
  const act = () => go(() => (owner ? deleteChallengeAction(id) : leaveChallengeAction(id)));
  return (
    <div className="flex flex-col items-start gap-2">
      {confirming ? (
        <>
          <p className="text-[15px]">
            {owner ? "Delete this challenge? Anyone else in it loses it too." : bingo ? "Leave, and clear your card?" : "Leave this challenge?"} Your books and reads stay as they are.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={pending} onClick={act}>
              {owner ? "Delete" : "Leave"}
            </Button>
            <Button variant="quiet" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </div>
        </>
      ) : (
        <button type="button" onClick={() => setConfirming(true)} className="link min-h-11 text-[15px]">
          {owner ? "Delete challenge" : "Leave challenge"}
        </button>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
