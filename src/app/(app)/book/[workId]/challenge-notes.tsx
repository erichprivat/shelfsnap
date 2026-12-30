"use client";

import Link from "next/link";
import { countForThemeAction, placeBookAction } from "@/app/actions/challenges";
import { ErrorText } from "@/components/ui";
import type { BookChallengeNote } from "@/domain/challenges";
import { useAction } from "@/lib/use-action";

/** Which of your challenges this read counts toward, and bingo squares it could fill. */
export function ChallengeNotes({ workId, notes }: { workId: string; notes: BookChallengeNote[] }) {
  const { pending, error, go } = useAction();
  return (
    <section className="drawer flex flex-col gap-3 sm:p-5">
      <h2 className="display text-[1.4rem]">Challenges</h2>
      <ul className="flex flex-col gap-4">
        {notes.map((n) => (
          <li key={n.challengeId} className="flex flex-col gap-1.5">
            <Link href={`/challenges/${n.challengeId}`} className="self-start font-semibold underline-offset-4 hover:underline">
              {n.title}
            </Link>
            {n.kind === "counts" && <span className="text-[15px] text-ink">This read counts.</span>}
            {n.kind === "wanted" && <span className="text-[15px] text-ink-2">It counts once you finish it.</span>}
            {n.kind === "ask" && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[15px]">Does it fit “{n.theme}”?</span>
                <button type="button" disabled={pending} onClick={() => go(() => countForThemeAction(n.challengeId, workId, true))} className="choice bg-paper disabled:opacity-60">
                  Yes, count it
                </button>
                <button type="button" disabled={pending} onClick={() => go(() => countForThemeAction(n.challengeId, workId, false))} className="choice bg-paper disabled:opacity-60">
                  No
                </button>
              </div>
            )}
            {n.kind === "bingo" && n.placedOn && (
              <span className={`text-[15px] ${n.finished ? "text-ink" : "text-ink-2"}`}>{n.finished ? `On your card: ${n.placedOn}` : `Planned for “${n.placedOn}”. It counts once you finish it.`}</span>
            )}
            {n.kind === "bingo" && !n.placedOn && n.squares.length === 0 && (
              <span className="text-[15px] text-ink-2">
                Doesn&apos;t fit a square by its details.{" "}
                <Link href={`/challenges/${n.challengeId}`} className="link">
                  Place it yourself
                </Link>
              </span>
            )}
            {n.kind === "bingo" && !n.placedOn && n.squares.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[15px] text-ink-2">{n.finished ? "Fits:" : "Plan it for:"}</span>
                {n.squares.map((s) => (
                  <button
                    key={s.square}
                    type="button"
                    disabled={pending}
                    onClick={() => go(() => placeBookAction(n.challengeId, s.square, workId))}
                    className="choice h-auto whitespace-normal text-left bg-paper disabled:opacity-60"
                    title={n.finished ? "Put it on this square" : "Plan it for this square; it counts once you finish it"}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
      <ErrorText>{error}</ErrorText>
    </section>
  );
}
