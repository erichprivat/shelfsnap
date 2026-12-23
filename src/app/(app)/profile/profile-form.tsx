"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { checkHandleAction, saveProfileAction } from "@/app/actions/profile";
import { EMBLEM_ART, ReaderPlate } from "@/components/reader-plate";
import { Button, ErrorText, Input } from "@/components/ui";
import { useAction } from "@/lib/use-action";
import { EMBLEMS, PLATE_COLOURS, type Emblem, type PlateColour } from "@/lib/plates";

export type ProfileStart = { name: string; handle: string; emblem: Emblem; colour: PlateColour; bio: string; genres: string[] };

const initials = (name: string, handle: string) => {
  const words = (name.trim() || handle).replace(/^@/, "").split(/[\s_.-]+/).filter(Boolean);
  return (words.length > 1 ? words[0]![0]! + words.at(-1)![0]! : (words[0] ?? "?").slice(0, 2)).toUpperCase();
};

/** Name, handle, bookplate, a line about you and the genres you love, with the plate drawn as you go. */
export function ProfileForm({ start, genres, next, submitLabel = "Save", short = false }: { start: ProfileStart; genres: { id: string; genre: string }[]; next: string; submitLabel?: string; /** Only what others recognise you by, with a way to skip. */ short?: boolean }) {
  const router = useRouter();
  const [name, setName] = useState(start.name);
  const [handle, setHandle] = useState(start.handle);
  const [emblem, setEmblem] = useState<Emblem>(start.emblem);
  const [colour, setColour] = useState<PlateColour>(start.colour);
  const [bio, setBio] = useState(start.bio);
  const [picked, setPicked] = useState<string[]>(start.genres);
  const [free, setFree] = useState<boolean | null>(null);
  const { pending, error, go } = useAction();

  // Says whether the handle is free a moment after typing stops.
  useEffect(() => {
    const h = handle.trim().replace(/^@/, "").toLowerCase();
    if (h.length < 3) return;
    const t = setTimeout(async () => {
      const res = await checkHandleAction(h);
      setFree(res.ok ? res.data : null);
    }, 400);
    return () => clearTimeout(t);
  }, [handle]);

  const plate = { initials: initials(name, handle), emblem, colour };
  // "@profile" means: go to the profile page under the handle just saved.
  const save = () =>
    go(async () => {
      const res = await saveProfileAction({ name, handle, emblem, colour, bio, genres: picked });
      if (res.ok) router.push(next === "@profile" ? `/u/${res.data}` : next);
      return res;
    });

  return (
    <form
      className="grid gap-8 lg:grid-cols-[1fr_13rem]"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="flex flex-col gap-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="label">Your name</span>
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="As friends know you" autoComplete="name" required />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="label">Handle</span>
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3">@</span>
              <Input
                value={handle}
                onChange={(e) => {
                  setHandle(e.target.value.replace(/[^A-Za-z0-9_@]/g, "").slice(0, 21));
                  setFree(null);
                }}
                className="pl-7"
                aria-describedby="handle-note"
                required
              />
            </div>
            <span id="handle-note" className={`text-xs ${free === false ? "text-accent" : "text-ink-3"}`}>
              {free === false ? "Taken, or not allowed. Try another." : free ? "Free. Friends can find you by it." : "3–20 letters, numbers or underscores."}
            </span>
          </label>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="label mb-2">Emblem</legend>
          <div className="flex flex-wrap gap-2">
            {EMBLEMS.map((e) => (
              <button
                key={e}
                type="button"
                aria-pressed={emblem === e}
                aria-label={e}
                title={e}
                onClick={() => setEmblem(e)}
                className="flex size-11 items-center justify-center rounded-[4px] border border-rule-strong text-ink-2 hover:border-ink hover:text-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper"
              >
                <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden>
                  {EMBLEM_ART[e]}
                </svg>
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="label mb-2">Colour</legend>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(PLATE_COLOURS) as PlateColour[]).map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={colour === c}
                aria-label={PLATE_COLOURS[c].name}
                title={PLATE_COLOURS[c].name}
                onClick={() => setColour(c)}
                className="size-9 rounded-full border-2 border-transparent ring-offset-2 ring-offset-paper aria-pressed:ring-2 aria-pressed:ring-ink"
                style={{ background: PLATE_COLOURS[c].bg, borderColor: `${PLATE_COLOURS[c].fg}66` }}
              />
            ))}
          </div>
        </fieldset>

        {!short && (
          <>
        <label className="flex flex-col gap-1.5">
          <span className="label">A line about you (optional)</span>
          <Input value={bio} onChange={(e) => setBio(e.target.value)} maxLength={160} placeholder="e.g. Slow reader, fast lender. Mostly Nordic noir." />
        </label>

        <fieldset className="flex flex-col gap-2">
          <legend className="label mb-2">Genres you love (up to 5, optional)</legend>
          <div className="flex flex-wrap gap-1.5">
            {genres.map((g) => {
              const on = picked.includes(g.id);
              return (
                <button
                  key={g.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPicked((p) => (on ? p.filter((x) => x !== g.id) : p.length < 5 ? [...p, g.id] : p))}
                  className="rounded-full border border-rule-strong px-3 py-1 text-[13px] text-ink-2 hover:border-ink hover:text-ink aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper"
                >
                  {g.genre}
                </button>
              );
            })}
          </div>
        </fieldset>
          </>
        )}

        <ErrorText>{error}</ErrorText>
        <div className="flex flex-wrap items-center gap-5">
          <Button variant="accent" disabled={pending || !name.trim() || handle.replace(/^@/, "").length < 3 || free === false}>
            {pending ? "Saving…" : submitLabel}
          </Button>
          {short && (
            <Link href={next} className="text-sm text-ink-3 underline-offset-4 hover:text-ink hover:underline">
              Skip for now
            </Link>
          )}
        </div>
      </div>

      <aside className="order-first flex items-center gap-4 lg:order-none lg:flex-col lg:items-start" aria-label="Preview">
        <ReaderPlate plate={plate} size={88} />
        <div className="flex flex-col gap-1 text-sm">
          <span className="font-serif text-lg leading-tight">{name.trim() || "Your name"}</span>
          <span className="text-ink-3">@{handle.replace(/^@/, "").toLowerCase() || "handle"}</span>
          <span className="text-xs text-ink-3">This is how friends will see you.</span>
        </div>
      </aside>
    </form>
  );
}
