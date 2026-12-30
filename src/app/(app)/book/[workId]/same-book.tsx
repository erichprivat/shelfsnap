"use client";

import Link from "next/link";
import { useState } from "react";
import { linkBooksAction, myBooksAction, unlinkBookAction, type LinkChoice } from "@/app/actions/books";
import { Button, ErrorText, Input } from "@/components/ui";
import { useAction } from "@/lib/use-action";

/** Other books the reader says are this one, e.g. a translation. A copy of either counts for both. */
export function SameBook({ workId, linked }: { workId: string; linked: LinkChoice[] }) {
  const { pending, error, go } = useAction();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<LinkChoice[] | null>(null);
  const search = () =>
    go(async () => {
      setFound(null);
      const res = await myBooksAction(workId, q);
      if (res.ok) setFound(res.data);
      return res;
    });
  const about = (b: LinkChoice) => [b.author ?? "Unknown author", b.language, b.owned ? "you own it" : null].filter(Boolean).join(", ");
  return (
    <div className="flex flex-col gap-2">
      {linked.length > 0 && (
        <>
          <h3 className="label">The same book as</h3>
          <ul className="flex flex-col gap-1">
            {linked.map((b) => (
              <li key={b.workId} className="flex items-center justify-between gap-3 bg-paper px-3 py-1.5">
                <Link href={`/book/${b.workId}`} className="min-w-0 hover:underline">
                  <span className="block font-semibold break-words">{b.title}</span>
                  <span className="block text-[15px] text-ink-2">{about(b)}</span>
                </Link>
                <Button size="sm" variant="quiet" className="shrink-0" disabled={pending} aria-label={`Unlink ${b.title}`} onClick={() => go(() => unlinkBookAction(workId, b.workId))}>
                  Unlink
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
      {open ? (
        <div className="flex flex-col gap-3 bg-paper p-3">
          <p>Find the other one in your library. Owning either will count for both, and your reading and notes stay on each.</p>
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (q.trim() && !pending) search();
            }}
          >
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Title or author" aria-label="Find a book in your library" autoFocus maxLength={120} className="min-w-0 flex-1 basis-40" />
            <Button variant="line" disabled={pending || !q.trim()}>
              Search
            </Button>
          </form>
          {found?.length === 0 && <p role="status">None of your books match. Add the other one to your library first.</p>}
          {found && found.length > 0 && (
            <ul className="flex flex-col gap-1">
              {found.map((b) => (
                <li key={b.workId} className="flex items-center justify-between gap-3 bg-lining px-3 py-1.5">
                  <span className="min-w-0">
                    <span className="block font-semibold break-words">{b.title}</span>
                    <span className="block text-[15px] text-ink-2">{about(b)}</span>
                  </span>
                  <Button
                    size="sm"
                    className="shrink-0"
                    disabled={pending}
                    aria-label={`${b.title} is the same book`}
                    onClick={() =>
                      go(() => linkBooksAction(workId, b.workId), () => {
                        setOpen(false);
                        setQ("");
                        setFound(null);
                      })
                    }
                  >
                    Same book
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <Button size="sm" variant="quiet" className="self-start" onClick={() => setOpen(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        <Button size="sm" variant="quiet" className="self-start" onClick={() => setOpen(true)}>
          {linked.length ? "Link another" : "Also have it in another language?"}
        </Button>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
