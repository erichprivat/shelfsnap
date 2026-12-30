"use client";

import { joinFeaturedAction } from "@/app/actions/challenges";
import { Button, ErrorText } from "@/components/ui";
import { useAction } from "@/lib/use-action";

export function JoinFeatured({ id, title }: { id: string; title: string }) {
  const { pending, error, go } = useAction();
  return (
    <div className="flex flex-col items-start gap-2">
      <Button variant="line" disabled={pending} onClick={() => go(() => joinFeaturedAction(id))} aria-label={`Join ${title}`}>
        {pending ? "Joining…" : "Join"}
      </Button>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
