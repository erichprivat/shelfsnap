"use client";

import Link from "next/link";
import { useState } from "react";
import { finishGuideAction } from "@/app/actions/account";
import { setStatusAction } from "@/app/actions/books";
import { joinFeaturedAction } from "@/app/actions/challenges";
import { createPlaceAction } from "@/app/actions/places";
import { BadgeArt } from "@/components/badge-art";
import { Cover } from "@/components/cover";
import { Button, ErrorText, Input, LinkButton, ProgressBar } from "@/components/ui";
import type { Guide, GuideStepId } from "@/domain/onboarding";
import { useAction } from "@/lib/use-action";

const COPY: Record<GuideStepId, { title: string; body: string }> = {
  plate: { title: "Make your bookplate", body: "A name, a handle and an ex-libris stamp of your own, so friends recognise you." },
  books: { title: "Bring in your first books", body: "Snap a shelf, import from Goodreads, StoryGraph or your Kindle, or look a book up." },
  shelf: { title: "Name your first shelf", body: "Rooms and shelves are how you'll find any copy later. One is enough to start." },
  reading: { title: "What are you reading now?", body: "Tap the book. Readmoth keeps track of when you started." },
  goal: { title: "Pick something to aim for", body: "A goal makes every finished book count for something." },
};

const SHELF_IDEAS = ["Living room", "Bedroom", "Study", "Hallway"];

/** Five small steps for a new account, on Home until they're done or hidden. */
export function GettingStarted({ guide }: { guide: Guide }) {
  const doneCount = guide.steps.filter((s) => s.done).length;
  const current = guide.steps.find((s) => !s.done)?.id ?? null;
  const [open, setOpen] = useState<GuideStepId | null>(null);
  const shown = open ?? current;
  const { pending, go } = useAction();
  const hide = () => go(() => finishGuideAction());

  if (!current) {
    return (
      <section className="flex flex-col gap-3 rounded-[4px] border border-moss/40 bg-moss/[0.06] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <span className="label text-moss">Getting started · done</span>
          <p className="font-serif text-xl">You&apos;re all set. Your library is up and running.</p>
        </div>
        <Button size="sm" variant="line" disabled={pending} onClick={hide}>
          Close the guide
        </Button>
      </section>
    );
  }

  return (
    <section aria-labelledby="guide-title" className="flex flex-col gap-4 rounded-[4px] border border-rule-strong bg-paper-raised p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="guide-title" className="font-serif text-2xl">
          Getting started
        </h2>
        <button className="text-[13px] text-ink-3 hover:text-ink" disabled={pending} onClick={hide}>
          Hide
        </button>
      </div>
      <div className="flex items-center gap-3">
        <ProgressBar done={doneCount} goal={guide.steps.length} label="Getting started" className="max-w-xs" />
        <span className="num shrink-0 text-sm text-ink-2">
          {doneCount} of {guide.steps.length}
        </span>
      </div>
      <ol className="flex flex-col">
        {guide.steps.map((step, i) => {
          const isOpen = shown === step.id && !step.done;
          return (
            <li key={step.id} className="border-t border-rule">
              <button
                type="button"
                aria-expanded={isOpen}
                disabled={step.done}
                onClick={() => setOpen(isOpen ? null : step.id)}
                className="flex w-full items-center gap-3 py-3 text-left disabled:cursor-default"
              >
                <span
                  aria-hidden
                  className={`flex size-6 shrink-0 items-center justify-center rounded-full border text-[12px] ${
                    step.done ? "border-moss bg-moss text-paper" : isOpen ? "border-ink text-ink" : "border-rule-strong text-ink-3"
                  }`}
                >
                  {step.done ? "✓" : i + 1}
                </span>
                <span className={`flex-1 text-[15px] ${step.done ? "text-ink-3 line-through decoration-rule-strong" : isOpen ? "font-medium" : "text-ink-2"}`}>
                  {COPY[step.id].title}
                </span>
                {step.done && <span className="sr-only">Done</span>}
              </button>
              {isOpen && (
                <div className="flex flex-col gap-3 pb-4 pl-9">
                  <p className="text-sm text-ink-2">{COPY[step.id].body}</p>
                  <StepAction id={step.id} guide={guide} />
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function StepAction({ id, guide }: { id: GuideStepId; guide: Guide }) {
  const { pending, error, go } = useAction();
  const [name, setName] = useState("");
  const hasBooks = guide.steps.find((s) => s.id === "books")!.done;

  if (id === "plate") {
    return (
      <LinkButton href="/profile?next=/home" variant="accent" size="sm" className="self-start">
        Make my bookplate
      </LinkButton>
    );
  }

  if (id === "books") {
    return (
      <div className="flex flex-wrap gap-2">
        <LinkButton href="/snap" variant="accent" size="sm">
          Snap a shelf
        </LinkButton>
        <LinkButton href="/import" variant="line" size="sm">
          Import
        </LinkButton>
        <LinkButton href="/add" variant="line" size="sm">
          Find a book
        </LinkButton>
      </div>
    );
  }

  if (id === "shelf") {
    const add = (n: string) => go(() => createPlaceAction(n, null));
    return (
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-1.5">
          {SHELF_IDEAS.map((idea) => (
            <button
              key={idea}
              type="button"
              disabled={pending}
              onClick={() => add(idea)}
              className="rounded-full border border-rule-strong px-3 py-1 text-[13px] text-ink-2 hover:border-ink hover:text-ink disabled:opacity-60"
            >
              {idea}
            </button>
          ))}
        </div>
        <form
          className="flex max-w-sm gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) add(name);
          }}
        >
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Or name your own" maxLength={60} className="h-9 text-sm" aria-label="Shelf name" />
          <Button size="sm" variant="line" disabled={pending || !name.trim()} className="h-9">
            Add
          </Button>
        </form>
        <ErrorText>{error}</ErrorText>
      </div>
    );
  }

  if (id === "reading") {
    if (guide.toStart.length === 0) {
      return (
        <div className="flex flex-wrap items-center gap-3 text-sm text-ink-2">
          <LinkButton href="/add" variant="line" size="sm">
            Find the book
          </LinkButton>
          <span>{hasBooks ? "Not one of your books yet? Look it up." : "Add a book first, then mark it here."}</span>
        </div>
      );
    }
    return (
      <div className="flex flex-col gap-2">
        <ul className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none]">
          {guide.toStart.map((b) => (
            <li key={b.workId} className="w-20 shrink-0">
              <button
                type="button"
                disabled={pending}
                onClick={() => go(() => setStatusAction(b.workId, "reading"))}
                aria-label={`I'm reading ${b.title}`}
                className="group flex w-full flex-col gap-1.5 text-left disabled:opacity-60"
              >
                <span className="block transition-transform group-hover:-translate-y-0.5">
                  <Cover seed={b.workId} title={b.title} authors={b.author ? [b.author] : []} url={b.coverUrl} size="sm" />
                </span>
                <span className="line-clamp-2 text-[12px] leading-snug text-ink-2 group-hover:text-ink">{b.title}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="text-xs text-ink-3">
          Not reading any of these?{" "}
          <Link href="/add" className="underline underline-offset-2 hover:text-ink">
            Find the book
          </Link>
          . Finished one recently? Mark it read from its page.
        </p>
        <ErrorText>{error}</ErrorText>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-2">
        {guide.goals.map((g) => (
          <li key={g.id} className="flex items-center gap-3">
            <GoalMark goal={g} />
            <span className="flex-1 text-[15px]">{g.title}</span>
            <Button size="sm" variant="line" disabled={pending} onClick={() => go(() => joinFeaturedAction(g.id))}>
              Join
            </Button>
          </li>
        ))}
      </ul>
      <Link href="/challenges/new" className="text-sm text-ink-2 underline-offset-4 hover:text-ink hover:underline">
        Or make your own: a yearly goal, read-your-shelf, or bingo with friends →
      </Link>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

function GoalMark({ goal }: { goal: Guide["goals"][number] }) {
  if (goal.theme) return <BadgeArt id={goal.theme} size={40} />;
  return (
    <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full border-2 border-rule-strong text-ink-2">
      {goal.kind === "bingo" ? (
        <svg viewBox="0 0 12 12" width="16" height="16">
          {[0, 4, 8].flatMap((y) => [0, 4, 8].map((x) => <rect key={`${x}${y}`} x={x} y={y} width="3" height="3" fill="currentColor" />))}
        </svg>
      ) : (
        <span className="num text-[13px] font-semibold">{goal.target}</span>
      )}
    </span>
  );
}
