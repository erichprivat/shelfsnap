"use client";

import { useState } from "react";
import { setLoanRemindersAction } from "@/app/actions/account";
import { ErrorText } from "@/components/ui";
import { useAction } from "@/lib/use-action";

/** On/off for loan reminder emails. */
export function LoanReminders({ on: initial }: { on: boolean }) {
  const [on, setOn] = useState(initial);
  const { pending, error, go } = useAction();
  const flip = () => {
    const next = !on;
    setOn(next);
    go(async () => {
      const res = await setLoanRemindersAction(next);
      if (!res.ok) setOn(!next);
      return res;
    });
  };
  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Email me when a loan is due"
        disabled={pending}
        onClick={flip}
        className={`relative h-7 w-12 border transition-colors disabled:opacity-60 ${on ? "border-ink bg-ink" : "border-ink-2 bg-lining"}`}
      >
        <span className={`absolute top-0.5 size-[22px] bg-paper shadow transition-[left] ${on ? "left-[22px]" : "left-0.5"}`} />
      </button>
      <span className="text-sm text-ink-2">{on ? "On" : "Off"}</span>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
