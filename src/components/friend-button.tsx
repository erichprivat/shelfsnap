"use client";

import { useState } from "react";
import { removeFriendshipAction, respondToRequestAction, sendFriendRequestAction } from "@/app/actions/friends";
import { Button, ErrorText } from "@/components/ui";
import type { Relation } from "@/domain/friends";
import { useAction } from "@/lib/use-action";

/** Add friend · Requested · Accept / Decline · Friends, for one other reader. */
export function FriendButton({ otherId, relation, name }: { otherId: string; relation: Relation; name: string }) {
  const [confirm, setConfirm] = useState(false);
  const { pending, error, go } = useAction();
  if (relation === "self") return null;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        {relation === "none" && (
          <Button size="sm" variant="accent" disabled={pending} onClick={() => go(() => sendFriendRequestAction(otherId))}>
            Add friend
          </Button>
        )}
        {relation === "sent" && (
          <>
            <span className="text-sm text-ink-2">Friend request sent</span>
            <button className="text-[13px] text-ink-3 hover:text-ink" disabled={pending} onClick={() => go(() => removeFriendshipAction(otherId))}>
              Cancel
            </button>
          </>
        )}
        {relation === "received" && (
          <>
            <span className="text-sm text-ink-2">{name} wants to be friends</span>
            <Button size="sm" variant="accent" disabled={pending} onClick={() => go(() => respondToRequestAction(otherId, true))}>
              Accept
            </Button>
            <Button size="sm" variant="quiet" disabled={pending} onClick={() => go(() => respondToRequestAction(otherId, false))}>
              Decline
            </Button>
          </>
        )}
        {relation === "friends" &&
          (confirm ? (
            <>
              <span className="text-sm text-ink-2">Stop being friends? {name} isn&apos;t told.</span>
              <button className="text-[13px] font-medium text-accent" disabled={pending} onClick={() => go(() => removeFriendshipAction(otherId))}>
                Unfriend
              </button>
              <button className="text-[13px] text-ink-3" onClick={() => setConfirm(false)}>
                Keep
              </button>
            </>
          ) : (
            <>
              <span className="rounded-full border border-moss/60 px-3 py-1 text-[13px] text-moss">✓ Friends</span>
              <button className="text-[13px] text-ink-3 hover:text-ink" onClick={() => setConfirm(true)}>
                Unfriend…
              </button>
            </>
          ))}
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
