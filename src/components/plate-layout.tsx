import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "./logo";

/** A quiet page around one card: sign-in, invitations. */
export function PlateLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto w-full max-w-7xl px-4 py-4 sm:px-6">
        <Link href="/" aria-label="Readmoth, home" className="inline-flex min-h-11 items-center">
          <Wordmark />
        </Link>
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pt-4 pb-12 sm:items-center sm:pt-0">{children}</main>
      <footer className="mx-auto w-full max-w-7xl px-4 pb-6 text-[15px] sm:px-6">
        <Link href="/privacy" className="link">
          What Readmoth stores about you
        </Link>
      </footer>
    </div>
  );
}
