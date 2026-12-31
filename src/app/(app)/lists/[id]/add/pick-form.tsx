"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { addManyToListAction } from "@/app/actions/lists";
import { Cover } from "@/components/cover";
import { Button, ErrorText, Input, Select } from "@/components/ui";
import type { ReadingStatus } from "@/db/schema";
import { matchesSearch } from "@/domain/text";
import { fillOf, GENRES, type Genre } from "@/lib/genre";
import { plural } from "@/lib/labels";
import { useAction } from "@/lib/use-action";

export type PickGroup = "want" | "unread" | "tobuy" | "read" | "all";
export type PickBook = { workId: string; title: string; author: string | null; coverUrl: string | null; genre: Genre; status: ReadingStatus | null; groups: PickGroup[]; places: string[] };

const GROUPS: [PickGroup, string][] = [
  ["want", "Want to read"],
  ["unread", "Owned, not read"],
  ["tobuy", "To buy"],
  ["read", "Read"],
  ["all", "Everything"],
];
/** Covers drawn at first; a big library would load hundreds at once. */
const PAGE = 64;

export function PickForm({ listId, books, places, already }: { listId: string; books: PickBook[]; places: { id: string; label: string }[]; already: number }) {
  const router = useRouter();
  const groups = GROUPS.map(([key, label]) => ({ key, label, count: books.filter((b) => b.groups.includes(key)).length })).filter((g) => g.count > 0);
  const [group, setGroup] = useState<PickGroup>(groups[0]!.key);
  const [genre, setGenre] = useState<Genre | "">("");
  const [place, setPlace] = useState("");
  const [filter, setFilter] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [picked, setPicked] = useState<string[]>([]);
  const { pending, error, go } = useAction();

  const q = filter.trim();
  const genres = (Object.keys(GENRES) as Genre[]).filter((g) => books.some((b) => b.genre === g));
  const usedPlaces = places.filter((p) => books.some((b) => b.places.includes(p.id)));
  const shown = books.filter((b) => b.groups.includes(group) && (!genre || b.genre === genre) && (!place || b.places.includes(place)) && (!q || matchesSearch(`${b.title} ${b.author ?? ""}`, q)));
  const allShown = shown.length > 0 && shown.every((b) => picked.includes(b.workId));
  const narrow = (change: () => void) => {
    change();
    setLimit(PAGE);
  };
  const toggle = (id: string) => setPicked((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  const toggleAll = () => {
    const ids = shown.map((b) => b.workId);
    setPicked((cur) => (allShown ? cur.filter((id) => !ids.includes(id)) : [...cur, ...ids.filter((id) => !cur.includes(id))]));
  };

  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label="Which books" className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
        {groups.map((g) => (
          <button key={g.key} type="button" aria-pressed={g.key === group} onClick={() => narrow(() => setGroup(g.key))} className="choice shrink-0">
            {g.label}
            <span className="data">{g.count}</span>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Input type="search" value={filter} onChange={(e) => narrow(() => setFilter(e.target.value))} placeholder="Title or author" aria-label="Find among these books" className="col-span-2 sm:col-span-1" />
        {genres.length > 1 && (
          <Select value={genre} onChange={(e) => narrow(() => setGenre(e.target.value as Genre | ""))} aria-label="Genre">
            <option value="">Any genre</option>
            {genres.map((g) => (
              <option key={g} value={g}>
                {GENRES[g].name}
              </option>
            ))}
          </Select>
        )}
        {usedPlaces.length > 0 && (
          <Select value={place} onChange={(e) => narrow(() => setPlace(e.target.value))} aria-label="Shelf">
            <option value="">Any shelf</option>
            {usedPlaces.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </Select>
        )}
      </div>

      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <p role="status">
          {shown.length === 0 ? "No books match that." : plural(shown.length, "book")}
          {already > 0 && <span className="text-ink-2"> ({already} already on the list)</span>}
        </p>
        {shown.length > 0 && (
          <button type="button" onClick={toggleAll} className="link py-2">
            {allShown ? "Clear these" : `Select all ${shown.length}`}
          </button>
        )}
      </div>

      {shown.length > 0 && (
        <ul className="drawer grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-5 sm:gap-x-4 lg:grid-cols-8">
          {shown.slice(0, limit).map((b) => {
            const n = picked.indexOf(b.workId);
            const on = n >= 0;
            return (
              <li key={b.workId} className="min-w-0">
                <button type="button" aria-pressed={on} aria-label={b.author ? `${b.title} by ${b.author}` : b.title} onClick={() => toggle(b.workId)} className="flex w-full flex-col gap-2 text-left">
                  <span className={`relative block w-full ${on ? "outline-4 outline-offset-2 outline-pin" : "hover:outline-2 hover:outline-ink"}`}>
                    <Cover seed={b.workId} title={b.title} authors={b.author ? [b.author] : []} url={b.coverUrl} genre={b.genre} fill={fillOf(b.status)} />
                    {on && (
                      <span aria-hidden className="data absolute top-0 right-0 flex h-8 min-w-8 items-center justify-center bg-pin px-1.5 text-[1rem]! text-on-pin">
                        {n + 1}
                      </span>
                    )}
                  </span>
                  <span className="flex w-full min-w-0 flex-col gap-0.5">
                    <span className="line-clamp-2 text-[15px] leading-snug font-semibold">{b.title}</span>
                    <span className="truncate text-[15px] text-ink-2">{b.author}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {shown.length > limit && (
        <Button type="button" variant="line" className="self-start" onClick={() => setLimit(limit + PAGE)}>
          Show {Math.min(PAGE, shown.length - limit)} more
        </Button>
      )}

      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-2 border-ink bg-paper p-3 lg:bottom-3">
        <p role="status" className="font-semibold">
          {picked.length ? `${picked.length} picked` : "Pick some books"}
        </p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {picked.length > 0 && (
            <Button type="button" variant="quiet" disabled={pending} onClick={() => setPicked([])}>
              Clear
            </Button>
          )}
          <Button
            type="button"
            disabled={pending || picked.length === 0}
            onClick={() =>
              go(async () => {
                const res = await addManyToListAction(listId, picked);
                if (res.ok) router.push(`/lists/${listId}`);
                return res;
              })
            }
          >
            {pending ? "Adding…" : "Add to the list"}
          </Button>
        </div>
        <ErrorText>{error}</ErrorText>
      </div>
    </div>
  );
}
