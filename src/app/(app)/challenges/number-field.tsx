"use client";

import { useState } from "react";
import { MAX_TARGET } from "@/domain/challenges-titles";

/** How many books. What's typed stays as typed, also when it's empty for a moment, and is tidied on leaving the field. */
export function NumberField({ value, onChange, label = "Number of books", max = MAX_TARGET }: { value: number; onChange: (n: number) => void; label?: string; max?: number }) {
  const clamp = (n: number) => Math.max(1, Math.min(max, Math.round(n)));
  const [draft, setDraft] = useState<string | null>(null);
  const step = (by: number) => {
    setDraft(null);
    onChange(clamp(value + by));
  };
  const button = "flex h-full w-11 shrink-0 items-center justify-center text-xl font-semibold hover:bg-lining";
  return (
    <div className="flex h-12 w-fit items-stretch border-2 border-ink bg-paper">
      <button type="button" aria-label="One fewer" className={button} onClick={() => step(-1)}>
        −
      </button>
      <input
        inputMode="numeric"
        maxLength={4}
        value={draft ?? String(value)}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const text = e.target.value.replace(/\D/g, "");
          setDraft(text);
          if (Number(text) >= 1) onChange(clamp(Number(text)));
        }}
        onBlur={() => setDraft(null)}
        className="num w-16 bg-transparent text-center text-[17px] font-semibold"
        aria-label={label}
      />
      <button type="button" aria-label="One more" className={button} onClick={() => step(1)}>
        +
      </button>
    </div>
  );
}
