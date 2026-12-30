"use client";

import { setStatusAction } from "@/app/actions/books";
import { showFinishSheet } from "@/components/finish-sheet";
import { Button, ErrorText } from "@/components/ui";
import { useAction } from "@/lib/use-action";

/** Marks the current book read and opens the sheet that asks how it was. */
export function FinishButton({ workId }: { workId: string }) {
  const { pending, error, go } = useAction();
  return (
    <>
      <Button
        disabled={pending}
        onClick={() =>
          go(async () => {
            const res = await setStatusAction(workId, "read");
            if (res.ok) showFinishSheet(res.data);
            return res;
          })
        }
      >
        {pending ? "Saving…" : "I finished it"}
      </Button>
      <ErrorText>{error}</ErrorText>
    </>
  );
}
