"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { HOME } from "@/lib/next-path";
import type { MothSpec } from "@/lib/moth";
import { Wordmark } from "./logo";
import { ReaderMoth } from "./reader-moth";
import { LinkButton } from "./ui";

export type Self = { moth: MothSpec };

type NavItem = { href: string; label: string; also?: string[]; icon: ReactNode };

/** The same places on every screen. Adding books is a button on a wide screen and the middle tab on a phone. */
const MAIN: NavItem[] = [
  { href: HOME, label: "Home", icon: <path d="M4 11L12 4L20 11V20H4Z" /> },
  { href: "/library", label: "Library", also: ["/places", "/book", "/lists"], icon: <path d="M4 4H8V20H4ZM10 4H14V20H10ZM16 5L20 4L21 20H17Z" /> },
  {
    href: "/challenges",
    label: "Challenges",
    also: ["/badges"],
    icon: <path fillRule="evenodd" d="M4 4H11V11H4ZM13 13H20V20H13ZM13 4H20V11H13ZM15 6V9H18V6ZM4 13H11V20H4ZM6 15V18H9V15Z" />,
  },
  { href: "/friends", label: "Friends", also: ["/u", "/invite"], icon: <path d="M8 4a3.5 3.5 0 1 1 0 7a3.5 3.5 0 0 1 0-7ZM2 20V13H14V20ZM17 6a3 3 0 1 1 0 6a3 3 0 0 1 0-6ZM16 20V14H22V20Z" /> },
];
const ADD: NavItem = {
  href: "/snap",
  label: "Add",
  also: ["/add", "/import"],
  icon: <path fillRule="evenodd" d="M3 7H8L10 4H14L16 7H21V20H3ZM12 9a4 4 0 1 0 .01 0Z" />,
};

const under = (path: string, href: string) => path === href || path.startsWith(href + "/");
const isActive = (path: string, l: NavItem) => under(path, l.href) || (l.also ?? []).some((h) => under(path, h));

export function TopNav({ self }: { self: Self }) {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-30 bg-paper">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-2 sm:px-6 lg:py-3">
        <Link href={HOME} aria-label="Readmoth, home" className="flex min-h-11 items-center">
          <Wordmark className="text-[1.3rem] lg:text-[1.55rem]" />
        </Link>
        <nav aria-label="Main" className="mr-auto ml-5 hidden gap-6 lg:flex">
          {MAIN.map((l) => (
            <Link key={l.href} href={l.href} aria-current={isActive(path, l) ? "page" : undefined} className="border-b-4 border-transparent px-0.5 py-2 font-[550] hover:border-sunk aria-[current=page]:border-pin">
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <span className="hidden lg:block">
            <LinkButton href={ADD.href} size="sm">
              Add books
            </LinkButton>
          </span>
          <Link href="/account" aria-label="You: profile, badges and settings" aria-current={under(path, "/account") ? "page" : undefined} className="grid size-11 place-items-center bg-lining hover:bg-sunk aria-[current=page]:shadow-[inset_0_-4px_0_var(--pin)]">
            <ReaderMoth moth={self.moth} size={38} />
          </Link>
        </div>
      </div>
    </header>
  );
}

export function TabBar() {
  const path = usePathname();
  const [home, library, challenges, friends] = MAIN as [NavItem, NavItem, NavItem, NavItem];
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 bg-paper pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_0_var(--lining)] lg:hidden">
      {[home, library, ADD, challenges, friends].map((l) => (
        <Link
          key={l.href}
          href={l.href}
          aria-current={isActive(path, l) ? "page" : undefined}
          className={`grid min-h-14 justify-items-center gap-0.5 pt-2.5 pb-2 text-[12.5px] font-[550] tracking-[-0.01em] aria-[current=page]:shadow-[inset_0_4px_0_var(--pin)] ${l === ADD ? "bg-ink text-paper" : "hover:bg-lining"}`}
        >
          <svg viewBox="0 0 24 24" className="size-6" fill="currentColor" aria-hidden>
            {l.icon}
          </svg>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
