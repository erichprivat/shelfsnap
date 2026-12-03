"use client";

import Link from "next/link";
import { useState } from "react";
import { moveCopiesAction } from "@/app/actions/books";
import { Cover } from "@/components/cover";
import { Button, ErrorText, Input, Select } from "@/components/ui";
import { plural } from "@/lib/labels";
import { useAction } from "@/lib/use-action";
import { normalizeText } from "@/domain/text";

export type ShelveBook = { copyId: string; workId: string; title: string; author: string | null; coverUrl: string | null; lentTo: string | null };
type Place = { id: string; parentId: string | null; label: string };

const NEW = "__new";
const OFF = "__off";

export function ShelveForm({ from, books, places }: { from: string | null; books: ShelveBook[]; places: Place[] }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [filter, setFilter] = useState("");
  const [target, setTarget] = useState(() => places.find((p) => p.id !== from)?.id ?? NEW);
  const [newName, setNewName] = useState("");
  const [newParent, setNewParent] = useState("");
  const [done, setDone] = useState<{ moved: number; locationId: string | null; label: string } | null>(null);
  const { pending, error, go } = useAction();

  // Books that just moved leave this list; drop them from the selection without an effect.
  const present = new Set(books.map((b) => b.copyId));
  const selection = picked.filter((id) => present.has(id));
  const q = normalizeText(filter);
  const shown = q ? books.filter((b) => normalizeText(`${b.title} ${b.author ?? ""}`).includes(q)) : books;

  const toggle = (id: string) => {
    setDone(null);
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur.filter((x) => present.has(x)), id]));
  };
  const allShown = shown.length > 0 && shown.every((b) => selection.includes(b.copyId));
  const toggleAll = () => {
    setDone(null);
    setPicked(allShown ? selection.filter((id) => !shown.some((b) => b.copyId === id)) : [...selection, ...shown.map((b) => b.copyId).filter((id) => !selection.includes(id))]);
  };

  const label = target === NEW ? newName.trim() : target === OFF ? "Not yet shelved" : (places.find((p) => p.id === target)?.label ?? "");
  const ready = selection.length > 0 && (target !== NEW || newName.trim().length > 0);
  const move = () => {
    const to = target === NEW ? { newPlace: newName, parentId: newParent || null } : { locationId: target === OFF ? null : target };
    const moved = selection.length;
    go(
      async () => {
        const res = await moveCopiesAction(selection, to);
        if (res.ok) {
          const parent = places.find((p) => p.id === newParent);
          setDone({ moved: res.data.moved || moved, locationId: res.data.locationId, label: target === NEW && parent ? `${parent.label} / ${label}` : label });
          setPicked([]);
          if (target === NEW) {
            setTarget(res.data.locationId ?? NEW);
            setNewName("");
          }
        }
        return res;
      },
    );
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        {books.length > 8 && (
          <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by title or author" aria-label="Filter books" className="h-9 max-w-xs text-sm" />
        )}
        <button type="button" onClick={toggleAll} className="text-sm text-ink-2 underline-offset-4 hover:text-ink hover:underline">
          {allShown ? "Clear" : q ? `Select these ${shown.length}` : "Select all"}
        </button>
      </div>

      {done && (
        <p role="status" className="rounded-[3px] border border-moss/40 bg-moss/[0.06] px-4 py-3 text-sm text-ink">
          Moved {plural(done.moved, "book")} to <span className="font-medium">{done.label}</span>.{" "}
          <Link href="/library" className="text-ink-2 underline underline-offset-4 hover:text-ink">
            See your shelves
          </Link>
        </p>
      )}

      <ul className="grid grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-5 lg:grid-cols-7">
        {shown.map((b) => {
          const n = selection.indexOf(b.copyId);
          const on = n >= 0;
          return (
            <li key={b.copyId}>
              <button
                type="button"
                aria-pressed={on}
                aria-label={b.author ? `${b.title} by ${b.author}` : b.title}
                onClick={() => toggle(b.copyId)}
                className="group flex w-full flex-col gap-2 text-left focus-visible:outline-none"
              >
                <span className={`relative block rounded-[3px] ring-offset-2 ring-offset-paper transition ${on ? "ring-2 ring-accent" : "group-hover:-translate-y-0.5 group-focus-visible:ring-2 group-focus-visible:ring-ink"}`}>
                  <Cover seed={b.workId} title={b.title} authors={b.author ? [b.author] : []} url={b.coverUrl} className={on ? "" : "opacity-90 group-hover:opacity-100"} />
                  <span
                    aria-hidden
                    className={`num absolute -top-2 -right-2 flex size-7 items-center justify-center rounded-full border-2 text-[13px] font-semibold transition ${on ? "border-accent bg-accent text-accent-ink" : "border-rule-strong bg-paper text-transparent group-hover:border-ink-3"}`}
                  >
                    {on ? n + 1 : ""}
                  </span>
                </span>
                <span className="flex flex-col gap-0.5">
                  <span className="line-clamp-2 font-serif text-[15px] leading-snug">{b.title}</span>
                  <span className="truncate text-xs text-ink-3">{b.lentTo ? `With ${b.lentTo}` : b.author}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {shown.length === 0 && <p className="py-8 text-center text-ink-2">Nothing matches “{filter}”.</p>}

      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-t border-rule-strong bg-paper/95 backdrop-blur lg:bottom-0 lg:left-60 lg:pb-[env(safe-area-inset-bottom)]">
        <form
          className="mx-auto flex max-w-6xl flex-wrap items-end gap-3 px-4 py-3 sm:px-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready && !pending) move();
          }}
        >
          <span className="num min-w-[6.5rem] self-center text-sm text-ink-2">{selection.length ? `${plural(selection.length, "book")} picked` : "Pick some books"}</span>
          <label className="flex min-w-0 flex-1 basis-48 flex-col gap-1">
            <span className="label">Move to</span>
            <Select value={target} onChange={(e) => setTarget(e.target.value)} className="h-9 text-sm">
              {places.map((p) => (
                <option key={p.id} value={p.id} disabled={p.id === from}>
                  {p.label}
                </option>
              ))}
              <option value={NEW}>New shelf…</option>
              {from && <option value={OFF}>Take off this shelf</option>}
            </Select>
          </label>
          {target === NEW && (
            <>
              <label className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
                <span className="label">Name</span>
                <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Hall, top shelf" className="h-9 text-sm" maxLength={60} autoFocus />
              </label>
              {places.length > 0 && (
                <label className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
                  <span className="label">Inside</span>
                  <Select value={newParent} onChange={(e) => setNewParent(e.target.value)} className="h-9 text-sm">
                    <option value="">Nowhere (a room of its own)</option>
                    {places.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </Select>
                </label>
              )}
            </>
          )}
          <Button size="sm" variant="accent" disabled={!ready || pending} className="h-9">
            {pending ? "Moving…" : selection.length ? `Move ${plural(selection.length, "book")}` : "Move"}
          </Button>
          {error && (
            <div className="basis-full">
              <ErrorText>{error}</ErrorText>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
