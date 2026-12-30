"use client";

import Link from "next/link";
import { useState } from "react";
import { listForChallengeAction } from "@/app/actions/challenges";
import { Cover } from "@/components/cover";
import { ErrorText, Field, Select } from "@/components/ui";
import { plural } from "@/lib/labels";
import { useAction } from "@/lib/use-action";
import { NumberField } from "../number-field";
import { draftOf, type ListChoice, type ListDraft } from "./list-draft";

export function ListMaker({ lists, draft, onChange }: { lists: ListChoice[]; draft: ListDraft; onChange: (d: ListDraft) => void }) {
  const { pending, error, go } = useAction();
  const [choosing, setChoosing] = useState("");
  const picked = new Set(draft.picked);
  const pick = (ids: string[]) => onChange({ ...draft, picked: ids, any: draft.any === null ? null : Math.max(1, Math.min(draft.any, ids.length)) });
  const read = draft.books.filter((b) => b.read).length;

  const choose = (id: string) => {
    setChoosing(id);
    if (!id) return;
    go(async () => {
      const res = await listForChallengeAction(id);
      if (res.ok) onChange(draftOf({ list: id }, res.data.name, res.data.books));
      return res;
    });
  };

  if (lists.length === 0 && !draft.source)
    return (
      <section className="drawer flex max-w-2xl flex-col items-start gap-3 sm:p-5">
        <h2 className="display text-[1.4rem]">Make a list first</h2>
        <p>You don&apos;t have a list with books on it yet. Put the books on one, then come back here or press “Make it a challenge” on the list.</p>
        <Link href="/lists" className="link flex min-h-11 items-center">
          Go to your lists
        </Link>
      </section>
    );

  return (
    <>
      <section className="flex max-w-2xl flex-col gap-3">
        <h2 className="display text-[1.4rem]">The list</h2>
        {draft.source?.challenge ? (
          <p className="text-[17px]">The books from {draft.name}.</p>
        ) : (
          <Field label="Which list?">
            <Select value={pending ? choosing : (draft.source?.list ?? "")} disabled={pending} onChange={(e) => choose(e.target.value)}>
              <option value="" disabled>
                Pick a list
              </option>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({plural(l.count, "book")}
                  {l.from ? `, from ${l.from}` : ""})
                </option>
              ))}
            </Select>
          </Field>
        )}
        <ErrorText>{error}</ErrorText>
      </section>

      {draft.source && (
        <>
          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="display text-[1.4rem]">The books</h2>
              <span className="text-[15px]" role="status">
                {draft.picked.length} of {draft.books.length} picked
              </span>
            </div>
            <p className="max-w-xl text-[15px] text-ink-2">
              Only books finished during the challenge count.
              {read > 0 && " Ones you've read before are left out, but you can add them to read again."} The books are fixed once it starts, also if the list changes.
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className="choice" onClick={() => pick(draft.books.map((b) => b.workId))}>
                Pick all
              </button>
              {read > 0 && read < draft.books.length && (
                <button type="button" className="choice" onClick={() => pick(draft.books.filter((b) => !b.read).map((b) => b.workId))}>
                  Only ones I haven&apos;t read
                </button>
              )}
              <button type="button" className="choice" onClick={() => pick([])}>
                Pick none
              </button>
            </div>
            <ul className="grid max-h-[34rem] gap-1.5 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
              {draft.books.map((b) => (
                <li key={b.workId} className="min-w-0">
                  <label className="flex min-h-full cursor-pointer items-center gap-3 bg-lining p-2.5 hover:bg-sunk has-focus-visible:outline-3 has-focus-visible:outline-ink">
                    <input
                      type="checkbox"
                      checked={picked.has(b.workId)}
                      onChange={(e) => pick(draft.books.filter((x) => (x.workId === b.workId ? e.target.checked : picked.has(x.workId))).map((x) => x.workId))}
                      className="size-5 shrink-0 accent-ink"
                    />
                    <Cover seed={b.workId} title={b.title} authors={b.author ? [b.author] : []} url={b.coverUrl} size="sm" genre={b.genre} fill={b.read ? "full" : "blank"} className="w-9 shrink-0" />
                    <span className="flex min-w-0 flex-col">
                      <span className="line-clamp-2 leading-tight font-semibold">{b.title}</span>
                      <span className="truncate text-[15px] text-ink-2">
                        {b.author}
                        {b.read && (b.author ? ", read" : "Read")}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
          <section className="flex flex-col gap-3">
            <h2 className="display text-[1.4rem]">How many</h2>
            <div className="flex flex-wrap items-center gap-1.5">
              <div role="group" aria-label="How many of the books" className="flex gap-1.5">
                <button type="button" className="choice" aria-pressed={draft.any === null} onClick={() => onChange({ ...draft, any: null })}>
                  All of them
                </button>
                <button type="button" className="choice" aria-pressed={draft.any !== null} onClick={() => onChange({ ...draft, any: draft.any ?? Math.max(1, Math.ceil(draft.picked.length / 2)) })}>
                  Some of them
                </button>
              </div>
              {draft.any !== null && <NumberField value={draft.any} max={Math.max(1, draft.picked.length)} onChange={(n) => onChange({ ...draft, any: n })} />}
            </div>
          </section>
        </>
      )}
    </>
  );
}
