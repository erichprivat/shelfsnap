"use client";

import Link from "next/link";
import { useState } from "react";
import { moveCopiesAction } from "@/app/actions/books";
import { Cover } from "@/components/cover";
import { Button, ErrorText, Input, Select } from "@/components/ui";
import { plural } from "@/lib/labels";
import { useAction } from "@/lib/use-action";
import { matchesSearch } from "@/domain/text";

export type ShelveBook = { copyId: string; workId: string; title: string; author: string | null; coverUrl: string | null; lentTo: string | null };
type Place = { id: string; parentId: string | null; label: string };

const NEW = "__new";
const OFF = "__off";

export function ShelveForm({ from, books, places }: { from: string | null; books: ShelveBook[]; places: Place[] }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [filter, setFilter] = useState("");
  const [target, setTarget] = useState("");
  const [newName, setNewName] = useState("");
  const [newParent, setNewParent] = useState("");
  const [done, setDone] = useState<{ moved: number; locationId: string | null; label: string } | null>(null);
  const { pending, error, go } = useAction();

  // Books that just moved leave this list; drop them from the selection without an effect.
  const present = new Set(books.map((b) => b.copyId));
  const selection = picked.filter((id) => present.has(id));
  const q = filter.trim();
  const shown = q ? books.filter((b) => matchesSearch(`${b.title} ${b.author ?? ""}`, q)) : books;

  const toggle = (id: string) => {
    setDone(null);
    setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur.filter((x) => present.has(x)), id]));
  };
  const allShown = shown.length > 0 && shown.every((b) => selection.includes(b.copyId));
  const toggleAll = () => {
    setDone(null);
    setPicked(allShown ? selection.filter((id) => !shown.some((b) => b.copyId === id)) : [...selection, ...shown.map((b) => b.copyId).filter((id) => !selection.includes(id))]);
  };

  const label = target === NEW ? newName.trim() : target === OFF ? "no shelf" : (places.find((p) => p.id === target)?.label ?? "");
  const ready = selection.length > 0 && target !== "" && (target !== NEW || newName.trim().length > 0);
  const move = () => {
    const to = target === NEW ? { newPlace: newName, parentId: newParent || null } : { locationId: target === OFF ? null : target };
    const moved = selection.length;
    go(
      async () => {
        const res = await moveCopiesAction(selection, to);
        if (res.ok) {
          const parent = places.find((p) => p.id === newParent);
          setDone({ moved: res.data.moved || moved, locationId: res.data.locationId, label: target === NEW && parent ? `${parent.label}, ${label}` : label });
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
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        {books.length > 8 && (
          <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Title or author" aria-label="Find among these books" className="sm:max-w-xs" />
        )}
        <button type="button" onClick={toggleAll} className="link py-2">
          {allShown ? "Clear" : q ? `Select these ${shown.length}` : "Select all"}
        </button>
      </div>

      {done && (
        <p role="status" className="drawer">
          {done.locationId ? <>{plural(done.moved, "book")} moved to <b>{done.label}</b>.</> : <>{plural(done.moved, "book")} taken off the shelf.</>}{" "}
          <Link href="/library" className="link">
            See your shelves
          </Link>
        </p>
      )}

      <ul className="drawer grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-5 sm:gap-x-4 lg:grid-cols-8">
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
                className="flex w-full flex-col gap-2 text-left"
              >
                <span className={`relative block ${on ? "outline-4 outline-offset-2 outline-pin" : "hover:outline-2 hover:outline-ink"}`}>
                  <Cover seed={b.workId} title={b.title} authors={b.author ? [b.author] : []} url={b.coverUrl} />
                  {on && (
                    <span aria-hidden className="data absolute top-0 right-0 flex h-8 min-w-8 items-center justify-center bg-pin px-1.5 text-[1rem]! text-on-pin">
                      {n + 1}
                    </span>
                  )}
                </span>
                <span className="flex flex-col gap-0.5">
                  <span className="line-clamp-2 text-[15px] leading-snug font-semibold">{b.title}</span>
                  <span className="truncate text-[15px] text-ink-2">{b.lentTo ? `With ${b.lentTo}` : b.author}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {shown.length === 0 && <p>None of these books match “{filter}”.</p>}

      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 border-2 border-ink bg-paper lg:bottom-3">
        <form
          className="flex flex-wrap items-end gap-3 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready && !pending) move();
          }}
        >
          <p className="min-w-28 basis-full font-semibold sm:basis-auto sm:self-center" role="status">{selection.length ? `${plural(selection.length, "book")} picked` : "Pick some books"}</p>
          <label className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
            <span className="label">Move to</span>
            <Select value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="" disabled>
                Choose a shelf
              </option>
              {places.map((p) => (
                <option key={p.id} value={p.id} disabled={p.id === from}>
                  {p.label}
                </option>
              ))}
              <option value={NEW}>New shelf</option>
              {from && <option value={OFF}>Take off this shelf</option>}
            </Select>
          </label>
          {target === NEW && (
            <>
              <label className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
                <span className="label">Name</span>
                <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Hall, top shelf" maxLength={60} autoFocus />
              </label>
              {places.length > 0 && (
                <label className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
                  <span className="label">Inside</span>
                  <Select value={newParent} onChange={(e) => setNewParent(e.target.value)}>
                    <option value="">No room, it stands alone</option>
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
          <Button disabled={!ready || pending} className="min-h-12">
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
