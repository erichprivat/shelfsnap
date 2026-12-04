"use client";

import { useState } from "react";
import { findAndRequestAction } from "@/app/actions/friends";
import { Button, ErrorText, Input } from "@/components/ui";
import { useAction } from "@/lib/use-action";

/** Ask a reader to be friends by their @handle. */
export function FindReader() {
  const [handle, setHandle] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const { pending, error, go } = useAction();
  return (
    <form
      className="flex max-w-md flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const h = handle.replace(/^@/, "");
        go(async () => {
          const res = await findAndRequestAction(h);
          if (res.ok) {
            setDone(res.data === "friends" ? `You and @${h} are friends now.` : `Request sent to @${h}.`);
            setHandle("");
          } else setDone(null);
          return res;
        });
      }}
    >
      <div className="flex gap-2">
        <div className="relative flex-1">
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3">@</span>
          <Input value={handle} onChange={(e) => setHandle(e.target.value.replace(/[^A-Za-z0-9_@]/g, ""))} placeholder="their_handle" aria-label="Their handle" className="h-10 pl-7" />
        </div>
        <Button variant="line" disabled={pending || handle.replace(/^@/, "").length < 3} className="h-10">
          Add friend
        </Button>
      </div>
      {done && <p className="text-sm text-moss">{done}</p>}
      <ErrorText>{error}</ErrorText>
    </form>
  );
}
