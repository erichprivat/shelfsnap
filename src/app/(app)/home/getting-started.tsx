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
  profile: { title: "Add your name", body: "A name and a handle, so friends can recognise and find you." },
  books: { title: "Add your first books", body: "Photograph a shelf, import from Goodreads, StoryGraph or Kindle, or look a book up." },
  shelf: { title: "Name your first shelf", body: "Rooms and shelves tell you where each book is. One is enough to start." },
  reading: { title: "What are you reading now?", body: "Tap the book you're in." },
  goal: { title: "Join a challenge", body: "Finished books count towards it by themselves." },
};

const SHELF_IDEAS = ["Living room", "Bedroom", "Study", "Hallway"];

/** Five small steps for a new account, on Home until they're done or hidden. */
export function GettingStarted({ guide }: { guide: Guide }) {
  const doneCount = guide.steps.filter((s) => s.done).length;
  const current = guide.steps.find((s) => !s.done)?.id ?? null;
  // undefined: follow the next open step. null: the reader closed them all.
  const [open, setOpen] = useState<GuideStepId | null | undefined>(undefined);
  const openStep = guide.steps.find((s) => s.id === open);
  // A step finished out of order hands over to the next one instead of leaving everything closed.
  const shown = open === undefined || openStep?.done ? current : open;
  const { pending, error, go } = useAction();
  const hide = () => go(() => finishGuideAction());

  if (!current) {
    return (
      <section className="drawer flex flex-col items-start gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <h2 className="display text-[1.4rem]">You&apos;re set up</h2>
          <p>Name, books, shelf, reading and challenge: all done.</p>
          <ErrorText>{error}</ErrorText>
        </div>
        <Button variant="line" disabled={pending} onClick={hide}>
          Close the guide
        </Button>
      </section>
    );
  }

  return (
    <section aria-labelledby="guide-title" className="drawer flex flex-col gap-4 p-5 sm:p-7">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="guide-title" className="display text-[1.7rem]">
          Getting started
        </h2>
        <button type="button" className="link py-2 text-[15px]" disabled={pending} onClick={hide}>
          Hide
        </button>
      </div>
      <div>
        <ProgressBar done={doneCount} goal={guide.steps.length} label="Getting started" />
        <p className="data mt-1">
          {doneCount} of {guide.steps.length} done
        </p>
      </div>
      <ol className="flex flex-col gap-1">
        {guide.steps.map((step, i) => {
          const isOpen = shown === step.id && !step.done;
          return (
            <li key={step.id} className={isOpen ? "bg-paper" : ""}>
              {step.done ? (
                <p className="flex min-h-12 items-center gap-3 px-3.5 py-2">
                  <svg viewBox="0 0 24 24" className="size-6 shrink-0" aria-hidden>
                    <circle cx="12" cy="12" r="12" fill="var(--ink)" />
                    <path d="M6.5 12.5l3.7 3.7L17.5 8.5" fill="none" stroke="var(--paper)" strokeWidth="2.6" />
                  </svg>
                  <span>{COPY[step.id].title}</span>
                  <span className="data ml-auto">Done</span>
                </p>
              ) : (
                <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : step.id)} className="flex min-h-12 w-full items-center gap-3 px-3.5 py-2 text-left font-semibold hover:bg-sunk">
                  <span aria-hidden className={`data grid size-6 shrink-0 place-items-center rounded-full ${isOpen ? "bg-pin text-on-pin" : "bg-paper text-ink"}`}>
                    {i + 1}
                  </span>
                  <span className="flex-1">{COPY[step.id].title}</span>
                  <svg viewBox="0 0 10 6" className={`w-3 shrink-0 ${isOpen ? "rotate-180" : ""}`} fill="currentColor" aria-hidden>
                    <path d="M0 0h10L5 6z" />
                  </svg>
                </button>
              )}
              {isOpen && (
                <div className="flex flex-col gap-3 px-3.5 pt-1 pb-4 sm:pl-[3.1rem]">
                  <p>{COPY[step.id].body}</p>
                  <StepAction id={step.id} guide={guide} />
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <ErrorText>{error}</ErrorText>
    </section>
  );
}

function StepAction({ id, guide }: { id: GuideStepId; guide: Guide }) {
  const { pending, error, go } = useAction();
  const [name, setName] = useState("");
  const hasBooks = guide.steps.find((s) => s.id === "books")!.done;

  if (id === "profile") {
    return (
      <LinkButton href="/profile?next=/home" size="sm" className="self-start">
        Add my name
      </LinkButton>
    );
  }

  if (id === "books") {
    return (
      <div className="flex flex-wrap gap-2">
        <LinkButton href="/snap" size="sm">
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
              className="choice disabled:opacity-60"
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
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Or name your own" maxLength={60}  aria-label="Shelf name" />
          <Button size="sm" variant="line" disabled={pending || !name.trim()}>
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
        <div className="flex flex-wrap items-center gap-3 text-[15px] text-ink-2">
          <LinkButton href="/add?for=reading" variant="line" size="sm">
            Find the book
          </LinkButton>
          <span>{hasBooks ? "Look the book up, then choose I'm reading this." : "No books yet? Look up the one you're in and choose I'm reading this."}</span>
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
                <span className="line-clamp-2 text-sm leading-snug text-ink-2 group-hover:text-ink">{b.title}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="text-[15px] text-ink-2">
          Not reading any of these?{" "}
          <Link href="/add?for=reading" className="link">
            Find the book
          </Link>
          .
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
      <Link href="/challenges/new" className="link self-start text-[15px]">
        Or make your own
      </Link>
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

function GoalMark({ goal }: { goal: Guide["goals"][number] }) {
  if (goal.kind === "theme" && goal.theme) return <BadgeArt id={goal.theme} tier={3} size={40} />;
  return (
    <span aria-hidden className="flex size-10 shrink-0 items-center justify-center border-2 border-ink-2 text-ink-2">
      {goal.kind === "bingo" ? (
        <svg viewBox="0 0 12 12" width="16" height="16">
          {[0, 4, 8].flatMap((y) => [0, 4, 8].map((x) => <rect key={`${x}${y}`} x={x} y={y} width="3" height="3" fill="currentColor" />))}
        </svg>
      ) : (
        <span className="num text-sm font-semibold">{goal.target}</span>
      )}
    </span>
  );
}
