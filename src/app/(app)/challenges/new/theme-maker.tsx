"use client";

import { understandThemeAction } from "@/app/actions/challenges";
import { Button, ErrorText, Field, Input } from "@/components/ui";
import type { Rule } from "@/domain/bingo-categories";
import { MAX_THEME } from "@/domain/challenges-titles";
import { useAction } from "@/lib/use-action";

export type ThemeDraft = {
  text: string;
  target: number;
  /** What Claude made of the text. Null until it's been asked; `rule` null: only the reader can tell. */
  meaning: { rule: Rule | null; text: string | null } | null;
};

const IDEAS = ["Japanese novels", "books about the sea", "debut novels", "books from the 1960s", "short story collections"];

export function ThemeMaker({ draft, onChange }: { draft: ThemeDraft; onChange: (d: ThemeDraft) => void }) {
  const { pending, error, go } = useAction();
  const write = (text: string) => onChange({ ...draft, text, meaning: null });
  const look = () =>
    go(async () => {
      const res = await understandThemeAction(draft.text);
      if (res.ok) onChange({ ...draft, meaning: res.data });
      return res;
    });
  return (
    <section className="flex max-w-2xl flex-col gap-3">
      <h2 className="display text-[1.4rem]">Which books count?</h2>
      <form
        className="flex flex-col items-start gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          look();
        }}
      >
        <div className="w-full">
          <Field label="In your own words" hint="Only this text goes to Claude, to work out which books it means.">
            <Input value={draft.text} disabled={pending} onChange={(e) => write(e.target.value)} maxLength={MAX_THEME} placeholder="Japanese novels" />
          </Field>
        </div>
        {!draft.text && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Ideas">
            {IDEAS.map((i) => (
              <button key={i} type="button" className="choice" onClick={() => write(i)}>
                {i[0]!.toUpperCase() + i.slice(1)}
              </button>
            ))}
          </div>
        )}
        {!draft.meaning && (
          <Button variant="line" disabled={pending || draft.text.trim().length < 3}>
            {pending ? "Working it out…" : "See what counts"}
          </Button>
        )}
      </form>
      <div role="status">
        {draft.meaning && (
          <div className="drawer flex flex-col items-start gap-2 sm:p-5">
            {draft.meaning.text ? (
              <>
                <p>
                  <b className="font-semibold">These count by themselves:</b> {draft.meaning.text[0]!.toLowerCase() + draft.meaning.text.slice(1)}.
                </p>
                <p className="text-[15px] text-ink-2">You can always count a book it misses, or leave one out. Not what you meant? Put it another way above.</p>
                <button type="button" className="link min-h-11 text-[15px]" onClick={() => onChange({ ...draft, meaning: { rule: null, text: null } })}>
                  I&apos;d rather count them myself
                </button>
              </>
            ) : (
              <p>
                <b className="font-semibold">You say which books count.</b> Each time you finish one, Readmoth asks whether it fits.
              </p>
            )}
          </div>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
      {error && !draft.meaning && (
        <button type="button" className="link min-h-11 self-start text-[15px]" onClick={() => onChange({ ...draft, meaning: { rule: null, text: null } })}>
          Go on, and count the books myself
        </button>
      )}
    </section>
  );
}
