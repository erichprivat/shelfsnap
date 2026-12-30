"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { reorderCopyAction } from "@/app/actions/books";
import { Cover } from "@/components/cover";
import { Spine } from "@/components/spine";
import { ErrorText } from "@/components/ui";
import type { ReadingStatus } from "@/db/schema";
import { fillOf, type Genre } from "@/lib/genre";
import { STATUS_LABEL } from "@/lib/labels";
import { useAction } from "@/lib/use-action";

export type ShelfSpine = {
  copyId: string;
  workId: string;
  title: string;
  authors: string[];
  pageCount: number | null;
  year: number | null;
  coverUrl: string | null;
  genre: Genre;
  status: ReadingStatus | null;
  lentTo: string | null;
  overdue: boolean;
};

/** Pixels a press has to travel before it counts as a drag rather than a tap. */
const DRAG_START = 6;
/** How close to the row's edge a drag starts scrolling it. */
const EDGE = 48;

/**
 * A shelf as a drawer of spines. Pick a spine to read its label; the label opens the book. It can also be put in order: in arrange mode, drag a spine along the shelf (mouse or
 * finger), or focus it and use the arrow keys. Every move saves on its own, so nothing is lost by leaving.
 */
export function ArrangeShelf({ books, heading, actions, arrangeable }: { books: ShelfSpine[]; heading: ReactNode; actions?: ReactNode; arrangeable: boolean }) {
  const [arranging, setArranging] = useState(false);
  const [order, setOrder] = useState(() => books.map((b) => b.copyId));
  const [dragging, setDragging] = useState<string | null>(null);
  const [moved, setMoved] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const row = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; startX: number; from: number; active: boolean } | null>(null);
  const { error, go } = useAction();
  const byId = new Map(books.map((b) => [b.copyId, b]));
  // Books added or removed elsewhere since this shelf loaded: keep the local order for the rest.
  const shown = [...order.filter((id) => byId.has(id)), ...books.map((b) => b.copyId).filter((id) => !order.includes(id))];

  const picked = byId.get(selected ?? "") ?? null;

  const save = (id: string, next: string[], previous: string[]) => {
    const i = next.indexOf(id);
    if (previous.indexOf(id) === i) return;
    setMoved(id);
    go(async () => {
      const res = await reorderCopyAction(id, i > 0 ? next[i - 1]! : null);
      if (!res.ok) setOrder(previous);
      return res;
    });
  };

  const moveTo = (id: string, index: number, list = shown) => {
    const rest = list.filter((x) => x !== id);
    const clamped = Math.max(0, Math.min(rest.length, index));
    return [...rest.slice(0, clamped), id, ...rest.slice(clamped)];
  };

  /** Where along the shelf the pointer is, as an index among the other spines. */
  const indexAt = (clientX: number, id: string) => {
    const spines = [...(row.current?.querySelectorAll<HTMLElement>("[data-copy]") ?? [])].filter((el) => el.dataset.copy !== id);
    return spines.filter((el) => {
      const r = el.getBoundingClientRect();
      return clientX > r.left + r.width / 2;
    }).length;
  };

  const onPointerDown = (e: React.PointerEvent, id: string) => {
    if (!arranging || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id, startX: e.clientX, from: shown.indexOf(id), active: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (!d.active) {
      if (Math.abs(e.clientX - d.startX) < DRAG_START) return;
      d.active = true;
      setDragging(d.id);
    }
    const el = row.current;
    if (el) {
      const r = el.getBoundingClientRect();
      if (e.clientX < r.left + EDGE) el.scrollLeft -= 10;
      else if (e.clientX > r.right - EDGE) el.scrollLeft += 10;
    }
    const next = moveTo(d.id, indexAt(e.clientX, d.id));
    if (next.join() !== shown.join()) setOrder(next);
  };
  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    setDragging(null);
    if (!d?.active) return;
    const previous = moveTo(d.id, d.from);
    save(d.id, shown, previous);
  };

  const onKeyDown = (e: React.KeyboardEvent, id: string) => {
    if (!arranging || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    e.preventDefault();
    const i = shown.indexOf(id);
    const next = moveTo(id, i + (e.key === "ArrowLeft" ? -1 : 1));
    setOrder(next);
    save(id, next, shown);
    // Keep focus on the book that moved.
    requestAnimationFrame(() => row.current?.querySelector<HTMLElement>(`[data-copy="${id}"]`)?.focus());
  };

  return (
    <section className="drawer flex flex-col gap-3.5 [contain-intrinsic-size:auto_360px] [content-visibility:auto] sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1">
        {heading}
        <span className="flex flex-wrap items-baseline gap-x-5">
          {actions}
          {arrangeable && shown.length > 1 && (
            <button type="button" aria-pressed={arranging} onClick={() => setArranging((a) => !a)} className="link py-1 text-[15px]">
              {arranging ? "Done" : "Arrange"}
            </button>
          )}
        </span>
      </div>
      {arranging && (
        <p className="text-[15px]" id="arrange-help">
          Drag the books into the order they stand, or focus one and use ← →. Each move saves.
        </p>
      )}
      <div className={picked && !arranging ? "grid items-end gap-4 lg:grid-cols-[minmax(0,1fr)_250px]" : ""}>
        <div
          ref={row}
          role={arranging ? "listbox" : undefined}
          aria-label={arranging ? "Books on this shelf, in order" : undefined}
          aria-describedby={arranging ? "arrange-help" : undefined}
          className={`flex min-w-0 items-end gap-1 overflow-x-auto px-0.5 pt-2 pb-1 [scrollbar-width:thin] ${arranging ? "outline-2 outline-offset-4 outline-ink outline-dashed" : ""}`}
        >
          {shown.map((id, i) => {
            const b = byId.get(id)!;
            const spine = (
              <Spine
                seed={b.workId}
                title={b.title}
                authors={b.authors}
                pageCount={b.pageCount}
                genre={b.genre}
                status={b.status}
                no={i + 1}
                lentTo={b.lentTo}
                overdue={b.overdue}
                selected={!arranging && selected === id}
                onSelect={arranging ? undefined : () => setSelected(selected === id ? null : id)}
              />
            );
            if (!arranging) return <span key={id} className="contents">{spine}</span>;
            return (
              <span
                key={id}
                data-copy={id}
                role="option"
                aria-selected={dragging === id}
                tabIndex={0}
                onPointerDown={(e) => onPointerDown(e, id)}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onKeyDown={(e) => onKeyDown(e, id)}
                className={`shrink-0 cursor-grab touch-none select-none ${dragging === id ? "relative z-10 -translate-y-3 cursor-grabbing" : moved === id ? "arrange-settle" : ""}`}
              >
                {spine}
              </span>
            );
          })}
        </div>
        {picked && !arranging && (
          <div className="flex flex-wrap items-center gap-4 bg-label p-3 text-label-ink lg:flex-col lg:items-start" aria-live="polite">
            <Cover seed={picked.workId} title={picked.title} authors={picked.authors} url={picked.coverUrl} genre={picked.genre} fill={fillOf(picked.status)} className="w-16 shrink-0 lg:w-28" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="display text-lg [font-stretch:100%]!">{picked.title}</span>
              <span className="text-[15px] text-label-ink-2">{[picked.authors[0], picked.year].filter(Boolean).join(", ")}</span>
              <span className="data">
                No. {shown.indexOf(picked.copyId) + 1}
                {picked.pageCount ? `, ${picked.pageCount} pages` : ""}
                <br />
                {picked.lentTo ? `With ${picked.lentTo}${picked.overdue ? ", overdue" : ""}` : picked.status ? STATUS_LABEL[picked.status] : "No status"}
              </span>
            </div>
            <Link href={`/book/${picked.workId}`} className="bg-label-ink px-4 py-2.5 text-[15px] font-semibold text-white hover:bg-pin hover:text-on-pin">
              Open the book
            </Link>
          </div>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
    </section>
  );
}
