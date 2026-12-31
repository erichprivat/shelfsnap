"use client";

import Link from "next/link";
import { useState } from "react";
import { moveInListAction, moveToEndAction, removeFromListAction } from "@/app/actions/lists";
import { Cover } from "@/components/cover";
import { StatusMenu } from "@/components/status-menu";
import { ErrorText } from "@/components/ui";
import type { ListBook } from "@/domain/lists";
import { fillOf, type Genre } from "@/lib/genre";
import { useAction } from "@/lib/use-action";
import { moveTo, useDragOrder } from "@/lib/use-drag-order";

export type Item = { workId: string; title: string; authors: string[]; year: number | null; coverUrl: string | null; genre: Genre } & ListBook;

/** The books of a list in order. With `editing` (the list's id) each can be dragged by its handle, moved or taken off. Every move saves on its own. */
export function ListRows({ items, next, editing }: { items: Item[]; next: string | null; editing?: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const { pending, error, go } = useAction();
  // The order a move asked for, shown until the saved list is back. If saving fails, the list returns to how it was.
  const [asked, setAsked] = useState<string[] | null>(null);
  const [said, setSaid] = useState("");
  const byId = new Map(items.map((it) => [it.workId, it]));
  const known = pending && asked ? asked.filter((id) => byId.has(id)) : [];
  const ids = [...known, ...items.map((it) => it.workId).filter((id) => !known.includes(id))];
  const save = (id: string, order: string[]) => {
    const i = order.indexOf(id);
    setAsked(order);
    setSaid(`${byId.get(id)?.title}: number ${i + 1} of ${order.length}`);
    go(() => moveInListAction(editing!, id, i > 0 ? order[i - 1]! : null));
  };
  const { list, drag, start } = useDragOrder({ ids, onDrop: save });
  if (items.length === 0) return null;
  const shown = (drag?.order ?? ids).flatMap((id) => byId.get(id) ?? []);
  const onKeyDown = (e: React.KeyboardEvent, id: string, i: number) => {
    if (drag || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
    e.preventDefault();
    const to = i + (e.key === "ArrowUp" ? -1 : 1);
    if (to < 0 || to >= ids.length) return;
    save(id, moveTo(ids, id, to));
    // Keep focus on the book that moved.
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"] [data-handle]`)?.focus());
  };
  return (
    <div className="flex flex-col gap-2">
      <ErrorText>{error}</ErrorText>
      {editing && (
        <p className="sr-only" role="status">
          {said}
        </p>
      )}
      <ol ref={list} className="drawer flex flex-col gap-1.5">
        {shown.map((it, i) => {
          const moving = editing && open === it.workId;
          const move = (index: number) => save(it.workId, moveTo(ids, it.workId, index));
          return (
            <li key={it.workId} data-row={it.workId} className={`flex flex-col gap-3 bg-paper p-3.5 ${drag?.id === it.workId ? "relative z-10 outline-3 outline-pin" : ""}`}>
              <div className="flex items-start gap-3 sm:gap-4">
                {editing && items.length > 1 ? (
                  <button
                    type="button"
                    data-handle
                    aria-label={`Reorder ${it.title}, number ${i + 1} of ${items.length}. Drag, or use the up and down arrow keys`}
                    title="Drag to reorder"
                    onPointerDown={(e) => start(e, it.workId)}
                    onKeyDown={(e) => onKeyDown(e, it.workId, i)}
                    onContextMenu={(e) => e.preventDefault()}
                    className={`-my-1.5 -mr-2 -ml-3 flex min-h-20 w-11 shrink-0 touch-none flex-col items-center gap-2.5 py-2 select-none [-webkit-touch-callout:none] hover:bg-lining ${drag ? "cursor-grabbing" : "cursor-grab"}`}
                  >
                    <span className="data">{i + 1}</span>
                    <svg viewBox="0 0 10 16" width="13" height="21" fill="currentColor" aria-hidden className="text-ink-2">
                      <path d="M1 1h3v3H1zM6 1h3v3H6zM1 6.5h3v3H1zM6 6.5h3v3H6zM1 12h3v3H1zM6 12h3v3H6z" />
                    </svg>
                  </button>
                ) : (
                  <span className="data w-6 shrink-0 pt-0.5 text-right">{i + 1}</span>
                )}
                <Link href={`/book/${it.workId}`} tabIndex={-1} aria-hidden className="w-12 shrink-0 sm:w-14">
                  <Cover seed={it.workId} title={it.title} authors={it.authors} url={it.coverUrl} size="sm" genre={it.genre} fill={fillOf(it.read ? "read" : it.status)} />
                </Link>
                <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                  <div className="flex min-w-0 flex-col">
                    <Link href={`/book/${it.workId}`} className="text-[17px] leading-snug font-semibold break-words underline-offset-4 hover:underline">
                      {it.title}
                    </Link>
                    <span className="text-[15px] break-words text-ink-2">{[it.authors[0], it.year].filter(Boolean).join(", ")}</span>
                    {next === it.workId && <span className="text-[15px] font-semibold text-pin-text">Up next</span>}
                    {!it.owned && !it.read && <span className="text-[15px] text-ink-2">Not on your shelves</span>}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-start gap-1.5">
                    <StatusMenu key={it.status} workId={it.workId} status={it.status} title={it.title} />
                    {editing && (
                      <button type="button" aria-expanded={Boolean(moving)} aria-label={`Move or remove ${it.title}`} onClick={() => setOpen(moving ? null : it.workId)} className="min-h-11 bg-lining px-3 text-sm font-medium hover:bg-sunk aria-expanded:bg-ink aria-expanded:text-paper sm:min-h-9">
                        {moving ? "Close" : "Move"}
                      </button>
                    )}
                  </div>
                </div>
              </div>
              {moving && (
                <div role="group" aria-label={`Move ${it.title}`} className="flex flex-wrap gap-1.5 sm:justify-end">
                  <button type="button" className="choice disabled:opacity-50" disabled={pending || i === 0} onClick={() => move(0)}>
                    To the top
                  </button>
                  <button type="button" className="choice disabled:opacity-50" disabled={pending || i === 0} onClick={() => move(i - 1)}>
                    Up one
                  </button>
                  <button type="button" className="choice disabled:opacity-50" disabled={pending || i === items.length - 1} onClick={() => move(i + 1)}>
                    Down one
                  </button>
                  <button type="button" className="choice disabled:opacity-50" disabled={pending || i === items.length - 1} onClick={() => go(() => moveToEndAction(editing, it.workId))}>
                    To the end
                  </button>
                  <button type="button" className="choice disabled:opacity-50" disabled={pending} onClick={() => go(() => removeFromListAction(editing, it.workId), () => setOpen(null))}>
                    Take off the list
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
