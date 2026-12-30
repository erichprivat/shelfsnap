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
      <div className="flex flex-wrap items-center gap-1">
        <span className="label w-full">Badges it counts towards</span>
        {counting.length === 0 && <span className="mr-2">None yet.</span>}
        {counting.map((g) => (
          <Link key={g.id} href="/badges" className="choice bg-paper" title={`${g.genre} badge`}>
            <BadgeArt id={g.id} size={22} />
            {g.genre}
          </Link>
        ))}
        <button type="button" onClick={() => setEditing((e) => !e)} aria-expanded={editing} className="link px-2 py-2 text-[15px]">
          {editing ? "Done" : counting.length ? "Change" : "Add a genre"}
        </button>
      </div>
      {editing && (
        <div className="flex flex-col gap-2 bg-paper p-3">
          <p className="text-[15px]">Tap a genre to add or remove this book. It only changes your own badges, moth and challenges.</p>
          <div className="flex flex-wrap gap-1.5">
            {genres.map((g) => (
              <button
                key={g.id}
                type="button"
                aria-pressed={g.counts}
                disabled={pending}
                onClick={() => flip(g)}
                className="choice disabled:opacity-60"
              >
                <BadgeArt id={g.id} size={20} locked={!g.counts} />
                {g.genre}
              </button>
            ))}
          </div>
          <ErrorText>{error}</ErrorText>
        </div>
      )}
    </div>
  );
}
