import Link from "next/link";
import type { ReadingStatus } from "@/db/schema";
import { fillOf, GENRES, type Genre } from "@/lib/genre";
import { authorSurname, FILLED, spineGeometry, STATUS_WORD } from "./binding";

type Props = {
  seed: string;
  title: string;
  authors: string[];
  pageCount: number | null;
  genre: Genre;
  status: ReadingStatus | null;
  /** Its place on the shelf, on the little card under it. */
  no?: number;
  href?: string;
  /** Makes the spine a button that picks it out. */
  onSelect?: () => void;
  selected?: boolean;
  /** Borrower's name: the book is out, so its slot on the shelf stands empty. */
  lentTo?: string | null;
  overdue?: boolean;
  /** Turns the card orange: this one needs the reader. */
  marked?: boolean;
};

/** A book standing in its drawer. Blank until it is read, then in its genre's colour. */
export function Spine({ seed, title, authors, pageCount, genre, status, no, href, onSelect, selected, lentTo, overdue, marked }: Props) {
  const g = GENRES[genre];
  const { width, height, stretch, fontSize, spare } = spineGeometry(seed, title, pageCount);
  const surname = authorSurname(authors);
  const filled = FILLED[fillOf(status)];
  const face = "absolute inset-0 flex items-center justify-between gap-1.5 overflow-hidden pt-2.5 pb-3 leading-[1.05] whitespace-nowrap spine-text";
  const words = (
    <>
      <span className="min-h-0 overflow-hidden font-display font-bold text-ellipsis" style={{ fontSize, fontStretch: `${stretch}%` }}>
        {title}
      </span>
      {spare > surname.length * 5.8 && <span className="shrink-0 text-[11px] font-medium">{surname}</span>}
    </>
  );
  const body = lentTo ? (
    <span className="relative block border-2 border-dashed border-ink-2" style={{ width, height }}>
      <span className={`${face} justify-start! text-sm font-medium`}>{overdue ? `${lentTo}, overdue` : `With ${lentTo}`}</span>
    </span>
  ) : (
    <span className="relative block bg-white transition-transform duration-150 group-hover/spine:-translate-y-1 group-aria-pressed/spine:-translate-y-1" style={{ width, height }}>
      <span className={face} style={{ color: "#0a0c0b", borderBottom: `8px solid ${g.deep}` }}>
        {words}
      </span>
      {filled > 0 && (
        <span className={face} aria-hidden style={{ background: g.deep, color: g.on, borderBottom: `8px solid ${g.pale}`, clipPath: `inset(${100 - filled}% 0 0 0)` }}>
          {words}
        </span>
      )}
    </span>
  );
  const label = `${title}${authors[0] ? ` by ${authors[0]}` : ""}${status ? `, ${STATUS_WORD[status]}` : ""}${lentTo ? `, lent to ${lentTo}${overdue ? ", overdue" : ""}` : ""}`;
  const card = no !== undefined && (
    <span aria-hidden className={`data min-w-[26px] px-1 py-1 text-center text-[12px]! leading-none! ${marked || overdue || selected ? "bg-pin text-on-pin" : "bg-label text-label-ink"}`}>
      {no}
    </span>
  );
  const className = "group/spine grid shrink-0 justify-items-center gap-1.5";
  if (onSelect)
    return (
      <button type="button" onClick={onSelect} aria-pressed={Boolean(selected)} className={className} aria-label={label} title={title}>
        {body}
        {card}
      </button>
    );
  return href ? (
    <Link href={href} className={className} aria-label={label} title={label}>
      {body}
      {card}
    </Link>
  ) : (
    <span className={className} role="img" aria-label={label} title={label}>
      {body}
      {card}
    </span>
  );
}
