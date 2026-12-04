"use client";

import Link from "next/link";
import { countForThemeAction } from "@/app/actions/challenges";
import type { ThemeBoard, ThemeBook } from "@/domain/challenges";
import { Cover } from "@/components/cover";
import { ErrorText } from "@/components/ui";
import { useAction } from "@/lib/use-action";

function Row({ b, children }: { b: ThemeBook; children?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 border-b border-rule py-2.5">
      <Link href={`/book/${b.workId}`} className="w-9 shrink-0">
        <Cover seed={b.workId} title={b.title} authors={b.author ? [b.author] : []} url={b.coverUrl} size="sm" />
      </Link>
      <Link href={`/book/${b.workId}`} className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-serif text-[16px] hover:underline">{b.title}</span>
        <span className="truncate text-xs text-ink-3">{b.author}</span>
      </Link>
      {children}
    </li>
  );
}

/** A monthly challenge's books: what counts, what was read but doesn't count yet, and what's on the shelf that would. */
export function ThemeBooks({ challengeId, board, reads, member }: { challengeId: string; board: ThemeBoard; reads: string; member: boolean }) {
  const { pending, error, go } = useAction();
  const toggle = (workId: string, fits: boolean) => go(() => countForThemeAction(challengeId, workId, fits));
  return (
    <section className="grid gap-10 lg:grid-cols-2">
      <div className="flex flex-col gap-3">
        <h2 className="border-b border-rule pb-2 font-serif text-2xl">Counting this month</h2>
        {board.counted.length === 0 ? (
          <p className="text-[15px] text-ink-2">Nothing yet. Finish one of the {reads} this month and it counts by itself.</p>
        ) : (
          <ul className="flex flex-col">
            {board.counted.map((b) => (
              <Row key={b.workId} b={b}>
                {b.byReader ? (
                  <button disabled={pending || !member} onClick={() => toggle(b.workId, false)} className="shrink-0 text-[13px] text-ink-3 hover:text-accent">
                    Don&apos;t count
                  </button>
                ) : (
                  <span className="flex shrink-0 items-baseline gap-3">
                    <span className="text-[13px] text-moss">Counts</span>
                    {member && (
                      <button disabled={pending} onClick={() => toggle(b.workId, false)} className="text-[12px] text-ink-3 hover:text-accent">
                        Doesn&apos;t fit
                      </button>
                    )}
                  </span>
                )}
              </Row>
            ))}
          </ul>
        )}
        {member && board.others.length > 0 && (
          <div className="mt-4 flex flex-col gap-2">
            <span className="label">Also finished this month</span>
            <p className="text-sm text-ink-3">If one of these fits but its details don&apos;t say so, count it yourself. It counts toward the badge too.</p>
            <ul className="flex flex-col">
              {board.others.map((b) => (
                <Row key={b.workId} b={b}>
                  <button disabled={pending} onClick={() => toggle(b.workId, true)} className="shrink-0 rounded-full border border-rule-strong px-3 py-1 text-[12px] text-ink-2 hover:border-moss hover:text-moss">
                    It fits
                  </button>
                </Row>
              ))}
            </ul>
          </div>
        )}
        <ErrorText>{error}</ErrorText>
      </div>
      <div className="flex flex-col gap-3">
        <h2 className="border-b border-rule pb-2 font-serif text-2xl">From your shelves</h2>
        {board.suggestions.length === 0 ? (
          <p className="text-[15px] text-ink-2">None of your unread books look like {reads}, as far as their details tell. Anything you finish this month that fits will do.</p>
        ) : (
          <ul className="flex flex-col">
            {board.suggestions.map((b) => (
              <Row key={b.workId} b={b} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
