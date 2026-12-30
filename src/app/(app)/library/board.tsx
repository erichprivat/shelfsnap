"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Cover } from "@/components/cover";
import { showFinishSheet } from "@/components/finish-sheet";
import { changeStatus, StatusPopup } from "@/components/status-menu";
import { ErrorText } from "@/components/ui";
import type { ReadingStatus } from "@/db/schema";
import { fillOf, type Genre } from "@/lib/genre";
import { plural, STATUS_LABEL } from "@/lib/labels";
import { useAction } from "@/lib/use-action";

export type BoardBook = { workId: string; title: string; author: string | null; coverUrl: string | null; genre: Genre; status: ReadingStatus | null; readThisYear: boolean };

type Column = { key: string; label: string; drop: ReadingStatus | null; holds: (b: BoardBook) => boolean };

const COLUMNS: Column[] = [
  { key: "want", label: STATUS_LABEL.want_to_read, drop: "want_to_read", holds: (b) => b.status === "want_to_read" },
  { key: "reading", label: STATUS_LABEL.reading, drop: "reading", holds: (b) => b.status === "reading" },
  { key: "paused", label: STATUS_LABEL.paused, drop: "paused", holds: (b) => b.status === "paused" },
  { key: "read", label: "Read this year", drop: "read", holds: (b) => b.status === "read" && b.readThisYear },
  { key: "dnf", label: STATUS_LABEL.dnf, drop: "dnf", holds: (b) => b.status === "dnf" },
  { key: "none", label: "No status", drop: null, holds: (b) => b.status === null },
];
/** A long column shows this many at first. */
const COLUMN_STEP = 40;

/** Drag a book between columns to change its status; tap one for the same choices as a menu (phones can't drag). */
export function ReadingBoard({ books, readEarlier, readEarlierHref }: { books: BoardBook[]; readEarlier: number; readEarlierHref: string }) {
  // Moves made here, shown at once and kept until the server's answer reloads the page.
  const [moved, setMoved] = useState<Record<string, { status: ReadingStatus | null; readThisYear: boolean }>>({});
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ workId: string; anchor: HTMLElement } | null>(null);
  const [showing, setShowing] = useState<Record<string, number>>({});
  const { error, go } = useAction();
  const current = books.map((b) => ({ ...b, ...moved[b.workId] }));
  const closeMenu = useCallback(() => setMenu(null), []);

  const move = (workId: string, next: ReadingStatus | null) => {
    setMenu(null);
    const book = current.find((b) => b.workId === workId);
    if (!book || book.status === next) return;
    setMoved((m) => ({ ...m, [workId]: { status: next, readThisYear: next === "read" ? true : book.readThisYear } }));
    go(async () => {
      const res = await changeStatus(workId, next);
      if (res.ok) showFinishSheet(res.data);
      else
        setMoved((m) => {
          const rest = { ...m };
          delete rest[workId];
          return rest;
        });
      return res;
    });
  };
  const open = menu && current.find((b) => b.workId === menu.workId);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[15px] text-ink-2">Drag a book to another column, or tap it to choose.</p>
      <ErrorText>{error}</ErrorText>
      <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-4 sm:mx-0 sm:px-0 [scrollbar-width:thin]">
        {COLUMNS.map((col) => {
          const inCol = current.filter(col.holds);
          const limit = showing[col.key] ?? COLUMN_STEP;
          return (
            <section
              key={col.key}
              aria-label={col.label}
              onDragOver={(e) => {
                if (!dragging) return;
                e.preventDefault();
                setOver(col.key);
              }}
              onDragLeave={() => setOver((o) => (o === col.key ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData("text/plain") || dragging;
                setOver(null);
                setDragging(null);
                if (id) move(id, col.drop);
              }}
              className={`flex w-64 shrink-0 snap-start flex-col gap-3 p-3 ${over === col.key ? "bg-sunk shadow-[inset_0_4px_0_var(--pin)]" : "bg-lining"}`}
            >
              <h2 className="flex items-baseline justify-between">
                <span className="display text-lg">{col.label}</span>
                <span className="data">{inCol.length}</span>
              </h2>
              <ul className="flex min-h-24 flex-col gap-1">
                {inCol.slice(0, limit).map((b) => (
                  <li key={b.workId}>
                    <button
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", b.workId);
                        e.dataTransfer.effectAllowed = "move";
                        setDragging(b.workId);
                      }}
                      onDragEnd={() => {
                        setDragging(null);
                        setOver(null);
                      }}
                      onClick={(e) => setMenu(menu?.workId === b.workId ? null : { workId: b.workId, anchor: e.currentTarget })}
                      aria-haspopup="menu"
                      aria-expanded={menu?.workId === b.workId}
                      className="flex w-full cursor-grab! items-center gap-3 bg-paper p-2 text-left hover:shadow-[inset_4px_0_0_var(--ink)] active:cursor-grabbing!"
                    >
                      <Cover seed={b.workId} title={b.title} authors={[]} url={b.coverUrl} genre={b.genre} fill={fillOf(b.status)} size="sm" className="w-9 shrink-0" />
                      <span className="flex min-w-0 flex-col">
                        <span className="line-clamp-2 text-[15px] leading-tight font-semibold">{b.title}</span>
                        {b.author && <span className="truncate text-sm text-ink-2">{b.author}</span>}
                      </span>
                    </button>
                  </li>
                ))}
                {inCol.length === 0 && <li className="py-6 text-[15px] text-ink-2">Nothing here.</li>}
              </ul>
              {inCol.length > limit && (
                <button type="button" className="link self-start text-[15px]" onClick={() => setShowing((s) => ({ ...s, [col.key]: limit + COLUMN_STEP }))}>
                  Show {Math.min(COLUMN_STEP, inCol.length - limit)} more
                </button>
              )}
              {col.key === "read" && readEarlier > 0 && (
                <Link href={readEarlierHref} className="link self-start text-[15px]">
                  {plural(readEarlier, "book")} read earlier
                </Link>
              )}
            </section>
          );
        })}
      </div>
      {menu && open && (
        <StatusPopup anchor={menu.anchor} current={open.status} onPick={(s) => move(open.workId, s)} onClose={closeMenu}>
          <Link role="menuitem" tabIndex={-1} href={`/book/${open.workId}`} className="flex min-h-11 items-center border-t-2 border-ink px-3 py-2 text-[15px] font-semibold hover:bg-lining">
            Open the book
          </Link>
        </StatusPopup>
      )}
    </div>
  );
}
