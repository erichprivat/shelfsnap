"use client";

import { useState } from "react";
import { findAndRequestAction } from "@/app/actions/friends";
import { Button, ErrorText, Input } from "@/components/ui";
import { useAction } from "@/lib/use-action";

/** Ask a reader to be friends by their @handle. `sent` and `friends` are the ids on the page now, so the message goes when a request is cancelled. */
export function FindReader({ sent, friends }: { sent: string[]; friends: string[] }) {
  const [handle, setHandle] = useState("");
  const [asked, setAsked] = useState<{ id: string; handle: string } | null>(null);
  const { pending, error, go } = useAction();
  const message = !asked ? null : friends.includes(asked.id) ? `You and @${asked.handle} are friends.` : sent.includes(asked.id) ? `Request sent to @${asked.handle}.` : null;
  return (
    <form
      className="flex max-w-lg flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const h = handle.replace(/^@/, "");
        setAsked(null);
        go(async () => {
          const res = await findAndRequestAction(h);
          if (res.ok) {
            setAsked({ id: res.data.id, handle: h });
            setHandle("");
          }
          return res;
        });
      }}
    >
      <label htmlFor="friend-handle" className="label">
        Their handle
      </label>
      <div className="flex">
        <span className="relative min-w-0 flex-1">
          <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-2" aria-hidden>
            @
          </span>
          <Input
            id="friend-handle"
            value={handle}
            onChange={(e) => setHandle(e.target.value.replace(/[^A-Za-z0-9_@]/g, ""))}
            maxLength={21}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            className="border-r-0 pl-8"
          />
        </span>
        <Button disabled={pending || handle.replace(/^@/, "").length < 3} className="shrink-0">
          Add friend
        </Button>
      </div>
      <p role="status" className="empty:hidden">
        {message}
      </p>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}
