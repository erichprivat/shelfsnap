import type { ReactNode } from "react";

/** The single drawer in the middle of a sign-in or invitation page. */
export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`w-full max-w-[28rem] bg-lining p-6 sm:p-9 ${className}`}>{children}</div>;
}
