"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { checkHandleAction, saveProfileAction } from "@/app/actions/profile";
import { Button, ErrorText, Field, Input, LinkButton } from "@/components/ui";
import { useAction } from "@/lib/use-action";

export type ProfileStart = { name: string; handle: string; bio: string; genres: string[] };

/** Name, handle, a line about you and the genres you love. `short` asks only for what others recognise you by. */
export function ProfileForm({ start, genres, next, submitLabel = "Save", short = false }: { start: ProfileStart; genres: { id: string; genre: string }[]; next: string; submitLabel?: string; short?: boolean }) {
  const router = useRouter();
  const [name, setName] = useState(start.name);
  const [handle, setHandle] = useState(start.handle);
  const [bio, setBio] = useState(start.bio);
  const [picked, setPicked] = useState<string[]>(start.genres);
  const [free, setFree] = useState<boolean | null>(null);
  const { pending, error, go } = useAction();

  // Says whether the handle is free a moment after typing stops.
  useEffect(() => {
    const h = handle.trim().replace(/^@/, "").toLowerCase();
    if (h.length < 3) return;
    let live = true;
    const t = setTimeout(async () => {
      const res = await checkHandleAction(h).catch(() => null);
      // An answer about what was typed before says nothing about what's there now.
      if (live) setFree(res?.ok ? res.data : null);
    }, 400);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [handle]);

  // "@profile" means: go to the profile page under the handle just saved.
  const save = () =>
    go(async () => {
      const res = await saveProfileAction({ name, handle, bio, genres: picked });
      if (res.ok) router.push(next === "@profile" ? `/u/${res.data}` : next);
      return res;
    });

  return (
    <form
      className="flex max-w-2xl flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Your name">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="As friends know you" autoComplete="name" required />
        </Field>
        <Field label="Handle" hint={<span className={free === false ? "font-semibold text-pin-text" : ""}>{free === false ? "Taken, or not allowed. Try another." : free ? "Free. Friends can find you by it." : "3 to 20 letters, numbers or underscores. If you change it later, links to the old one still find you."}</span>}>
          <span className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-2">@</span>
            <Input
              value={handle}
              onChange={(e) => {
                setHandle(e.target.value.replace(/[^A-Za-z0-9_]/g, "").slice(0, 20));
                setFree(null);
              }}
              className="pl-8"
              autoCapitalize="none"
              autoCorrect="off"
              required
            />
          </span>
        </Field>
      </div>

      {!short && (
        <>
          <Field label="A line about you (optional)">
            <Input value={bio} onChange={(e) => setBio(e.target.value)} maxLength={160} placeholder="Slow reader, fast lender" />
          </Field>
          <fieldset>
            <legend className="label mb-2">Genres you love (optional, up to 5)</legend>
            <div className="flex flex-wrap gap-1">
              {genres.map((g) => {
                const on = picked.includes(g.id);
                return (
                  <button key={g.id} type="button" aria-pressed={on} disabled={!on && picked.length >= 5} onClick={() => setPicked((p) => (on ? p.filter((x) => x !== g.id) : [...p, g.id]))} className="choice disabled:opacity-50">
                    {g.genre}
                  </button>
                );
              })}
            </div>
          </fieldset>
        </>
      )}

      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap items-center gap-4">
        <Button disabled={pending || !name.trim() || handle.length < 3 || free === false}>{pending ? "Saving…" : submitLabel}</Button>
        {short && (
          <LinkButton href={next} variant="quiet">
            Skip for now
          </LinkButton>
        )}
      </div>
    </form>
  );
}
