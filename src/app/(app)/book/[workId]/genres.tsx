"use client";

import Link from "next/link";
import { useState } from "react";
import { setGenreTagAction } from "@/app/actions/books";
import { BadgeArt } from "@/components/badge-art";
import { ErrorText } from "@/components/ui";
import type { BookGenre } from "@/domain/badges";
import { useAction } from "@/lib/use-action";

/**
 * Which badge genres this book counts toward for you, and a way to say otherwise when its details
 * are wrong or thin. Your say only changes your own badges.
 */
export function BookGenres({ workId, genres }: { workId: string; genres: BookGenre[] }) {
  const [editing, setEditing] = useState(false);
  const { pending, error, go } = useAction();
  const counting = genres.filter((g) => g.counts);
  // Flip what counts: back to the details where that gives the wanted answer, an override otherwise.
  const flip = (g: BookGenre) => {
    const want = !g.counts;
    go(() => setGenreTagAction(workId, g.id, want === g.auto ? null : want));
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="label mr-1">Counts toward</span>
        {counting.length === 0 && <span className="text-sm text-ink-3">no badge yet</span>}
        {counting.map((g) => (
          <Link key={g.id} href="/badges" className="flex items-center gap-1.5 rounded-full border border-rule-strong py-0.5 pr-3 pl-0.5 text-[13px] text-ink-2 hover:border-ink hover:text-ink" title={`${g.art} badge`}>
            <BadgeArt id={g.id} size={22} />
            {g.genre}
          </Link>
        ))}
        <button type="button" onClick={() => setEditing((e) => !e)} className="ml-1 text-[13px] text-ink-3 underline-offset-4 hover:text-ink hover:underline">
          {editing ? "Done" : counting.length ? "Not right?" : "Add a genre"}
        </button>
      </div>
      {editing && (
        <div className="flex flex-col gap-2 rounded-[3px] border border-rule bg-paper-raised p-3">
          <p className="text-xs text-ink-3">Tap to change which badges this book counts toward for you. Marked ones come from its details.</p>
          <div className="flex flex-wrap gap-1.5">
            {genres.map((g) => (
              <button
                key={g.id}
                type="button"
                aria-pressed={g.counts}
                disabled={pending}
                onClick={() => flip(g)}
                className="flex items-center gap-1.5 rounded-full border border-rule-strong py-0.5 pr-3 pl-0.5 text-[13px] text-ink-2 hover:border-ink hover:text-ink disabled:opacity-60 aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper"
              >
                <BadgeArt id={g.id} size={20} locked={!g.counts} />
                {g.genre}
                {g.auto && <span className="text-[10px] opacity-70">·details</span>}
              </button>
            ))}
          </div>
          <ErrorText>{error}</ErrorText>
        </div>
      )}
    </div>
  );
}
