import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { snapSessions } from "@/db/schema";
import { shelvesFor } from "@/domain/library";
import { AddTabs } from "@/components/section-tabs";
import { LinkButton, PageHead, Section } from "@/components/ui";
import { formatDate, plural } from "@/lib/labels";
import { placeOrder, placePaths } from "@/lib/places";
import { dailyBudgetFromEnv, snapAllowance, snapLimitFromEnv, spentToday } from "@/domain/usage";
import { isAdmin, requireUser } from "@/server/auth";
import { snapsAreMetered, spineReader } from "@/server/services";
import { SnapForm } from "./snap-form";

export const metadata: Metadata = { title: "Snap a shelf" };

export default async function SnapPage({ searchParams }: PageProps<"/snap">) {
  const user = await requireUser();
  const { place } = await searchParams;
  const withStates = { spines: { columns: { state: true } } } as const;
  const [places, open, shelved] = await Promise.all([
    shelvesFor(db, user.id),
    // Everything still waiting for the reader, however old: a photo that drops off this page is lost to them.
    db.query.snapSessions.findMany({ where: and(eq(snapSessions.userId, user.id), ne(snapSessions.status, "committed")), orderBy: [desc(snapSessions.createdAt)], with: withStates }),
    db.query.snapSessions.findMany({ where: and(eq(snapSessions.userId, user.id), eq(snapSessions.status, "committed")), orderBy: [desc(snapSessions.createdAt)], limit: 5, with: withStates }),
  ]);
  const allowance = snapsAreMetered && !isAdmin(user.email) ? await snapAllowance(db, user.id, snapLimitFromEnv()) : null;
  const outOfSnaps = allowance?.remaining === 0;
  const budget = dailyBudgetFromEnv();
  const paused = snapsAreMetered && budget !== null && (await spentToday(db)) >= budget;
  const paths = placePaths(places);
  const options = placeOrder(places).map((p) => ({ id: p.id, label: (paths.get(p.id) ?? []).join(", ") }));
  const placeName = (id: string | null) => (id && paths.get(id)?.join(", ")) || "No shelf chosen";
  const row = (s: (typeof open)[number]) => (
    <li key={s.id}>
      <Link href={`/snap/${s.id}`} className="grid h-full grid-cols-[72px_minmax(0,1fr)] items-center gap-3 bg-lining p-2 hover:bg-sunk">
        <span className="block h-[72px] w-[72px] overflow-hidden bg-sunk">
          {!s.photoDeletedAt && (
            // eslint-disable-next-line @next/next/no-img-element -- private, auth-checked photo
            <img src={`/api/snaps/${s.id}/photo`} alt="" loading="lazy" className="h-full w-full object-cover" />
          )}
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="font-semibold break-words">{placeName(s.locationId)}</span>
          <span>{summary(s.status, s.spines.map((x) => x.state))}</span>
          <span className="data text-ink-2">{formatDate(s.createdAt.toISOString().slice(0, 10))}</span>
        </span>
      </Link>
    </li>
  );
  return (
    <div className="flex flex-col gap-8">
      <AddTabs current="/snap" />
      <PageHead title="Snap a shelf">
        Take a photo of each shelf. Readmoth reads the spines, you check the ones it isn&apos;t sure of, and the books go on that shelf in order.
      </PageHead>
      {spineReader.name === "fixture" && (
        <p className="drawer">
          Fixture mode: <code className="data">SPINE_READER_FIXTURE</code> replays a recorded reading for every photo.
        </p>
      )}
      {spineReader.name === "demo" && (
        <p className="drawer">
          Demo mode: no <code className="data">ANTHROPIC_API_KEY</code> is set, so any photo returns the same sample shelf.
        </p>
      )}
      {outOfSnaps ? (
        <OutOfSnaps resetsAt={allowance!.resetsAt} limit={allowance!.limit!} />
      ) : paused ? (
        <Paused />
      ) : (
        <SnapForm places={options} defaultPlace={typeof place === "string" ? place : ""} remaining={allowance?.remaining ?? null} />
      )}
      {allowance && allowance.remaining !== null && !outOfSnaps && !paused && (
        <p className="-mt-4 px-1 text-ink-2">
          {allowance.remaining} of {plural(allowance.limit!, "free photo")} left this month. You get new ones on {formatReset(allowance.resetsAt)}.
        </p>
      )}
      {open.length > 0 && (
        <Section title={`${plural(open.length, "photo")} waiting for you`}>
          <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">{open.map(row)}</ul>
        </Section>
      )}
      {shelved.length > 0 && (
        <Section title="Shelved lately">
          <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">{shelved.map(row)}</ul>
        </Section>
      )}
    </div>
  );
}

function summary(status: string, states: string[]) {
  if (status === "failed") return "Couldn't be read";
  if (status === "processing") return "Not read yet";
  if (status === "committed") return `${plural(states.filter((s) => s === "confirmed").length, "book")} shelved`;
  const open = states.filter((s) => s === "ambiguous" || s === "unmatched" || s === "duplicate").length;
  return open ? `${plural(open, "spine")} to check` : `${plural(states.filter((s) => s !== "rejected").length, "book")} ready to shelve`;
}

const formatReset = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });

function OutOfSnaps({ resetsAt, limit }: { resetsAt: Date; limit: number }) {
  return (
    <section className="drawer flex flex-col items-start gap-4 p-5 sm:p-8">
      <h2 className="display text-2xl">You&apos;ve used this month&apos;s {plural(limit, "free photo")}</h2>
      <p className="max-w-lg">
        You get new ones on {formatReset(resetsAt)}. Until then you can add any book by name or by its barcode, as many as you like.
      </p>
      <LinkButton href="/add">Find or scan a book</LinkButton>
    </section>
  );
}

function Paused() {
  return (
    <section className="drawer flex flex-col items-start gap-4 p-5 sm:p-8">
      <h2 className="display text-2xl">No more photos today</h2>
      <p className="max-w-lg">
        Readmoth reads a limited number of shelves each day, and today&apos;s are used up. It starts again tomorrow. Until then you can add any book by name or by its barcode.
      </p>
      <LinkButton href="/add">Find or scan a book</LinkButton>
    </section>
  );
}
