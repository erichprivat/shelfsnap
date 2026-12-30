import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AddTabs } from "@/components/section-tabs";
import { PageHead } from "@/components/ui";
import { requireUser } from "@/server/auth";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Import" };

export default async function ImportPage() {
  await requireUser();
  return (
    <div className="flex flex-col gap-8">
      <AddTabs current="/import" />
      <PageHead title="Bring your reading history">
        Upload your export from Goodreads or The StoryGraph, or the clippings file from your Kindle. You can import the same file again later: only what&apos;s new is added.
      </PageHead>
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
        <div className="min-w-0">
          <ImportForm />
        </div>
        <section className="drawer flex min-w-0 flex-col gap-6 sm:p-5 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <h2 className="display text-[1.4rem]">How to get your file</h2>
          <Steps title="Goodreads" note="The Goodreads app can't export, so use the website. On a phone, ask your browser for the desktop site." href="https://www.goodreads.com/review/import" link="Open the Goodreads export page">
            <li>Sign in and open My Books.</li>
            <li>Under Tools at the side, choose Import and export.</li>
            <li>Press Export Library and wait. A big library takes a few minutes.</li>
            <li>A link to your export appears on that page. Click it to download the file, then choose it here.</li>
          </Steps>
          <Steps title="The StoryGraph" href="https://app.thestorygraph.com/user-export" link="Open the StoryGraph export page">
            <li>Sign in and open the export page, which is part of your account settings.</li>
            <li>Ask for an export of your library.</li>
            <li>Download the file when it&apos;s ready, then choose it here. You may get the link by email.</li>
          </Steps>
          <Steps title="Kindle" note="It only holds books you've highlighted or written notes in. The Kindle phone apps don't have this file.">
            <li>Connect your Kindle to a computer by USB.</li>
            <li>
              Open its <span className="data">documents</span> folder.
            </li>
            <li>
              Choose <span className="data">My Clippings.txt</span> here.
            </li>
          </Steps>
        </section>
        <section className="drawer flex min-w-0 flex-col gap-3 sm:p-5 lg:col-start-1">
          <h2 className="display text-[1.4rem]">What gets imported</h2>
          <ul className="flex list-disc flex-col gap-1.5 pl-5">
            <li>Read, reading, to read, paused and did not finish become the book&apos;s reading status.</li>
            <li>Ratings, dates and reviews come along. Highlights and notes do too, from a Kindle.</li>
            <li>Shelves you made on Goodreads become lists, kept apart from your own lists.</li>
            <li>The shelves in your home don&apos;t change. Only books you marked as owned become copies, and those wait without a shelf until you place them.</li>
            <li>Whatever you&apos;ve already set in Readmoth stays as it is.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}

function Steps({ title, note, href, link, children }: { title: string; note?: string; href?: string; link?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="label">{title}</h3>
      <ol className="flex list-decimal flex-col gap-1 pl-5">{children}</ol>
      {note && <p className="text-[15px] text-ink-2">{note}</p>}
      {href && (
        <a href={href} target="_blank" rel="noreferrer" className="link self-start py-1">
          {link}
        </a>
      )}
    </div>
  );
}
