"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { countForThemeAction } from "@/app/actions/challenges";
import type { ThemeBoard, ThemeBook } from "@/domain/challenges";
import { Cover } from "@/components/cover";
import { ErrorText } from "@/components/ui";
import type { Fill } from "@/lib/genre";
import { plural } from "@/lib/labels";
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

/** Looks again while books are being looked up, for five minutes at most: the day's budget may have run out. */
function useLookAgain(waiting: boolean) {
  const router = useRouter();
  const left = useRef(30);
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => {
      if (left.current-- > 0) router.refresh();
      else clearInterval(timer);
    }, 10_000);
    return () => clearInterval(timer);
  }, [waiting, router]);
}

/**
 * The books of a monthly or themed challenge: what counts, what was read but doesn't count yet, and what's in the
 * library that would. `reads` is the monthly badge's kind of book; without it the challenge has the reader's own theme,
 * and `judged` says nobody but them can tell what fits.
 */
export function ThemeBooks({ challengeId, board, reads, judged = false, over = false, member }: { challengeId: string; board: ThemeBoard; reads?: string; judged?: boolean; over?: boolean; member: boolean }) {
  const { pending, error, go } = useAction();
  useLookAgain(!over && member && board.waiting > 0);
  const toggle = (workId: string, fits: boolean) => go(() => countForThemeAction(challengeId, workId, fits));
  return (
    <div className="grid items-start gap-3 lg:grid-cols-2">
      <section className="drawer flex flex-col gap-3 sm:p-5">
        <h2 className="display text-[1.4rem]">Books that count</h2>
        {board.counted.length === 0 ? (
          <p>
            {over
              ? "None. If you finished one before the end, mark it Read with that day and it still counts."
              : reads
                ? `None yet. Finish one of the ${reads} this month and it counts by itself.`
                : judged
                  ? "None yet. When you finish a book, say here or on the finish screen whether it fits."
                  : "None yet. Finish a book that fits and it counts by itself."}
          </p>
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
            <h3 className="label">Also finished {reads ? "this month" : "during the challenge"}</h3>
            <p className="text-[15px] text-ink-2">If one of these fits, count it yourself.{reads && " It counts for the badge too."}</p>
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
      {!judged && !over && (
      <section className="drawer flex flex-col gap-3 sm:p-5">
        <h2 className="display text-[1.4rem]">In your library, not read yet</h2>
        {board.waiting > 0 && (
          <p role="status">
            Claude has {plural(board.waiting, "more book", "more books")} of yours to look at. The ones that fit show up here.
          </p>
        )}
        {board.suggestions.length === 0 ? (
          board.waiting === 0 && <p>{reads ? `None of your unread books are listed as ${reads}. Any other that fits will do.` : "None of your unread books clearly fit. Any other that does will do."}</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {board.suggestions.map((b) => (
              <Row key={b.workId} b={b} fill="blank" />
            ))}
          </ul>
        )}
      </section>
      )}
    </div>
  );
}
