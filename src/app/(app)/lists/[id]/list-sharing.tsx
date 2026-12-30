"use client";

import { useEffect, useState } from "react";
import { shareListAction, shareWithFriendAction, shareWithFriendByIdAction, unshareFriendAction, unshareListAction, unshareWithFriendAction } from "@/app/actions/lists";
import { ReaderMoth } from "@/components/reader-moth";
import { Button, ErrorText, Input } from "@/components/ui";
import type { Reader } from "@/domain/friends";
import type { ShareEntry } from "@/domain/list-shares";
import { useAction } from "@/lib/use-action";

/** Who can see the list: a public link, and people inside Readmoth. */
export function ListSharing({ listId, slug, shares, friends }: { listId: string; slug: string | null; shares: ShareEntry[]; friends: Reader[] }) {
  const [email, setEmail] = useState("");
  const { pending, error, go } = useAction();
  const notYet = friends.filter((f) => !shares.some((s) => s.friend?.id === f.id));
  return (
    <div className="drawer grid gap-3 sm:p-5 lg:grid-cols-2">
      <section className="flex min-w-0 flex-col items-start gap-3 bg-paper p-3.5">
        <h2 className="display text-[1.4rem]">With a link</h2>
        <p>Anyone who has the link sees the list&apos;s name, description and books. Your name isn&apos;t on it.</p>
        {slug ? (
          <PublicLink slug={slug} off={() => go(() => unshareListAction(listId))} pending={pending} />
        ) : (
          <Button variant="line" disabled={pending} onClick={() => go(() => shareListAction(listId))}>
            Make a link
          </Button>
        )}
      </section>
      <section className="flex min-w-0 flex-col gap-3 bg-paper p-3.5">
        <h2 className="display text-[1.4rem]">In Readmoth</h2>
        <p>They find it under Lists, with their own reading marked on it, and can copy it. Nothing is emailed.</p>
        {shares.length > 0 && (
          <ul className="flex flex-col gap-1">
            {shares.map((s) => (
              <li key={s.friend?.id ?? s.email} className="flex items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2.5">
                  {s.friend && <ReaderMoth moth={s.friend.moth} size={32} />}
                  <span className="min-w-0 break-words [overflow-wrap:anywhere]">{s.friend ? s.friend.name : s.email}</span>
                </span>
                <Button variant="quiet" disabled={pending} className="shrink-0" onClick={() => go(() => (s.friend ? unshareFriendAction(listId, s.friend.id) : unshareWithFriendAction(listId, s.email!)))}>
                  Stop sharing
                </Button>
              </li>
            ))}
          </ul>
        )}
        {notYet.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {notYet.map((f) => (
              <button key={f.id} type="button" disabled={pending} aria-label={`Share with ${f.name}`} onClick={() => go(() => shareWithFriendByIdAction(listId, f.id))} className="choice max-w-full disabled:opacity-60">
                <ReaderMoth moth={f.moth} size={28} />
                <span className="truncate">{f.name}</span>
              </button>
            ))}
          </div>
        )}
        <form
          className="flex flex-col gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            go(() => shareWithFriendAction(listId, email), () => setEmail(""));
          }}
        >
          <label htmlFor="share-email" className="label">
            {friends.length ? "Someone else's email address" : "Their email address"}
          </label>
          <span className="flex">
            <Input id="share-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} autoComplete="off" className="min-w-0 border-r-0" />
            <Button disabled={pending || !email.trim()} className="shrink-0">
              Share
            </Button>
          </span>
          <span className="text-[15px] text-ink-2">It works for people who join later, too.</span>
        </form>
      </section>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

function PublicLink({ slug, off, pending }: { slug: string; off: () => void; pending: boolean }) {
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const url = `${window.location.origin}/l/${slug}`;
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(null), 2500);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <>
      <Input readOnly value={url} aria-label="Public link" onFocus={(e) => e.currentTarget.select()} />
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        <Button
          variant="line"
          onClick={() =>
            navigator.clipboard.writeText(url).then(
              () => setCopied("yes"),
              () => setCopied("no"),
            )
          }
        >
          <span aria-live="polite">{copied === "yes" ? "Link copied" : copied === "no" ? "Select it above to copy" : "Copy link"}</span>
        </Button>
        <Button variant="quiet" disabled={pending} onClick={off}>
          Turn off the link
        </Button>
      </div>
    </>
  );
}
