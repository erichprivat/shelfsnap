import { asc, eq, inArray, or } from "drizzle-orm";
import type { DbLike } from "@/db";
import {
  bingoSquares,
  blocks,
  bookNotes,
  challengeBooks,
  challengeMembers,
  challenges,
  copies,
  editions,
  friendships,
  genreTags,
  listItems,
  lists,
  locations,
  readingStatus,
  readThroughs,
  sameBooks,
  user,
  works,
} from "@/db/schema";
import { category, isOwnSquare } from "./bingo-categories";
import { placePaths } from "@/lib/places";
import { notFound } from "./errors";
import { readerName } from "./profile";

const CHUNK = 500;
/** Rows for many ids, asked for in blocks so a big library doesn't outgrow one statement. */
async function inChunks<T>(ids: string[], fetch: (some: string[]) => Promise<T[]>) {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += CHUNK) out.push(...(await fetch(ids.slice(i, i + CHUNK))));
  return out;
}

function group<T>(rows: T[], key: (row: T) => string) {
  const out = new Map<string, T[]>();
  for (const r of rows) out.set(key(r), [...(out.get(key(r)) ?? []), r]);
  return out;
}

const day = (d: Date | null) => d?.toISOString() ?? null;
const starsOf = (half: number | null) => (half === null ? null : half / 2);

/**
 * Everything a reader keeps in Readmoth, as plain data: what the CSV can't hold as well as what it can.
 * Other people appear by the name they show, never by their address.
 */
export async function exportBackup(db: DbLike, userId: string, now = new Date()) {
  const me = await db.query.user.findFirst({ where: eq(user.id, userId) });
  if (!me) throw notFound("Account");
  const [places, owned, statuses, reads, notes, tags, myLists, same, memberships, squares, friendRows, blockRows] = await Promise.all([
    db.query.locations.findMany({ where: eq(locations.userId, userId), orderBy: [asc(locations.sortOrder)] }),
    db.query.copies.findMany({ where: eq(copies.userId, userId), orderBy: [asc(copies.position)] }),
    db.query.readingStatus.findMany({ where: eq(readingStatus.userId, userId) }),
    db.query.readThroughs.findMany({ where: eq(readThroughs.userId, userId), orderBy: [asc(readThroughs.createdAt)] }),
    db.query.bookNotes.findMany({ where: eq(bookNotes.userId, userId), orderBy: [asc(bookNotes.createdAt)] }),
    db.query.genreTags.findMany({ where: eq(genreTags.userId, userId) }),
    db.query.lists.findMany({ where: eq(lists.userId, userId), orderBy: [asc(lists.createdAt)], with: { items: { orderBy: [asc(listItems.position)] } } }),
    db.query.sameBooks.findMany({ where: eq(sameBooks.userId, userId) }),
    db
      .select({ challenge: challenges, joinedAt: challengeMembers.joinedAt })
      .from(challengeMembers)
      .innerJoin(challenges, eq(challengeMembers.challengeId, challenges.id))
      .where(eq(challengeMembers.userId, userId)),
    db.query.bingoSquares.findMany({ where: eq(bingoSquares.userId, userId), orderBy: [asc(bingoSquares.square)] }),
    db.query.friendships.findMany({ where: or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId)) }),
    db.query.blocks.findMany({ where: eq(blocks.userId, userId) }),
  ]);

  const editionIds = [...new Set([...owned.map((c) => c.editionId), ...reads.flatMap((r) => r.editionId ?? [])])];
  const editionRows = await inChunks(editionIds, (ids) => db.query.editions.findMany({ where: inArray(editions.id, ids) }));
  const editionById = new Map(editionRows.map((e) => [e.id, e]));
  const toRead = memberships.length
    ? await db.select().from(challengeBooks).where(inArray(challengeBooks.challengeId, memberships.map((m) => m.challenge.id))).orderBy(asc(challengeBooks.position))
    : [];
  const listed = myLists.flatMap((l) => l.items.map((i) => i.workId));
  const mine = new Set([...editionRows.map((e) => e.workId), ...[...statuses, ...reads, ...notes, ...tags, ...squares].map((r) => r.workId)]);
  const workRows = await inChunks([...new Set([...mine, ...listed, ...toRead.map((b) => b.workId), ...same.flatMap((s) => [s.workA, s.workB])])], (ids) => db.query.works.findMany({ where: inArray(works.id, ids) }));
  const workById = new Map(workRows.map((w) => [w.id, w]));
  const people = await inChunks([...new Set([...friendRows.map((f) => (f.requesterId === userId ? f.addresseeId : f.requesterId)), ...blockRows.map((b) => b.blockedId)])], (ids) =>
    db.query.user.findMany({ where: inArray(user.id, ids), columns: { id: true, name: true, handle: true } }),
  );
  const person = (id: string) => {
    const p = people.find((x) => x.id === id);
    return p ? { name: readerName(p), handle: p.handle } : { name: "A reader", handle: null };
  };

  const paths = placePaths(places);
  const book = (workId: string) => {
    const w = workById.get(workId);
    return { id: workId, title: w?.title ?? "", authors: w?.authors ?? [] };
  };
  const edition = (id: string | null) => {
    const e = id ? editionById.get(id) : undefined;
    return e && { isbn13: e.isbn13, title: e.title, publisher: e.publisher, year: e.publishYear, pages: e.pageCount, language: e.language, binding: e.binding };
  };
  const copiesOf = group(owned, (c) => editionById.get(c.editionId)?.workId ?? "");
  const readsOf = group(reads, (r) => r.workId);
  const notesOf = group(notes, (n) => n.workId);
  const tagsOf = group(tags, (t) => t.workId);
  const squaresOf = group(squares, (s) => s.challengeId);
  const booksOf = group(toRead, (b) => b.challengeId);
  // A square the reader wrote themselves is known by its words.
  const squareName = (id: string | undefined) => (id && isOwnSquare(id) ? (category(id)?.label ?? null) : (id ?? null));
  const statusOf = new Map(statuses.map((s) => [s.workId, s.status]));

  return {
    readmoth: { backup: 1, exportedAt: now.toISOString() },
    profile: { name: me.name, handle: me.handle, email: me.email, bio: me.bio, genres: me.favoriteGenres, joinedAt: day(me.createdAt) },
    places: places.map((p) => ({ name: p.name, path: paths.get(p.id) ?? [p.name] })),
    books: [...mine]
      .flatMap((id) => workById.get(id) ?? [])
      .sort((a, b) => a.title.localeCompare(b.title))
      .map((w) => ({
        ...book(w.id),
        subtitle: w.subtitle,
        firstPublished: w.firstPublishYear,
        status: statusOf.get(w.id) ?? null,
        copies: (copiesOf.get(w.id) ?? []).map((c) => ({
          format: c.format,
          edition: edition(c.editionId),
          place: c.locationId ? (paths.get(c.locationId) ?? null) : null,
          condition: c.condition,
          acquiredOn: c.acquiredAt,
          notes: c.notes,
          loan: c.lentTo ? { to: c.lentTo, since: c.lentAt, dueBack: c.dueBackAt } : null,
          addedAt: day(c.createdAt),
        })),
        reads: (readsOf.get(w.id) ?? []).map((r) => ({
          outcome: r.outcome,
          startedOn: r.startedAt,
          finishedOn: r.finishedAt,
          /** Out of five, in halves. */
          stars: starsOf(r.rating),
          review: r.review,
          edition: edition(r.editionId),
        })),
        notes: (notesOf.get(w.id) ?? []).map((n) => ({ text: n.body, page: n.page, writtenAt: day(n.createdAt) })),
        genreTags: (tagsOf.get(w.id) ?? []).map((t) => ({ genre: t.badgeId, fits: t.fits })),
      })),
    sameBook: same.map((s) => [book(s.workA), book(s.workB)]),
    lists: myLists.map((l) => ({
      name: l.name,
      description: l.description,
      importedFrom: l.importedFrom,
      goal: l.hasGoal ? { books: l.goalTarget ?? "all", by: l.dueOn } : null,
      createdAt: day(l.createdAt),
      books: l.items.map((i) => ({ ...book(i.workId), note: i.note, addedAt: day(i.addedAt) })),
    })),
    challenges: memberships.map(({ challenge: c, joinedAt }) => ({
      title: c.title,
      kind: c.kind,
      startsOn: c.startsOn,
      endsOn: c.endsOn,
      target: c.target,
      theme: c.theme,
      card: c.card?.map(squareName) ?? null,
      books: (booksOf.get(c.id) ?? []).map((b) => book(b.workId)),
      squares: (squaresOf.get(c.id) ?? []).map((s) => ({ square: s.square, category: squareName(c.card?.[s.square]), book: book(s.workId) })),
      joinedAt: day(joinedAt),
    })),
    friends: friendRows.filter((f) => f.status === "accepted").map((f) => person(f.requesterId === userId ? f.addresseeId : f.requesterId)),
    blocked: blockRows.map((b) => person(b.blockedId)),
  };
}
