import type { ReactNode } from "react";
import { BLANK_MOTH } from "@/lib/moth";
import { ReaderMoth } from "./reader-moth";
import { Button } from "./ui";

/** A page that has only one thing to say: not found, or something broke. */
export function Notice({ title, children, actions }: { title: string; children: ReactNode; actions: ReactNode }) {
  return (
    <section className="drawer mx-auto grid w-full max-w-4xl items-center gap-6 p-6 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:gap-10 sm:p-10">
      <ReaderMoth moth={BLANK_MOTH} className="mx-auto max-w-52 sm:max-w-none" />
      <div className="flex flex-col items-start gap-4">
        <h1 className="display text-[2rem] sm:text-[2.6rem]">{title}</h1>
        <div className="flex flex-col gap-2 text-[17px]">{children}</div>
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      </div>
    </section>
  );
}

/** When a page fails to load. `retry` asks the server again. */
export function Broken({ retry, home }: { retry: () => void; home: ReactNode }) {
  return (
    <Notice
      title="This page didn't load"
      actions={
        <>
          <Button onClick={retry}>Try again</Button>
          {home}
        </>
      }
    >
      <p>Something went wrong on our side. Your books are safe. Try again in a moment.</p>
    </Notice>
  );
}
