import { asc, eq, inArray } from "drizzle-orm";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { editions, snapSpines } from "@/db/schema";
import { DomainError } from "@/domain/errors";
import { locationPath } from "@/domain/locations";
import { getOwnedSession, markNewDuplicates, needsRematch } from "@/domain/snap";
import { languageName } from "@/lib/language";
import { requireUser } from "@/server/auth";
import { Review, type ReviewSpine } from "./review";

export const metadata: Metadata = { title: "Check your shelf" };

export default async function SnapReviewPage({ params }: PageProps<"/snap/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const session = await getOwnedSession(db, user.id, id).catch((e) => {
    if (e instanceof DomainError) notFound();
    throw e;
  });
  // Another photo of the same shelf may have added some of these books since this one was read.
  await markNewDuplicates(db, user.id, id);
  const spines = await db.query.snapSpines.findMany({ where: eq(snapSpines.sessionId, id), orderBy: [asc(snapSpines.ordinal)] });
  const editionIds = [...new Set(spines.flatMap((s) => [...s.candidates.map((c) => c.editionId), ...(s.chosenEditionId ? [s.chosenEditionId] : [])]))];
  const eds = editionIds.length ? await db.query.editions.findMany({ where: inArray(editions.id, editionIds), with: { work: true } }) : [];
  const byId = new Map(
    eds.map((e) => [
      e.id,
      { editionId: e.id, workId: e.workId, title: e.title || e.work.title, authors: e.work.authors, year: e.work.firstPublishYear, coverUrl: e.coverUrl, language: languageName(e.language) },
    ]),
  );
  const place = session.locationId ? (await locationPath(db, user.id, session.locationId)).map((l) => l.name).join(", ") : null;

  const view: ReviewSpine[] = spines.map((s) => ({
    id: s.id,
    ordinal: s.ordinal,
    rawText: s.rawText,
    state: s.state,
    box: s.box,
    chosen: s.chosenEditionId ? (byId.get(s.chosenEditionId) ?? null) : null,
    // A score of 0 is a book the reader found themselves, not one the matching came up with.
    candidates: s.candidates.filter((c) => c.score > 0).map((c) => byId.get(c.editionId)).filter((c) => c !== undefined),
    twin: null,
  }));
  // The same book further along the same shelf: say where, so the reader can look.
  for (const s of view) {
    if (s.state !== "duplicate" || !s.chosen) continue;
    s.twin = view.find((o) => o !== s && (o.state === "matched" || o.state === "confirmed") && o.chosen?.workId === s.chosen!.workId)?.ordinal ?? null;
  }

  return (
    <Review
      sessionId={session.id}
      status={session.status}
      error={session.error}
      place={place}
      placeId={session.locationId}
      hasPhoto={!session.photoDeletedAt}
      catalogueError={session.catalogueError}
      autoMatch={needsRematch(session) && view.some((s) => s.state === "unmatched" || s.state === "ambiguous")}
      spines={view}
    />
  );
}
