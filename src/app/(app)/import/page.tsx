import type { Metadata } from "next";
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
      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-3">
          <ImportForm />
          <section className="drawer flex flex-col gap-3 sm:p-5">
            <h2 className="display text-[1.4rem]">What gets imported</h2>
            <ul className="flex list-disc flex-col gap-1.5 pl-5">
              <li>Books you marked as owned become copies in your library. You choose their shelves afterwards.</li>
              <li>Read, reading, to read, paused and did not finish become the book&apos;s reading status.</li>
              <li>Ratings, dates and reviews come along. Highlights and notes do too, from a Kindle.</li>
              <li>Shelves of your own become lists.</li>
              <li>Whatever you&apos;ve already set in Readmoth stays as it is.</li>
            </ul>
          </section>
        </div>
        <section className="drawer flex flex-col gap-5 sm:p-5">
          <h2 className="display text-[1.4rem]">Where to find the file</h2>
          <div className="flex flex-col gap-1">
            <h3 className="label">Goodreads</h3>
            <p>On the website, open My Books, then Import and export, then Export library. Goodreads emails you when the file is ready.</p>
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="label">The StoryGraph</h3>
            <p>Open Manage account, then Manage your data, then Export StoryGraph library.</p>
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="label">Kindle</h3>
            <p>
              Connect it to a computer by USB, open its <span className="data">documents</span> folder and upload <span className="data">My Clippings.txt</span>. It only holds books you&apos;ve highlighted or
              written notes in. The Kindle phone apps don&apos;t have this file.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
