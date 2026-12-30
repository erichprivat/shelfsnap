"use client";

import { useState } from "react";
import { sendFeedbackAction } from "@/app/actions/account";
import { Button, ErrorText, Field, LinkButton, Textarea } from "@/components/ui";
import { MAX_FEEDBACK_LENGTH } from "@/lib/feedback";
import { useAction } from "@/lib/use-action";

export function FeedbackForm({ page }: { page: string | null }) {
  const { pending, error, go } = useAction();
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <div role="status" className="drawer flex flex-col items-start gap-3 sm:p-5">
        <h2 className="display text-[1.4rem]">Thank you, it&apos;s sent</h2>
        <p>If it needs an answer, you&apos;ll get one by email.</p>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          <LinkButton href={page ?? "/home"}>{page ? "Back to where you were" : "Back to Home"}</LinkButton>
          <Button variant="quiet" onClick={() => (setMessage(""), setSent(false))}>
            Send another
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        go(() => sendFeedbackAction(message, page), () => setSent(true));
      }}
    >
      <Field label="Your message" hint={message.length > MAX_FEEDBACK_LENGTH - 500 ? `${(MAX_FEEDBACK_LENGTH - message.length).toLocaleString("en")} characters left` : undefined}>
        <Textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={MAX_FEEDBACK_LENGTH} rows={8} autoFocus placeholder="The snap of my hallway shelf missed the three Penguin classics on the left" />
      </Field>
      {page && <p className="text-[15px] break-all text-ink-2">Sent along: the page you came from, {page}</p>}
      <ErrorText>{error}</ErrorText>
      <Button className="self-start" disabled={pending || message.trim().length < 2}>
        {pending ? "Sending…" : "Send feedback"}
      </Button>
    </form>
  );
}
