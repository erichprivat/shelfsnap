"use client";

import { useState } from "react";
import { Button, ErrorText } from "@/components/ui";

/** The invite link, with Share on phones and Copy everywhere. */
export function ShareInvite({ url, disabled }: { url: string; disabled: boolean }) {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const text = "I keep my books on Readmoth. Here's an invite if you'd like to join:";
  const share = async () => {
    if (navigator.share) {
      await navigator.share({ title: "Readmoth", text, url }).catch(() => {});
      return;
    }
    await copy();
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setFailed(true);
    }
  };
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <p aria-label="Your invite link" className={`data bg-paper px-3 py-3 break-all select-all ${disabled ? "text-ink-2 line-through" : ""}`}>
        {url}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={disabled} onClick={share}>
          Share link
        </Button>
        <Button variant="line" disabled={disabled} onClick={copy}>
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <ErrorText>{failed && "Your browser didn't let us copy it. Select the link above instead."}</ErrorText>
    </div>
  );
}
