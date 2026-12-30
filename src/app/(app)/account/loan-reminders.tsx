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
    <div className="flex flex-col gap-1 sm:items-end">
      <button type="button" role="switch" aria-checked={on} aria-label="Email me when a loan is due" disabled={pending} onClick={flip} className="flex min-h-11 items-center gap-3 font-semibold disabled:opacity-60">
        <span className={`relative h-7 w-13 border-2 border-ink ${on ? "bg-ink" : "bg-paper"}`} aria-hidden>
          <span className={`absolute top-0.5 size-5 transition-[left] ${on ? "left-[26px] bg-pin" : "left-0.5 bg-ink"}`} />
        </span>
        <span className="w-7 text-left">{on ? "On" : "Off"}</span>
      </button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
