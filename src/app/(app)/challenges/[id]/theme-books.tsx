"use client";

import Link from "next/link";
import { countForThemeAction } from "@/app/actions/challenges";
import type { ThemeBoard, ThemeBook } from "@/domain/challenges";
import { Cover } from "@/components/cover";
import { ErrorText } from "@/components/ui";
import type { Fill } from "@/lib/genre";
import { useAction } from "@/lib/use-action";

function Row({ b, fill, children }: { b: ThemeBook; fill: Fill; children?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 bg-paper p-2.5">
      <Link href={`/book/${b.workId}`} className="group flex min-h-11 min-w-0 flex-[1_1_12rem] items-center gap-3">
        <Cover seed={b.workId} title={b.title} authors={b.author ? [b.author] : []} url={b.coverUrl} size="sm" genre={b.genre} fill={fill} className="w-10 shrink-0" />
        <span className="flex min-w-0 flex-col">
          <span className="line-clamp-2 leading-tight font-semibold group-hover:underline">{b.title}</span>
          <span className="truncate text-[15px] text-ink-2">{b.author}</span>
        </span>
      </Link>
      {children}
    </li>
  );
}

/** A monthly challenge's books: what counts, what was read but doesn't count yet, and what's in the library that would. */
export function ThemeBooks({ challengeId, board, reads, member }: { challengeId: string; board: ThemeBoard; reads: string; member: boolean }) {
  const { pending, error, go } = useAction();
  const toggle = (workId: string, fits: boolean) => go(() => countForThemeAction(challengeId, workId, fits));
  return (
    <div className="grid items-start gap-3 lg:grid-cols-2">
      <section className="drawer flex flex-col gap-3 sm:p-5">
        <h2 className="display text-[1.4rem]">Books that count</h2>
        {board.counted.length === 0 ? (
          <p>None yet. Finish one of the {reads} this month and it counts by itself.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {board.counted.map((b) => (
              <Row key={b.workId} b={b} fill="full">
                {member && (
                  <button type="button" disabled={pending} onClick={() => toggle(b.workId, false)} className="link min-h-11 px-1 text-[15px]" aria-label={`Don't count ${b.title}`}>
                    Don&apos;t count
                  </button>
                )}
              </Row>
            ))}
          </ul>
        )}
        {member && board.others.length > 0 && (
          <div className="mt-3 flex flex-col gap-2">
            <h3 className="label">Also finished this month</h3>
            <p className="text-[15px] text-ink-2">If one of these fits, count it yourself. It counts for the badge too.</p>
            <ul className="flex flex-col gap-1.5">
              {board.others.map((b) => (
                <Row key={b.workId} b={b} fill="full">
                  <button type="button" disabled={pending} onClick={() => toggle(b.workId, true)} className="choice shrink-0" aria-label={`Count ${b.title}`}>
                    Count it
                  </button>
                </Row>
              ))}
            </ul>
          </div>
        )}
        <ErrorText>{error}</ErrorText>
      </section>
      <section className="drawer flex flex-col gap-3 sm:p-5">
        <h2 className="display text-[1.4rem]">In your library, not read yet</h2>
        {board.suggestions.length === 0 ? (
          <p>None of your unread books are listed as {reads}. Any other that fits will do.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {board.suggestions.map((b) => (
              <Row key={b.workId} b={b} fill="blank" />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
