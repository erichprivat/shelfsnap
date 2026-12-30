"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { importAction } from "@/app/actions/account";
import { NextStepButton, useGuideOpen } from "@/components/guide-link";
import { Button, ErrorText, LinkButton } from "@/components/ui";
import { plural } from "@/lib/labels";

type Result = NonNullable<Awaited<ReturnType<typeof importAction>>>;
type Report = Extract<Result, { ok: true }>["data"];

const SOURCE_LABEL = { goodreads: "From Goodreads", storygraph: "From The StoryGraph", kindle: "From your Kindle" } as const;

export function ImportForm() {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pending, start] = useTransition();
  if (report) return <Done report={report} />;

  const choose = (f: File | null | undefined) => {
    if (!f) return;
    setFile(f);
    setError(null);
  };
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!file || pending) return;
        const form = new FormData();
        form.set("file", file);
        start(async () => {
          setError(null);
          try {
            const res = await importAction(undefined, form);
            if (res?.ok) setReport(res.data);
            else setError(res?.error ?? "That didn't work. Try again.");
          } catch {
            setError("The file didn't get through. Check your connection and try again.");
          }
        });
      }}
    >
      <label
        className={`flex min-h-56 cursor-pointer flex-col items-center justify-center gap-2 border-3 border-dashed px-6 py-10 text-center focus-within:outline-3 focus-within:outline-pin hover:bg-sunk ${dragging ? "border-pin bg-sunk" : "border-ink-2 bg-lining"}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!pending) choose(e.dataTransfer.files[0]);
        }}
      >
        <span className="display max-w-full text-[1.6rem] break-words">{file?.name ?? "Choose your export file"}</span>
        <span>{!file ? "A .csv from Goodreads or The StoryGraph, or My Clippings.txt" : error ? "Choose another file" : pending ? "Reading your books. A big library takes a minute." : "Ready to import"}</span>
        <input type="file" name="file" accept=".csv,text/csv,.txt,text/plain" disabled={pending} className="sr-only" onChange={(e) => choose(e.target.files?.[0])} />
      </label>
      <ErrorText>{error}</ErrorText>
      <Button size="lg" disabled={pending || !file} className="self-start">
        {pending ? "Importing…" : error ? "Try again" : "Import"}
      </Button>
    </form>
  );
}

function Done({ report }: { report: Report }) {
  const kindle = report.source === "kindle";
  const guided = useGuideOpen();
  const problems = [
    ...report.failed.map((f) => ({ line: f.line, text: `${f.title}: ${f.reason}` })),
    ...report.skipped.map((s) => ({ line: s.line, text: s.reason })),
    ...report.warnings.map((w) => ({ line: w.line, text: `${w.title}: ${w.message}` })),
  ].sort((a, b) => a.line - b.line);
  const left = report.failed.length + report.skipped.length;
  const counts = (
    kindle
      ? [
          ["ebooks added", report.copiesAdded],
          ["highlights and notes", report.notesAdded],
          ["already here", report.alreadyImported],
        ]
      : [
          [report.copiesAdded === 1 ? "copy you own" : "copies you own", report.copiesAdded],
          ["ratings corrected", report.ratingsCorrected],
          ["already here", report.alreadyImported],
          ["kept as you had them", report.statusesKept],
        ]
  ).filter(([, n]) => Number(n) > 0);
  return (
    <section className="drawer flex flex-col gap-5 sm:p-5" role="status">
      <div className="flex flex-col gap-1">
        <p>{SOURCE_LABEL[report.source]}</p>
        <h2 className="display text-[2rem]">{report.imported ? `${plural(report.imported, "book")} imported` : report.ratingsCorrected ? `${plural(report.ratingsCorrected, "rating")} corrected` : "Nothing new to import"}</h2>
      </div>
      {counts.length > 0 && (
        <dl className="flex flex-wrap gap-1">
          {counts.map(([k, v]) => (
            <div key={k} className="flex min-w-32 flex-1 flex-col-reverse justify-end gap-1 bg-paper p-3">
              <dt>{k}</dt>
              <dd className="display num text-[2rem]">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {report.ratingsCorrected > 0 && <p>An earlier import rounded some ratings with decimals wrongly. Those are right now. Ratings you changed yourself were left alone.</p>}
      {report.lists.length > 0 && (
        <p>
          Your own shelves are{" "}
          <Link href="/lists" className="link">
            lists
          </Link>{" "}
          now: {report.lists.map((l) => `${l.name} (${plural(l.books, "book")})`).join(", ")}. The shelves in your home stay as they are.
        </p>
      )}
      {report.listsFull && <p>Some of your shelves didn&apos;t become lists: you have as many lists as fit. Delete a few and import the file again.</p>}
      {!kindle && report.imported > 0 && report.copiesAdded === 0 && <p>None of these are marked as owned, so they&apos;re in your library as books you&apos;ve read or want to read. Nothing was put on your shelves.</p>}
      {problems.length > 0 && (
        <details>
          <summary className="link w-fit cursor-pointer py-1">{left ? `${plural(left, "row")} couldn't be imported` : `${plural(problems.length, "row")} to look at`}</summary>
          <ul className="mt-2 flex max-h-72 flex-col gap-2 overflow-y-auto bg-paper p-3">
            {problems.map((p, i) => (
              <li key={i} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2">
                <span className="data">Line {p.line}</span>
                <span className="break-words">{p.text}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="flex flex-wrap gap-2">
        {guided && <NextStepButton />}
        <LinkButton href="/library" variant={guided ? "line" : "ink"}>
          See your library
        </LinkButton>
        {report.copiesAdded > 0 && !kindle && (
          <LinkButton href="/library/shelve" variant="line">
            Put them on shelves
          </LinkButton>
        )}
      </div>
    </section>
  );
}
