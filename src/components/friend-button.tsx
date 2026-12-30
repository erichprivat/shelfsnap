"use client";

import { useState } from "react";
import { blockReaderAction, removeFriendshipAction, respondToRequestAction, sendFriendRequestAction, unblockReaderAction } from "@/app/actions/friends";
import { Button, ErrorText } from "@/components/ui";
import type { Relation } from "@/domain/friends";
import { useAction } from "@/lib/use-action";

/** Everything one reader can do about another: ask, answer, unfriend, block. `block` off leaves that last one out. */
export function FriendButton({ otherId, relation, name, block = true }: { otherId: string; relation: Relation; name: string; block?: boolean }) {
  const [asking, setAsking] = useState<"unfriend" | "block" | null>(null);
  const { pending, error, go } = useAction();
  if (relation === "self") return null;
  const done = () => setAsking(null);

  if (asking) {
    const blocking = asking === "block";
    return (
      <div className="flex max-w-md min-w-0 flex-col gap-3 bg-paper p-3.5" role="group" aria-label={blocking ? "Block" : "Unfriend"}>
        <p className="break-words">
          {blocking
            ? `Block ${name}? You won't be friends, neither of you sees the other's profile, and lists you share stop. They aren't told.`
            : `Stop being friends with ${name}? Lists you share with each other stop too. They aren't told.`}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button disabled={pending} onClick={() => go(() => (blocking ? blockReaderAction(otherId) : removeFriendshipAction(otherId)), done)}>
            {blocking ? "Block" : "Unfriend"}
          </Button>
          <Button variant="quiet" disabled={pending} onClick={done}>
            {blocking ? "Don't block" : "Stay friends"}
          </Button>
        </div>
        <ErrorText>{error}</ErrorText>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {relation === "none" && (
          <Button disabled={pending} onClick={() => go(() => sendFriendRequestAction(otherId))}>
            Add friend
          </Button>
        )}
        {relation === "sent" && (
          <>
            <span>Request sent</span>
            <Button variant="line" disabled={pending} onClick={() => go(() => removeFriendshipAction(otherId))}>
              Cancel request
            </Button>
          </>
        )}
        {relation === "received" && (
          <span className="flex flex-wrap gap-2">
            <Button disabled={pending} onClick={() => go(() => respondToRequestAction(otherId, true))}>
              Accept
            </Button>
            <Button variant="line" disabled={pending} onClick={() => go(() => respondToRequestAction(otherId, false))}>
              Decline
            </Button>
          </span>
        )}
        {relation === "friends" && (
          <>
            <span className="font-semibold">You&apos;re friends</span>
            <Button variant="quiet" onClick={() => setAsking("unfriend")}>
              Unfriend…
            </Button>
          </>
        )}
        {relation === "blocked" ? (
          <Button variant="line" disabled={pending} onClick={() => go(() => unblockReaderAction(otherId))}>
            Unblock
          </Button>
        ) : (
          block && (
            <Button variant="quiet" onClick={() => setAsking("block")}>
              Block…
            </Button>
          )
        )}
      </div>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
