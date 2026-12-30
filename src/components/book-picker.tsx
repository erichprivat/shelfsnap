"use client";

import { useState, useTransition } from "react";
import { searchBooksAction, type FoundBook } from "@/app/actions/books";
import { BookLine } from "./book-line";
import { ManualBookForm } from "./manual-book-form";
import { Button, ErrorText, Input } from "./ui";

export type PickedBook = { editionId: string } | { title: string; author: string | null; isbn: string | null };

/** Search the catalogue for a book, or type it in when it isn't there. */
export function BookPicker({ initialQuery = "", pending, onPick, onCancel }: { initialQuery?: string; pending?: boolean; onPick: (book: PickedBook) => void; onCancel?: () => void }) {
  const [q, setQ] = useState(initialQuery.slice(0, 120));
  const [results, setResults] = useState<FoundBook[] | null>(null);
  const [manual, setManual] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searching, start] = useTransition();
  const search = () =>
    start(async () => {
      setError(null);
      // Results of the search before this one would look like answers to it.
      setResults(null);
      try {
        const res = await searchBooksAction(q);
        if (res.ok) setResults(res.data);
        else setError(res.error);
      } catch {
        setError("The search didn't go through. Check your connection and try again.");
      }
    });

  if (manual) {
    return (
      <ManualBookForm
        initial={{ title: initialQuery && q === initialQuery.slice(0, 120) ? "" : q }}
        submits={[{ label: "Use this book", value: "use" }]}
        pending={pending}
        onSubmit={(b) => onPick({ title: b.title, author: b.author || null, isbn: b.isbn || null })}
        onCancel={() => setManual(false)}
      />
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim().length >= 2) search();
        }}
      >
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Title, author or ISBN" aria-label="Search for the book" className="min-w-0 flex-1 basis-48" autoFocus />
        <Button variant="line" disabled={searching || q.trim().length < 2}>
          {searching ? "Searching…" : "Search"}
        </Button>
      </form>
      <div role="status" className="contents">
        {results?.length === 0 && <p>Nothing found. Try fewer words, or type it in yourself.</p>}
      </div>
      {results && results.length > 0 && (
        <ul className="flex max-h-96 flex-col gap-1 overflow-y-auto">
          {results.map((b) => (
            <li key={b.editionId}>
              <button type="button" disabled={pending} onClick={() => onPick({ editionId: b.editionId })} className="w-full bg-paper p-2 text-left hover:bg-sunk">
                <BookLine book={b} compact />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-x-4">
        <Button type="button" size="sm" variant="quiet" onClick={() => setManual(true)}>
          Type it in yourself
        </Button>
        {onCancel && (
          <Button type="button" size="sm" variant="quiet" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
