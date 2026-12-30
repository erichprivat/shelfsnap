"use client";

import Link from "next/link";
import { returnCopyAction } from "@/app/actions/books";
import { Button, ErrorText, LinkButton } from "@/components/ui";
import type { NeedsYou } from "@/domain/home";
import { useAction } from "@/lib/use-action";

/** One thing waiting for the reader. A loan that's back can be ticked off right here. */
export function NeedRow({ need: n }: { need: NeedsYou }) {
  const { pending, error, go } = useAction();
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 bg-paper p-3.5">
      <span className="mt-1.5 size-3 shrink-0 self-start rounded-full bg-pin" aria-hidden />
      <span className="flex min-w-[12rem] flex-1 flex-col">
        <Link href={n.href} className="leading-snug font-semibold underline-offset-4 hover:underline">
          {n.title}
        </Link>
        <span className="text-[15px] text-ink-2">{n.body}</span>
        <ErrorText>{error}</ErrorText>
      </span>
      {n.returns ? (
        <Button variant="line" size="sm" disabled={pending} onClick={() => go(() => returnCopyAction(n.returns!.workId, n.returns!.copyId))}>
          {pending ? "Saving…" : n.cta}
        </Button>
      ) : (
        <LinkButton href={n.href} variant="line" size="sm">
          {n.cta}
        </LinkButton>
      )}
    </li>
  );
}
