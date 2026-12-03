"use client";

import { useRef, useState, type ReactNode } from "react";
import { reorderCopyAction } from "@/app/actions/books";
import { Spine } from "@/components/spine";
import { ErrorText } from "@/components/ui";
import { useAction } from "@/lib/use-action";

export type ShelfSpine = { copyId: string; workId: string; title: string; authors: string[]; pageCount: number | null; lentTo: string | null; overdue: boolean };

/** Pixels a press has to travel before it counts as a drag rather than a tap. */
const DRAG_START = 6;
/** How close to the row's edge a drag starts scrolling it. */
const EDGE = 48;

/**
 * A shelf of spines that can be put in order: in arrange mode, drag a spine along the shelf (mouse or
 * finger), or focus it and use the arrow keys. Every move saves on its own, so nothing is lost by leaving.
 */
export function ArrangeShelf({ books, heading, arrangeable }: { books: ShelfSpine[]; heading: ReactNode; arrangeable: boolean }) {
  const [arranging, setArranging] = useState(false);
  const [order, setOrder] = useState(() => books.map((b) => b.copyId));
  const [dragging, setDragging] = useState<string | null>(null);
  const [moved, setMoved] = useState<string | null>(null);
  const row = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; startX: number; from: number; active: boolean } | null>(null);
  const { error, go } = useAction();
  const byId = new Map(books.map((b) => [b.copyId, b]));
  // Books added or removed elsewhere since this shelf loaded: keep the local order for the rest.
  const shown = [...order.filter((id) => byId.has(id)), ...books.map((b) => b.copyId).filter((id) => !order.includes(id))];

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
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-4">
        {heading}
        {arrangeable && shown.length > 1 && (
          <button
            type="button"
            aria-pressed={arranging}
            onClick={() => setArranging((a) => !a)}
            className={`shrink-0 text-sm underline-offset-4 hover:underline ${arranging ? "font-medium text-accent" : "text-ink-3 hover:text-ink"}`}
          >
            {arranging ? "Done" : "Arrange"}
          </button>
        )}
      </div>
      {arranging && (
        <p className="-mt-1 text-sm text-ink-2" id="arrange-help">
          Drag the books into the order they stand, or focus one and use ← →. Each move saves.
        </p>
      )}
      <div className="relative">
        <div
          ref={row}
          role={arranging ? "listbox" : undefined}
          aria-label={arranging ? "Books on this shelf, in order" : undefined}
          aria-describedby={arranging ? "arrange-help" : undefined}
          className={`flex h-52 items-end gap-[3px] overflow-x-auto px-2 pt-3 [scrollbar-width:none] sm:h-60 ${arranging ? "rounded-t-[4px] bg-ink/[0.03]" : ""}`}
        >
          {shown.map((id) => {
            const b = byId.get(id)!;
            const spine = <Spine seed={b.workId} title={b.title} authors={b.authors} pageCount={b.pageCount} href={arranging ? undefined : `/book/${b.workId}`} lentTo={b.lentTo} overdue={b.overdue} />;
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
                className={`flex h-full shrink-0 cursor-grab touch-none items-end rounded-[2px] outline-offset-2 select-none focus-visible:outline-2 focus-visible:outline-accent ${
                  dragging === id ? "relative z-10 -translate-y-3 cursor-grabbing opacity-90 drop-shadow-lg" : moved === id ? "arrange-settle" : ""
                }`}
              >
                {spine}
              </span>
            );
          })}
        </div>
        <div className="shelf-board" />
        <div className="shelf-shade" />
      </div>
      <ErrorText>{error}</ErrorText>
    </section>
  );
}
