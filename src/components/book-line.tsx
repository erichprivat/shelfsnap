import { Cover } from "./cover";

export type BookSummary = { editionId: string; workId: string; title: string; authors: string[]; year: number | null; coverUrl: string | null; language?: string | null };

/** A book in one line: small cover, title, and who wrote it when. */
export function BookLine({ book, compact }: { book: BookSummary; compact?: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Cover seed={book.workId} title={book.title} authors={book.authors} url={book.coverUrl} size="sm" className={compact ? "w-10 shrink-0" : "w-12 shrink-0"} />
      <span className="flex min-w-0 flex-col">
        <span className="line-clamp-2 leading-snug font-semibold break-words">{book.title}</span>
        <span className="line-clamp-2 text-[15px] text-ink-2">{[book.authors[0] ?? "Unknown author", book.year, book.language].filter(Boolean).join(", ")}</span>
      </span>
    </span>
  );
}
