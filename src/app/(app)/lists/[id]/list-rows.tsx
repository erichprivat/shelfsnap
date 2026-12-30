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

export type Item = { workId: string; title: string; authors: string[]; year: number | null; coverUrl: string | null; genre: Genre } & ListBook;

/** The books of a list in order. With `editing` (the list's id) each can be moved or taken off. */
export function ListRows({ items, next, editing }: { items: Item[]; next: string | null; editing?: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const { pending, error, go } = useAction();
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <ErrorText>{error}</ErrorText>
      <ol className="drawer flex flex-col gap-1.5">
        {items.map((it, i) => {
          const moving = editing && open === it.workId;
          const move = (after: string | null) => go(() => moveInListAction(editing!, it.workId, after));
          return (
            <li key={it.workId} className="flex flex-col gap-3 bg-paper p-3.5">
              <div className="flex items-start gap-3 sm:gap-4">
                <span className="data w-6 shrink-0 pt-0.5 text-right">{i + 1}</span>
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
                  <button type="button" className="choice disabled:opacity-50" disabled={pending || i === 0} onClick={() => move(null)}>
                    To the top
                  </button>
                  <button type="button" className="choice disabled:opacity-50" disabled={pending || i === 0} onClick={() => move(i >= 2 ? items[i - 2]!.workId : null)}>
                    Up one
                  </button>
                  <button type="button" className="choice disabled:opacity-50" disabled={pending || i === items.length - 1} onClick={() => move(items[i + 1]!.workId)}>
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
