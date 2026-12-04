"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Wordmark } from "./logo";
import { ReaderPlate } from "./reader-plate";
import type { Plate } from "@/lib/plates";

export type Self = { email: string; name: string; handle: string | null; plate: Plate | null };

import { HOME } from "@/lib/next-path";

type NavItem = { href: string; label: string; also?: string[] };

/** One entry per job: start, your library (shelves included), lists, challenges. */
const PRIMARY: NavItem[] = [
  { href: HOME, label: "Home" },
  { href: "/library", label: "Library", also: ["/places", "/book"] },
  { href: "/lists", label: "Lists" },
  { href: "/challenges", label: "Challenges" },
];
const ADD = [
  { href: "/snap", label: "Snap a shelf" },
  { href: "/add", label: "Find a book" },
  { href: "/import", label: "Import" },
];

const under = (path: string, href: string) => path === href || path.startsWith(href + "/");
const isActive = (path: string, l: NavItem) => under(path, l.href) || (l.also ?? []).some((h) => under(path, h));

export function SideNav({ self, signOut }: { self: Self; signOut: () => Promise<void> }) {
  const path = usePathname();
  const item = (l: NavItem) => (
    <Link
      key={l.href}
      href={l.href}
      aria-current={isActive(path, l) ? "page" : undefined}
      className="relative -mx-3 rounded-[3px] px-3 py-1.5 text-[15px] text-ink-2 transition-colors hover:text-ink aria-[current=page]:text-ink aria-[current=page]:before:absolute aria-[current=page]:before:inset-y-1.5 aria-[current=page]:before:-left-0 aria-[current=page]:before:w-[2px] aria-[current=page]:before:bg-accent"
    >
      {l.label}
    </Link>
  );
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-rule px-7 py-8 lg:flex">
      <Link href={HOME} className="mb-12">
        <Wordmark />
      </Link>
      <nav className="flex flex-col gap-0.5">{PRIMARY.map(item)}</nav>
      <span className="label mt-10 mb-2">Add books</span>
      <nav className="flex flex-col gap-0.5">{ADD.map(item)}</nav>
      <div className="mt-auto flex flex-col gap-1 border-t border-rule pt-5 text-[13px]">
        <Link href={self.handle ? `/u/${self.handle}` : "/profile"} className="mb-2 flex items-center gap-2.5 text-ink-2 hover:text-ink" title="Your bookplate">
          {self.plate && <ReaderPlate plate={self.plate} size={28} />}
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="truncate text-[14px] text-ink">{self.handle ? self.name : "Make your bookplate"}</span>
            {self.handle && <span className="truncate text-[12px] text-ink-3">@{self.handle}</span>}
          </span>
        </Link>
        <Link href="/account" className="truncate text-ink-3 hover:text-ink" title={`${self.email} · account settings`}>
          Account
        </Link>
        <Link href="/invite" className="text-ink-2 underline-offset-4 hover:text-ink hover:underline">
          Invite friends
        </Link>
        <Link href={`/feedback?from=${encodeURIComponent(path)}`} className="text-ink-2 underline-offset-4 hover:text-ink hover:underline">
          Send feedback
        </Link>
        <form action={signOut}>
          <button className="text-ink-2 underline-offset-4 hover:text-ink hover:underline">Sign out</button>
        </form>
      </div>
    </aside>
  );
}

export function MobileNav({ self }: { self: Self }) {
  const path = usePathname();
  const tab = (l: NavItem) => (
    <Link
      href={l.href}
      aria-current={isActive(path, l) ? "page" : undefined}
      className="flex flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium tracking-wide text-ink-3 aria-[current=page]:text-ink"
    >
      <span className="h-[2px] w-5 rounded-full bg-transparent [[aria-current=page]>&]:bg-accent" />
      {l.label}
    </Link>
  );
  const [home, library, lists, challenges] = PRIMARY as [NavItem, NavItem, NavItem, NavItem];
  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-rule bg-paper/90 px-4 backdrop-blur lg:hidden">
        <Link href={HOME}>
          <Wordmark />
        </Link>
        <div className="flex items-center gap-4">
          <Link href="/add" className="text-sm text-ink-2">
            Find a book
          </Link>
          <Link href="/account" aria-label="Account" aria-current={under(path, "/account") ? "page" : undefined} className="flex items-center">
            {self.plate ? (
              <ReaderPlate plate={self.plate} size={26} title="Account" />
            ) : (
              <span className="flex h-8 w-8 items-center justify-center rounded-full border border-rule-strong font-serif text-sm text-ink-2 uppercase">{self.email.slice(0, 1)}</span>
            )}
          </Link>
        </div>
      </header>
      <nav className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-stretch border-t border-rule bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {tab(home)}
        {tab(library)}
        <Link
          href="/snap"
          aria-label="Snap a shelf"
          className="mx-2 -mt-5 flex h-14 w-14 shrink-0 items-center justify-center self-start rounded-full bg-accent text-accent-ink shadow-book"
        >
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
            <path d="M4 8h3l1.6-2.2h6.8L17 8h3v11H4z" strokeLinejoin="round" />
            <circle cx="12" cy="13.2" r="3.4" />
          </svg>
        </Link>
        {tab(lists)}
        {tab({ ...challenges, label: "Goals" })}
      </nav>
    </>
  );
}
