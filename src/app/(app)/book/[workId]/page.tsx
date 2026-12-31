import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { cache, type ReactNode } from "react";
import { db } from "@/db";
import { copies, editions, listItems, lists, readingStatus, user as userTable, works } from "@/db/schema";
import { Cover } from "@/components/cover";
import { ReaderMoth } from "@/components/reader-moth";
import { Spine } from "@/components/spine";
import { genresOfBook, genreTagsOf } from "@/domain/badges";
import { bookInChallenges } from "@/domain/challenges";
import { isOverdue } from "@/domain/copies";
import { todayUtc } from "@/domain/dates";
import { friendsOverview } from "@/domain/friends";
import { libraryItems, shelvesFor } from "@/domain/library";
import { linksOf } from "@/domain/library-links";
import { mothOf } from "@/domain/moths";
import { notesFor } from "@/domain/notes";
import { getStatus, readThroughsFor } from "@/domain/reading";
import { normalizeText } from "@/domain/text";
import { fillOf, GENRES, genreOf } from "@/lib/genre";
import { languageName } from "@/lib/language";
import { formatDate, FORMAT_LABEL, listLabel, plural } from "@/lib/labels";
import { placeOrder, placePaths } from "@/lib/places";
import { requireUser } from "@/server/auth";
import { enrichBook } from "@/server/services";
import { ChallengeNotes } from "./challenge-notes";
import { WrongCover } from "./wrong-cover";
import { AddCopy, CopyCard, ListPicker, ReadHistory, StatusControl, TopRating } from "./controls";
import { Description } from "./description";
import { BookGenres } from "./genres";
import { BookNotes } from "./notes";
import { SameBook } from "./same-book";

const getWork = cache(async (id: string) => db.query.works.findFirst({ where: eq(works.id, id), with: { editions: true } }));

export async function generateMetadata({ params }: PageProps<"/book/[workId]">): Promise<Metadata> {
  const work = await getWork((await params).workId);
  return { title: work?.editions[0]?.title || work?.title || "Book" };
}

function Panel({ title, id, aside, children }: { title: string; id?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="drawer flex scroll-mt-24 flex-col gap-3 sm:p-5">
      <h2 className="flex items-baseline justify-between gap-3">
        <span className="display text-[1.4rem]">{title}</span>
        {aside && <span className="data shrink-0">{aside}</span>}
      </h2>
      {children}
    </section>
  );
}

/** The books either side of a copy where it stands, with its number on the shelf. */
async function neighbours(userId: string, copyId: string, locationId: string) {
  const shelf = await db
    .select({ copyId: copies.id, workId: works.id, title: works.title, editionTitle: editions.title, authors: works.authors, year: works.firstPublishYear, subjects: works.subjects, pages: editions.pageCount, status: readingStatus.status })
    .from(copies)
    .innerJoin(editions, eq(copies.editionId, editions.id))
    .innerJoin(works, eq(editions.workId, works.id))
    .leftJoin(readingStatus, and(eq(readingStatus.workId, works.id), eq(readingStatus.userId, userId)))
    .where(and(eq(copies.userId, userId), locationId ? eq(copies.locationId, locationId) : isNull(copies.locationId)))
    .orderBy(asc(copies.position));
  const at = shelf.findIndex((s) => s.copyId === copyId);
  const from = Math.max(0, at - 2);
  const near = shelf.slice(from, at + 3);
  const tags = await genreTagsOf(db, userId, near.map((n) => n.workId));
  return { no: at + 1, of: shelf.length, near: near.map((n, i) => ({ ...n, title: n.editionTitle || n.title, no: from + i + 1, genre: genreOf(n, tags.get(n.workId)), here: n.copyId === copyId })) };
}

export default async function BookPage({ params }: PageProps<"/book/[workId]">) {
  const user = await requireUser();
  const { workId } = await params;
  const work = await getWork(workId);
  if (!work) notFound();
  // Never looked up (a snap candidate, or added while the catalogues were down): fetch details for next time.
  if (!work.enrichedAt) after(() => enrichBook(work.id));

  const [myCopies, status, reads, places, myLists, memberships, challengeNotes, notes, overview, genres, tags, moth, links] = await Promise.all([
    db
      .select({ copy: copies, edition: editions })
      .from(copies)
      .innerJoin(editions, eq(copies.editionId, editions.id))
      .where(and(eq(copies.userId, user.id), eq(editions.workId, workId))),
    getStatus(db, user.id, workId),
    readThroughsFor(db, user.id, workId),
    shelvesFor(db, user.id),
    db.query.lists.findMany({ where: eq(lists.userId, user.id), columns: { id: true, name: true, importedFrom: true } }),
    db.select({ listId: listItems.listId }).from(listItems).innerJoin(lists, eq(listItems.listId, lists.id)).where(and(eq(listItems.workId, workId), eq(lists.userId, user.id))),
    bookInChallenges(db, user.id, workId),
    notesFor(db, user.id, workId),
    friendsOverview(db, user.id),
    genresOfBook(db, user.id, workId),
    genreTagsOf(db, user.id, [workId]),
    mothOf(db, user.id),
    linksOf(db, user.id),
  ]);
  const linkedIds = links.get(workId) ?? [];
  const linked = linkedIds.length ? (await libraryItems(db, user.id)).filter((i) => linkedIds.includes(i.workId)) : [];
  const ownedAs = myCopies.length === 0 ? linked.find((i) => i.copies.length > 0) : undefined;
  // Editions another reader typed in are theirs alone.
  const visible = work.editions.filter((e) => !e.addedBy || e.addedBy === user.id || myCopies.some((c) => c.edition.id === e.id));
  // Loans to friends link to their profile.
  const borrowerIds = myCopies.map(({ copy }) => copy.lentToUser).filter((id): id is string => Boolean(id));
  const borrowers = borrowerIds.length ? await db.query.user.findMany({ where: inArray(userTable.id, borrowerIds), columns: { id: true, handle: true } }) : [];
  const handleOf = new Map(borrowers.map((b) => [b.id, b.handle]));
  const finished = reads.filter((r) => r.outcome === "finished");
  const lastRead = [...finished].sort((a, b) => (b.finishedAt ?? "").localeCompare(a.finishedAt ?? ""))[0];

  const paths = placePaths(places);
  const placeOptions = placeOrder(places).map((p) => ({ id: p.id, label: (paths.get(p.id) ?? []).join(" / ") }));
  const lead = myCopies[0]?.edition ?? visible.find((e) => e.coverUrl) ?? visible[0];
  const coverUrl = lead?.coverUrl ?? visible.find((e) => e.coverUrl)?.coverUrl ?? null;
  const title = lead?.title || work.title;
  const genre = genreOf({ title: work.title, year: work.firstPublishYear, subjects: work.subjects }, tags.get(workId));
  const language = languageName(lead?.language);
  const shelved = myCopies.find(({ copy }) => copy.locationId);
  const shelf = shelved ? await neighbours(user.id, shelved.copy.id, shelved.copy.locationId!) : null;
  const meta = [
    lead?.title && normalizeText(lead.title) !== normalizeText(work.title) && ["Original title", work.title],
    lead?.publisher && ["Publisher", lead.publisher],
    lead?.isbn13 && ["ISBN", lead.isbn13],
  ].filter(Boolean) as [string, string][];

  const inGenre = moth.genres[genre] ?? 0;
  const counted = finished.length > 0;
  const withIt = counted ? moth : { ...moth, genres: { ...moth.genres, [genre]: inGenre + 1 }, lead: moth.lead ?? genre, read: moth.read + 1 };

  return (
    <article className="grid items-start gap-3 lg:grid-cols-[19rem_minmax(0,1.3fr)_minmax(0,1fr)]">
      <div className="drawer flex flex-wrap items-end gap-4 sm:p-5 lg:sticky lg:top-20 lg:flex-col lg:items-start">
        <Cover seed={work.id} title={title} authors={work.authors} url={coverUrl} size="lg" genre={genre} fill={fillOf(status)} className="w-36 shrink-0 sm:w-48 lg:w-full" />
        <p className="tag">
          {shelf && <b>No. {shelf.no}</b>}
          {shelved ? (
            (paths.get(shelved.copy.locationId!) ?? []).map((p, i) => (
              <span key={i} className="block">
                {p}
              </span>
            ))
          ) : (
            <b>{myCopies.length ? "Without a shelf" : ownedAs ? "Owned in another edition" : status === "want_to_read" ? "To buy" : "Not owned"}</b>
          )}
          {[myCopies[0] && FORMAT_LABEL[myCopies[0].copy.format], language].filter(Boolean).join(", ")}
          {lead?.pageCount && <span className="block">{lead.pageCount} pages</span>}
        </p>
        {lead && coverUrl && (status || myCopies.length > 0) && <WrongCover workId={work.id} editionId={lead.id} title={title} />}
      </div>

      <div className="flex min-w-0 flex-col gap-3">
        <header className="flex flex-col gap-2 px-1 pb-3">
          <h1 lang={lead?.language ?? undefined} className="display text-[2.6rem] hyphens-auto sm:text-[3.4rem] xl:text-[4rem]">
            {title}
          </h1>
          {work.subtitle && <p className="text-[19px] leading-snug text-ink-2">{work.subtitle}</p>}
          <p className="text-[19px]">{[work.authors.join(", ") || "Unknown author", work.firstPublishYear].filter(Boolean).join(", ")}</p>
        </header>
        <StatusControl workId={work.id} status={status} hasReads={reads.length > 0} />
        <TopRating workId={work.id} readId={lastRead?.id ?? null} rating={lastRead?.rating ?? null} />
        {reads.length > 0 && (
          <Panel title="Your reads" id="history">
            <ReadHistory workId={work.id} reads={reads.map((r) => ({ id: r.id, outcome: r.outcome, startedAt: r.startedAt, finishedAt: r.finishedAt, rating: r.rating, review: r.review }))} />
          </Panel>
        )}
        <Panel title="Notes" id="notes" aside={notes.length > 0 && notes.length}>
          <BookNotes
            workId={work.id}
            notes={notes.map((n) => ({
              id: n.id,
              body: n.body,
              page: n.page,
              createdAt: formatDate(n.createdAt.toISOString().slice(0, 10))!,
              edited: n.updatedAt.getTime() - n.createdAt.getTime() > 60_000,
            }))}
          />
        </Panel>
        {work.description && (
          <Panel title="About the book">
            <Description text={work.description} source={work.descriptionSource} />
          </Panel>
        )}
        {(meta.length > 0 || work.subjects.length > 0) && (
          <Panel title="Details">
            {meta.length > 0 && (
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-1">
                {meta.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-ink-2">{k}</dt>
                    <dd className="break-words">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
            {work.subjects.length > 0 && <p className="text-[15px] text-ink-2">{work.subjects.slice(0, 6).join(", ")}</p>}
          </Panel>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-3">
        <Panel title={myCopies.length > 1 ? "Your copies" : "Your copy"} id="copies" aside={myCopies.length > 1 && myCopies.length}>
          {myCopies.length === 0 && <p>{ownedAs ? `You own it as ${ownedAs.title}.` : status === "want_to_read" ? "You don't own this one. It's on your To buy list." : "You don't own this one."}</p>}
          {myCopies.length > 0 && (
            <ul className="flex flex-col gap-3">
              {myCopies.map(({ copy, edition }) => (
                <CopyCard
                  key={copy.id}
                  workId={work.id}
                  title={title}
                  today={todayUtc()}
                  copy={{
                    id: copy.id,
                    format: copy.format,
                    formatLabel: FORMAT_LABEL[copy.format],
                    locationId: copy.locationId,
                    lentTo: copy.lentTo,
                    lentToHandle: copy.lentToUser ? (handleOf.get(copy.lentToUser) ?? null) : null,
                    lentAt: copy.lentAt,
                    dueBackAt: copy.dueBackAt,
                    overdue: isOverdue(copy),
                    condition: copy.condition,
                    acquiredAt: copy.acquiredAt,
                    notes: copy.notes,
                    edition: [edition.publisher, edition.publishYear, edition.binding !== "unknown" ? edition.binding : null].filter(Boolean).join(", "),
                  }}
                  places={placeOptions}
                  friends={overview.friends}
                />
              ))}
            </ul>
          )}
          <AddCopy
            workId={work.id}
            editions={visible.map((e) => ({ id: e.id, label: [e.publisher, e.publishYear, e.binding !== "unknown" ? e.binding : null, languageName(e.language), e.isbn13].filter(Boolean).join(", ") || "Edition" }))}
            places={placeOptions}
            first={myCopies.length === 0}
          />
          {(status || myCopies.length > 0) && (
            <SameBook
              workId={work.id}
              linked={linked.map((i) => ({ workId: i.workId, title: i.title, author: i.authors[0] ?? null, language: languageName(i.copies[0]?.language), owned: i.copies.length > 0 }))}
            />
          )}
        </Panel>

        {shelf && shelf.of > 1 && (
          <Panel title="On the shelf, between" aside={`${shelf.no} of ${shelf.of}`}>
            <div className="flex items-end gap-1 overflow-x-auto pt-2 pb-1 [scrollbar-width:thin]">
              {shelf.near.map((n) => (
                <Spine key={n.copyId} seed={n.workId} title={n.title} authors={n.authors} pageCount={n.pages} genre={n.genre} status={n.status} no={n.no} href={n.here ? undefined : `/book/${n.workId}`} marked={n.here} />
              ))}
            </div>
          </Panel>
        )}

        <Panel title={counted ? "In your moth" : "What it does to your moth"}>
          <div className={counted ? "max-w-60" : "grid grid-cols-2 gap-3"}>
            <div className="flex flex-col gap-1.5">
              <ReaderMoth moth={moth} />
              <p className="data">
                {counted ? "" : "Now, "}
                {inGenre} {GENRES[genre].name}
              </p>
            </div>
            {!counted && (
              <div className="flex flex-col gap-1.5">
                <ReaderMoth moth={withIt} />
                <p className="data">
                  With it, {inGenre + 1} {GENRES[genre].name}
                </p>
              </div>
            )}
          </div>
          <p>
            {counted
              ? `One of ${plural(inGenre, "book")} that colour your ${GENRES[genre].name.toLowerCase()} bands.`
              : inGenre === 0
                ? `Finish it and your moth gets its first ${GENRES[genre].name.toLowerCase()} band.`
                : `Finish it and your ${GENRES[genre].name.toLowerCase()} bands get wider.`}
          </p>
          <BookGenres workId={work.id} genres={genres} />
        </Panel>

        {challengeNotes.length > 0 && <ChallengeNotes workId={work.id} notes={challengeNotes} />}
        <Panel title="Lists">
          <ListPicker workId={work.id} lists={myLists.map((l) => ({ id: l.id, name: listLabel(l) }))} member={memberships.map((m) => m.listId)} />
        </Panel>
        <p className="px-1 pt-2">
          <Link href="/library" className="link">
            Back to the library
          </Link>
        </p>
      </div>
    </article>
  );
}
