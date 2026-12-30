"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { clearStatusAction, setStatusAction } from "@/app/actions/books";
import { showFinishSheet } from "@/components/finish-sheet";
import type { ReadingStatus } from "@/db/schema";
import { STATUS_LABEL, STATUS_ORDER } from "@/lib/labels";
import { useAction } from "@/lib/use-action";

/** Moves a book to a status, or stops tracking it with null. */
export function changeStatus(workId: string, next: ReadingStatus | null) {
  return next ? setStatusAction(workId, next) : clearStatusAction(workId);
}

const MENU_WIDTH = 208;
const MENU_HEIGHT = 320;

/**
 * The statuses as a menu beside whatever opened it. It is drawn on top of the page rather than inside
 * the list it belongs to, so a scrolling table can't cut it off.
 */
export function StatusPopup({ anchor, current, onPick, onClose, children }: { anchor: HTMLElement; current: ReadingStatus | null; onPick: (s: ReadingStatus | null) => void; onClose: () => void; children?: ReactNode }) {
  const menu = useRef<HTMLDivElement>(null);
  const rect = anchor.getBoundingClientRect();
  const below = rect.bottom + MENU_HEIGHT < window.innerHeight || rect.top < MENU_HEIGHT;
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - MENU_WIDTH - 8));

  useEffect(() => {
    const first = menu.current?.querySelector<HTMLElement>("[aria-checked=true]") ?? menu.current?.querySelector<HTMLElement>("[role^=menuitem]");
    first?.focus({ preventScroll: true });
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !anchor.contains(t)) onClose();
    };
    document.addEventListener("pointerdown", outside);
    window.addEventListener("scroll", onClose, { capture: true, passive: true });
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("scroll", onClose, { capture: true });
      window.removeEventListener("resize", onClose);
    };
  }, [anchor, onClose]);

  const onKeyDown = (e: KeyboardEvent) => {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 }[e.key];
    if (to !== undefined) {
      e.preventDefault();
      items.at(to % items.length)?.focus();
    } else if (e.key === "Escape" || e.key === "Tab") {
      if (e.key === "Escape") e.preventDefault();
      onClose();
      anchor.focus();
    }
  };

  const item = "flex min-h-11 w-full items-center gap-2.5 px-3 py-2 text-left text-[15px] font-medium hover:bg-lining focus-visible:bg-lining focus-visible:outline-offset-[-3px]";
  return createPortal(
    <div
      ref={menu}
      role="menu"
      aria-label="Reading status"
      onKeyDown={onKeyDown}
      className="fixed z-50 flex flex-col border-2 border-ink bg-paper"
      style={{ left, width: MENU_WIDTH, ...(below ? { top: rect.bottom + 4 } : { bottom: window.innerHeight - rect.top + 4 }) }}
    >
      {STATUS_ORDER.map((s) => (
        <button key={s} type="button" role="menuitemradio" aria-checked={current === s} tabIndex={-1} onClick={() => onPick(s)} className={`${item} ${current === s ? "bg-ink! text-paper" : ""}`}>
          <span className={`size-3 shrink-0 rounded-full ${current === s ? "bg-pin" : "shadow-[inset_0_0_0_2px_var(--ink-2)]"}`} aria-hidden />
          {STATUS_LABEL[s]}
        </button>
      ))}
      {current && (
        <button type="button" role="menuitem" tabIndex={-1} onClick={() => onPick(null)} className={item}>
          <span className="size-3 shrink-0" aria-hidden />
          Clear status
        </button>
      )}
      {children}
    </div>,
    document.body,
  );
}

/** A book's status as a button that opens the menu, so it can change without opening the book. */
export function StatusMenu({ workId, status, title, className = "" }: { workId: string; status: ReadingStatus | null; title?: string; className?: string }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  // What the reader just picked, shown until the server's answer comes back with the page.
  const [picked, setPicked] = useState<{ status: ReadingStatus | null } | null>(null);
  const shown = picked ? picked.status : status;
  const { pending, error, go } = useAction();
  const id = useId();

  const pick = (next: ReadingStatus | null) => {
    anchor?.focus();
    setAnchor(null);
    if (next === shown) return;
    setPicked({ status: next });
    go(async () => {
      const res = await changeStatus(workId, next);
      if (!res.ok) setPicked(null);
      else showFinishSheet(res.data);
      return res;
    });
  };

  return (
    <span className={`inline-flex max-w-full flex-col gap-1 ${className}`}>
      <button
        type="button"
        id={id}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        aria-label={`Status${title ? ` of ${title}` : ""}: ${shown ? STATUS_LABEL[shown] : "none"}`}
        disabled={pending}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
        className="inline-flex min-h-11 items-center gap-2 bg-lining px-2.5 text-left text-sm leading-tight font-medium hover:bg-sunk disabled:opacity-60 sm:min-h-9"
      >
        <span className={`size-2.5 shrink-0 rounded-full ${shown === "reading" ? "bg-pin" : shown === "read" ? "bg-ink" : "shadow-[inset_0_0_0_2px_var(--ink-2)]"}`} aria-hidden />
        {shown ? STATUS_LABEL[shown] : "Set status"}
      </button>
      {error && (
        <span role="alert" className="text-sm text-pin-text">
          {error}
        </span>
      )}
      {anchor && <StatusPopup anchor={anchor} current={shown} onPick={pick} onClose={() => setAnchor(null)} />}
    </span>
  );
}
