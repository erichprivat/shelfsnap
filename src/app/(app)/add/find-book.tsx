"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { addCopyAction, addManualBookAction, lookupIsbnAction, searchBooksAction, setStatusAction, type FoundBook } from "@/app/actions/books";
import { ManualBookForm } from "@/components/manual-book-form";
import { Cover } from "@/components/cover";
import { Button, ErrorText, Input } from "@/components/ui";

const TYPE_IT = "This browser can't scan barcodes. Type the 13-digit number under the barcode instead.";

const looksLikeIsbn = (q: string) => /^[\d\s-]{9,17}[\dxX]$/.test(q.trim());

type Intent = "own" | "want" | "reading";
const OPTIONS: Record<Intent, { label: string; done: string; add: (b: FoundBook) => Promise<{ ok: boolean; error?: string }> }> = {
  reading: { label: "I'm reading this", done: "You're reading it", add: (b) => setStatusAction(b.workId, "reading") },
  own: { label: "I own this", done: "In your library", add: (b) => addCopyAction(b.workId, { editionId: b.editionId }) },
  want: { label: "Want to read", done: "On your To buy list", add: (b) => setStatusAction(b.workId, "want_to_read") },
};
const LOST = "That didn't go through. Check your connection and try again.";

/** `reading`: the reader came to say what they're reading now, so that's the main button. */
export function FindBook({ reading = false }: { reading?: boolean }) {
  const intents: Intent[] = reading ? ["reading", "own", "want"] : ["own", "want"];
  const router = useRouter();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<FoundBook[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [scanning, setScanning] = useState(false);
  const [manual, setManual] = useState(false);
  const searched = results !== null || error !== null;

  const search = (query: string) =>
    start(async () => {
      setError(null);
      // Results of the search before this one would look like answers to it.
      setResults(null);
      try {
        if (looksLikeIsbn(query)) {
          const res = await lookupIsbnAction(query);
          if (!res.ok) setError(res.error);
          else if (reading) {
            // Straight to the button they came for, rather than off to the book's page.
            const found = await searchBooksAction(query);
            if (found.ok && found.data.length > 0) setResults(found.data);
            else router.push(`/book/${res.data.workId}`);
          } else router.push(`/book/${res.data.workId}`);
          return;
        }
        const res = await searchBooksAction(query);
        if (res.ok) setResults(res.data);
        else setError(res.error);
      } catch {
        setError(LOST);
      }
    });

  return (
    <div className="flex flex-col gap-6">
      <form
        className="drawer flex flex-col gap-3 sm:flex-row sm:p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim().length >= 2) search(q);
        }}
      >
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Title, author or ISBN" aria-label="Title, author or ISBN" className="min-h-13!" autoFocus />
        <div className="flex gap-2">
          <Button size="lg" disabled={pending || q.trim().length < 2}>
            {pending ? "Searching…" : "Search"}
          </Button>
          <Button size="lg" variant="line" type="button" className="whitespace-nowrap" onClick={() => setScanning((v) => !v)}>
            {scanning ? "Stop" : "Scan barcode"}
          </Button>
        </div>
      </form>
      {scanning && (
        <Scanner
          onCode={(code) => {
            setScanning(false);
            setQ(code);
            search(code);
          }}
          onError={(message) => {
            setScanning(false);
            setError(message);
          }}
        />
      )}
      <ErrorText>{error}</ErrorText>
      {results && results.length === 0 && !manual && <p role="status">No books found. Try fewer words or the ISBN, or type it in yourself.</p>}
      {results && results.length > 0 && (
        <ul className="flex flex-col gap-1">
          {results.map((b) => (
            <Result key={b.workId} book={b} intents={intents} />
          ))}
        </ul>
      )}
      {manual ? (
        <ManualBookForm
          initial={{ title: looksLikeIsbn(q) ? "" : q, isbn: looksLikeIsbn(q) ? q : "" }}
          submits={intents.map((i) => ({ label: OPTIONS[i].label, value: i }))}
          pending={pending}
          onSubmit={(book, intent) =>
            start(async () => {
              setError(null);
              try {
                const res = await addManualBookAction(book, intent);
                if (res.ok) router.push(`/book/${res.data}`);
                else setError(res.error);
              } catch {
                setError(LOST);
              }
            })
          }
          onCancel={() => setManual(false)}
        />
      ) : (
        searched && (
          <Button type="button" variant="line" className="self-start" onClick={() => setManual(true)}>
            Type it in yourself
          </Button>
        )
      )}
    </div>
  );
}

function Result({ book, intents }: { book: FoundBook; intents: Intent[] }) {
  const [pending, start] = useTransition();
  const [done, setDone] = useState<Intent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const act = (intent: Intent) =>
    start(async () => {
      setError(null);
      try {
        const res = await OPTIONS[intent].add(book);
        if (res.ok) setDone(intent);
        else setError(res.error ?? null);
      } catch {
        setError(LOST);
      }
    });
  return (
    <li className="flex gap-4 bg-lining p-3">
      <Link href={`/book/${book.workId}`} className="w-14 shrink-0" tabIndex={-1} aria-hidden>
        <Cover seed={book.workId} title={book.title} authors={book.authors} url={book.coverUrl} size="sm" />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Link href={`/book/${book.workId}`} className="flex min-w-0 flex-col hover:underline">
          <span className="text-[1.1rem] leading-snug font-semibold break-words">{book.title}</span>
          <span className="text-ink-2">{[book.authors.slice(0, 2).join(", ") || "Unknown author", book.year].filter(Boolean).join(", ")}</span>
        </Link>
        <div className="flex shrink-0 flex-col gap-1.5 sm:max-w-md sm:items-end">
          {done ? (
            <p role="status" className="flex flex-wrap items-center gap-x-4 font-semibold">
              {OPTIONS[done].done}
              <Link href={`/book/${book.workId}`} className="link py-2">
                Open the book
              </Link>
            </p>
          ) : (
            <div className="flex flex-wrap gap-2 sm:justify-end">
              {intents.map((i, at) => (
                <Button key={i} size="sm" variant={at === 0 ? "ink" : "line"} disabled={pending} aria-label={`${OPTIONS[i].label}: ${book.title}`} onClick={() => act(i)}>
                  {OPTIONS[i].label}
                </Button>
              ))}
            </div>
          )}
          <ErrorText>{error}</ErrorText>
        </div>
      </div>
    </li>
  );
}

function Scanner({ onCode, onError }: { onCode: (code: string) => void; onError: (message: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const callbacks = useRef({ onCode, onError });
  useEffect(() => {
    callbacks.current = { onCode, onError };
  });
  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) return callbacks.current.onError(TYPE_IT);
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      } catch (e) {
        const denied = e instanceof DOMException && e.name === "NotAllowedError";
        return callbacks.current.onError(denied ? "Readmoth isn't allowed to use the camera. Allow it in your browser settings, or type the 13-digit number under the barcode." : TYPE_IT);
      }
      if (stopped || !video.current) return stream.getTracks().forEach((t) => t.stop());
      video.current.srcObject = stream;
      try {
        await video.current.play();
        const { isbnDetector, isIsbnBarcode } = await import("@/lib/isbn-scanner");
        const detector = await isbnDetector();
        while (!stopped) {
          const codes = video.current.readyState >= 2 ? await detector.detect(video.current).catch(() => []) : [];
          const isbn = codes.map((c) => c.rawValue).find(isIsbnBarcode);
          if (isbn) return callbacks.current.onCode(isbn);
          await new Promise((r) => setTimeout(r, 200));
        }
      } catch {
        if (!stopped) callbacks.current.onError(TYPE_IT);
      }
    })();
    return () => {
      stopped = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  return (
    <div className="relative aspect-video max-w-xl overflow-hidden bg-[#0a0c0b]">
      <video ref={video} className="h-full w-full object-cover" muted playsInline />
      <span className="absolute inset-x-[15%] top-1/2 h-[3px] bg-pin" />
      <span className="absolute inset-x-0 bottom-0 bg-lining px-3 py-2">Point at the barcode on the back cover</span>
    </div>
  );
}
