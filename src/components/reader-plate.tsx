import type { ReactNode } from "react";
import { PLATE_COLOURS, type Emblem, type Plate } from "@/lib/plates";

const STROKE = { fill: "none", stroke: "currentColor", strokeWidth: 1.4, strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** Small line drawings, 24×24, one per emblem a reader can choose. */
export const EMBLEM_ART: Record<Emblem, ReactNode> = {
  moth: (
    <g {...STROKE}>
      <path d="M12 6v13" />
      <path d="M12 8c-2-3-7-3.5-8-1s1.5 6 8 6" />
      <path d="M12 8c2-3 7-3.5 8-1s-1.5 6-8 6" />
      <path d="M12 13c-2.5 0-6 1.5-5.5 4s4 1 5.5-2" />
      <path d="M12 13c2.5 0 6 1.5 5.5 4s-4 1-5.5-2" />
      <path d="M11 6c-.5-1.5-1.5-2.5-2.5-3M13 6c.5-1.5 1.5-2.5 2.5-3" />
    </g>
  ),
  owl: (
    <g {...STROKE}>
      <path d="M6 5l2 2.5M18 5l-2 2.5" />
      <path d="M6 5c-1 4-1 9 1 12s8 3 10 0 2-8 1-12c-2 2-10 2-12 0z" />
      <circle cx="9.3" cy="10.5" r="2" />
      <circle cx="14.7" cy="10.5" r="2" />
      <path d="M12 12.5l-.8 1.5h1.6z" />
      <path d="M9 17.5h6" />
    </g>
  ),
  key: (
    <g {...STROKE}>
      <circle cx="8" cy="8" r="3.5" />
      <circle cx="8" cy="8" r="1.2" />
      <path d="M10.5 10.5L19 19M15.5 15.5l2-2M17.5 17.5l1.5-1.5" />
    </g>
  ),
  lamp: (
    <g {...STROKE}>
      <path d="M5 15c0-2.5 3-4 7-4s7 1.5 7 4c0 1.5-3 2.5-7 2.5S5 16.5 5 15z" />
      <path d="M19 15c1.5-.5 2.5-2 2-3.5M12 11V9" />
      <path d="M12 9c-1-1.5-.5-3.5 0-5 .5 1.5 1 3.5 0 5z" />
      <path d="M8 17.5L7 20h10l-1-2.5" />
    </g>
  ),
  quill: (
    <g {...STROKE}>
      <path d="M5 20c3-6 7-11 14-16-1 6-5 11-11 13" />
      <path d="M8 17c2.5-.5 5-2 7-4.5M10.5 11.5l2.5 1" />
      <path d="M5 20l2-1" />
    </g>
  ),
  fern: (
    <g {...STROKE}>
      <path d="M12 21C12 14 11 8 8 3" />
      <path d="M11.6 17c-2-.5-3.5-1.5-4.5-3M11.3 13.5c-2-.7-3.2-1.8-4-3.3M10.6 10c-1.6-.7-2.6-1.7-3.2-3" />
      <path d="M11.8 15.5c1.8-.8 3.4-2.2 4.3-4M11.2 11.8c1.6-.8 2.9-2 3.6-3.6M10 8.2c1.3-.8 2.2-1.9 2.6-3.3" />
    </g>
  ),
  moon: (
    <g {...STROKE}>
      <path d="M15.5 4a8 8 0 1 0 4.5 13.5A6.5 6.5 0 0 1 15.5 4z" />
      <path d="M18 5.5l.5 1.2 1.2.5-1.2.5-.5 1.2-.5-1.2-1.2-.5 1.2-.5z" />
    </g>
  ),
  anchor: (
    <g {...STROKE}>
      <circle cx="12" cy="5" r="1.8" />
      <path d="M12 6.8V20M8.5 10h7" />
      <path d="M4.5 13.5c.5 4 3.5 6.5 7.5 6.5s7-2.5 7.5-6.5M4.5 13.5l-1 1.5M4.5 13.5l1.7.5M19.5 13.5l1 1.5M19.5 13.5l-1.7.5" />
    </g>
  ),
};

/**
 * A reader's bookplate as a small stamp: their colour, a double rule, their emblem behind their initials.
 * Used wherever a reader appears, from the menu to a shared list.
 */
export function ReaderPlate({ plate, size = 32, className = "", title }: { plate: Plate; size?: number; className?: string; title?: string }) {
  const c = PLATE_COLOURS[plate.colour];
  const small = size < 40;
  return (
    <span
      role="img"
      aria-label={title ?? `Bookplate ${plate.initials}`}
      title={title}
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[5px] ${className}`}
      style={{ width: size, height: size * 1.18, background: c.bg, color: c.fg }}
    >
      <span className="absolute inset-[2px] rounded-[3px] border" style={{ borderColor: `${c.fg}99` }} />
      {!small && <span className="absolute inset-[4px] rounded-[2px] border" style={{ borderColor: `${c.fg}44` }} />}
      <svg viewBox="0 0 24 24" className="absolute" style={plate.initials ? { width: size * 0.78, height: size * 0.78, opacity: small ? 0.32 : 0.28, top: size * 0.1 } : { width: size * 0.7, height: size * 0.7, opacity: 0.9 }} aria-hidden>
        {EMBLEM_ART[plate.emblem]}
      </svg>
      {plate.initials && (
        <span className="relative font-serif leading-none font-medium tracking-[0.02em]" style={{ fontSize: size * 0.42, marginTop: size * 0.32 }}>
          {plate.initials}
        </span>
      )}
    </span>
  );
}

/** The full bookplate, for a profile: "Ex libris", the emblem, the reader's name. */
export function BookplateCard({ plate, name, handle }: { plate: Plate; name: string; handle: string }) {
  const c = PLATE_COLOURS[plate.colour];
  return (
    <div className="w-full max-w-[17rem] rounded-[6px] p-2 shadow-[0_24px_50px_-28px_rgb(0_0_0/0.6)]" style={{ background: c.bg, color: c.fg }}>
      <div className="rounded-[4px] border p-[3px]" style={{ borderColor: `${c.fg}aa` }}>
        <div className="flex flex-col items-center gap-3 rounded-[3px] border px-5 py-6 text-center" style={{ borderColor: `${c.fg}55` }}>
          <span className="font-serif text-[11px] tracking-[0.3em] uppercase opacity-80">Ex libris</span>
          <svg viewBox="0 0 24 24" width="64" height="64" aria-hidden>
            {EMBLEM_ART[plate.emblem]}
          </svg>
          <span className="font-serif text-2xl leading-tight">{name}</span>
          <span className="text-[12px] opacity-75">@{handle}</span>
        </div>
      </div>
    </div>
  );
}
