"use client";

import { useState } from "react";
import { Button } from "@/components/ui";

/** The invite link, with Share on phones and Copy everywhere. */
export function ShareInvite({ url, disabled }: { url: string; disabled: boolean }) {
  const [copied, setCopied] = useState(false);
  const text = "I'm cataloguing my books and reading challenges on Readmoth. Here's an invite:";
  const share = async () => {
    if (navigator.share) {
      await navigator.share({ title: "Readmoth", text, url }).catch(() => {});
      return;
    }
    await copy();
  };
  const copy = async () => {
    await navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };
  return (
    <div className="flex flex-col gap-3">
      <div className={`flex items-center gap-2 rounded-[3px] border border-rule-strong bg-paper-raised px-3 py-2.5 ${disabled ? "opacity-50" : ""}`}>
        <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-ink" aria-label="Your invite link">
          {url}
        </span>
      </div>
      <div className="flex gap-2">
        <Button variant="accent" size="sm" disabled={disabled} onClick={share}>
          Share link
        </Button>
        <Button variant="line" size="sm" disabled={disabled} onClick={copy}>
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}
