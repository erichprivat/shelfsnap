"use client";

import { useEffect, useRef, useState } from "react";

/** Pixels a press has to travel before it counts as a drag. */
const DRAG_START = 5;
/** How close to the top or bottom of the window a drag starts scrolling it. Clears the header and the phone's tab bar. */
const EDGE = 110;
const SCROLL_STEP = 12;

/** `ids` with one of them moved to `index`, counted among the others. */
export function moveTo(ids: string[], id: string, index: number): string[] {
  const rest = ids.filter((x) => x !== id);
  const at = Math.max(0, Math.min(rest.length, index));
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}

/**
 * Puts a column of rows in order by dragging. Each row carries its id in data-row; `start` goes on the
 * handle's onPointerDown. `onDrop` hears where the row landed, only when it moved.
 */
export function useDragOrder({ ids, onDrop }: { ids: string[]; onDrop: (id: string, order: string[]) => void }) {
  const list = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<{ id: string; order: string[] } | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const start = (e: React.PointerEvent, id: string) => {
    if (e.button !== 0 || stop.current) return;
    const { pointerId, clientY: startY } = e;
    let y = startY;
    let order = ids;
    let active = false;
    let frame = 0;

    const place = () => {
      const others = [...(list.current?.querySelectorAll<HTMLElement>("[data-row]") ?? [])].filter((el) => el.dataset.row !== id);
      const index = others.filter((el) => {
        const r = el.getBoundingClientRect();
        return y > r.top + r.height / 2;
      }).length;
      const next = moveTo(order, id, index);
      if (next.join() === order.join()) return;
      order = next;
      setDrag({ id, order });
    };
    // Keeps scrolling while the pointer rests near an edge.
    const tick = () => {
      const by = y < EDGE ? -SCROLL_STEP : y > window.innerHeight - EDGE ? SCROLL_STEP : 0;
      if (by) {
        window.scrollBy(0, by);
        place();
      }
      frame = requestAnimationFrame(tick);
    };
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      y = ev.clientY;
      if (!active) {
        if (Math.abs(y - startY) < DRAG_START) return;
        active = true;
        setDrag({ id, order });
        frame = requestAnimationFrame(tick);
      }
      place();
    };
    const end = (keep: boolean) => {
      stop.current?.();
      setDrag(null);
      if (keep && active && order.join() !== ids.join()) onDrop(id, order);
    };
    const onUp = (ev: PointerEvent) => ev.pointerId === pointerId && end(true);
    const onCancel = (ev: PointerEvent) => ev.pointerId === pointerId && end(false);
    const onKey = (ev: KeyboardEvent) => ev.key === "Escape" && end(false);
    // On the window: the handle moves in the page as its row does, which would end a pointer capture.
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    stop.current = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      stop.current = null;
    };
  };

  return { list, drag, start };
}
