"use client";

import { useState } from "react";

/** Five stars, each split into halves; tapping the current value clears it. */
export function Rating({ value, onChange, disabled, large }: { value: number | null; onChange: (v: number | null) => void; disabled?: boolean; large?: boolean }) {
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? value ?? 0;
  return (
    <div className="flex items-center gap-2" onMouseLeave={() => setHover(null)}>
      <div className="flex" role="radiogroup" aria-label="Rating">
        {[1, 2, 3, 4, 5].map((star) => (
          <span key={star} className={`relative ${large ? "size-11 text-[40px] leading-[2.75rem]" : "size-8 text-[28px] leading-8"}`}>
            <span className="absolute inset-0 text-ink-2/40">★</span>
            <span className="absolute inset-0 overflow-hidden text-ink" style={{ width: shown >= star * 2 ? "100%" : shown === star * 2 - 1 ? "50%" : "0%" }}>
              ★
            </span>
            {[star * 2 - 1, star * 2].map((v, i) => (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={value === v}
                aria-label={`${v / 2} ${v === 2 ? "star" : "stars"}`}
                disabled={disabled}
                onMouseEnter={() => setHover(v)}
                onClick={() => onChange(value === v ? null : v)}
                className={`absolute inset-y-0 w-1/2 ${i === 0 ? "left-0" : "right-0"}`}
              />
            ))}
          </span>
        ))}
      </div>
      <span className="data">{value ? `${value / 2} of 5` : "Not rated"}</span>
    </div>
  );
}
