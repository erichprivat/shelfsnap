"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, type ReactNode } from "react";
import { LinkButton } from "./ui";

const GuideOpen = createContext(false);

/** While the getting-started guide is on Home, every other page has a way back to it. */
export function GuideFrame({ open, children }: { open: boolean; children: ReactNode }) {
  const away = usePathname() !== "/home";
  return (
    <GuideOpen value={open}>
      {open && away && (
        <Link href="/home" className="link mb-3 inline-flex min-h-11 items-center gap-2 text-[15px]">
          <svg viewBox="0 0 6 10" className="h-2.5 shrink-0" fill="currentColor" aria-hidden>
            <path d="M6 0v10L0 5z" />
          </svg>
          Back to getting started
        </Link>
      )}
      {children}
    </GuideOpen>
  );
}

/** A page's own way back. The guide's link takes its place while that shows, so there's never one above the other. */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  if (useContext(GuideOpen)) return null;
  return (
    <Link href={href} className="link flex min-h-11 items-center self-start text-[15px]">
      {children}
    </Link>
  );
}

/** Whether to lead on to the guide's next step once something is finished. */
export const useGuideOpen = () => useContext(GuideOpen);

export const NextStepButton = () => <LinkButton href="/home">Next step</LinkButton>;
