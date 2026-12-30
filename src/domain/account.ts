import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import Papa from "papaparse";
import type { DbLike } from "@/db";
import {
  bingoSkips,
  bingoSquares,
  blocks,
  bookNotes,
  challengeBooks,
  challengeCounts,
  challengeMembers,
  challenges,
  editions,
  genreTags,
  friendships,
  listShares,
  account,
  copies,
  feedback,
  importRecords,
  librarianRuns,
  listItems,
  lists,
  locations,
  modelUsage,
  pastHandles,
  readingStatus,
  readThroughs,
  sameBooks,
  session,
  snapSessions,
  snapSpines,
  user,
  verification,
  works,
  type ReadingStatus,
} from "@/db/schema";
import { placePaths } from "@/lib/places";
import { handOverChallenges } from "./challenges";
import { libraryItems } from "./library";

const EXCLUSIVE_SHELF: Record<ReadingStatus, string> = {
  want_to_read: "to-read",
  reading: "currently-reading",
  paused: "paused",
  read: "read",
  dnf: "did-not-finish",
};

const EXPORT_COLUMNS = [
  "Book Id", "Title", "Author", "Additional Authors", "ISBN13", "My Rating", "Binding", "Number of Pages", "Year Published",
  "Date Read", "Date Added", "Bookshelves", "Exclusive Shelf", "My Review", "Private Notes", "Read Count", "Owned Copies",
  "Format", "Location", "Lent To", "Due Back",
] as const;

const goodreadsDate = (d: string | Date | null) => {
  if (!d) return "";
  const iso = typeof d === "string" ? d : d.toISOString().slice(0, 10);
  return iso.slice(0, 10).replaceAll("-", "/");
};

/**
 * The whole library in Goodreads' export format, so StoryGraph, Hardcover and Readmoth itself can import it.
 * Readmoth-only details (format, shelf location, lending) come last, where other importers ignore them.
 */
export async function exportLibraryCsv(db: DbLike, userId: string): Promise<string> {
  const items = await libraryItems(db, userId);
  const reads = await db.query.readThroughs.findMany({
    where: eq(readThroughs.userId, userId),
    orderBy: [desc(readThroughs.createdAt)],
  });
  const places = await db.query.locations.findMany({ where: eq(locations.userId, userId) });
  const notes = await db.query.bookNotes.findMany({ where: eq(bookNotes.userId, userId), orderBy: [asc(bookNotes.createdAt)] });
  const paths = placePaths(places);
  const placePath = (id: string | null) => (id ? (paths.get(id) ?? []) : []).join(" › ");

  const rows = items.map((item): Record<(typeof EXPORT_COLUMNS)[number], string | number> => {
    const own = reads.filter((r) => r.workId === item.workId);
    const rated = own.find((r) => r.rating !== null);
    const review = own.find((r) => r.review)?.review ?? "";
    const physical = item.copies.filter((c) => c.format === "physical");
    const first = item.copies[0];
    const shelves = [physical.length ? "owned" : null, item.copies.some((c) => c.format === "ebook") ? "ebook" : null].filter(Boolean);
    return {
      "Book Id": item.workId,
      Title: item.title,
      Author: item.authors[0] ?? "",
      "Additional Authors": item.authors.slice(1).join(", "),
      ISBN13: item.copies.find((c) => c.isbn13)?.isbn13 ?? "",
      "My Rating": rated?.rating ? Math.round(rated.rating / 2) : 0,
      Binding: first?.binding && first.binding !== "unknown" ? first.binding : "",
      "Number of Pages": item.pageCount ?? "",
      "Year Published": item.year ?? "",
      "Date Read": goodreadsDate(item.lastFinishedAt),
      "Date Added": item.addedAt ? goodreadsDate(new Date(item.addedAt)) : "",
      Bookshelves: shelves.join(", "),
      "Exclusive Shelf": item.status ? EXCLUSIVE_SHELF[item.status] : "",
      "My Review": review,
      "Private Notes": notes
        .filter((n) => n.workId === item.workId)
        .map((n) => (n.page ? `p. ${n.page}: ${n.body}` : n.body))
        .join("\n\n"),
      "Read Count": own.filter((r) => r.outcome === "finished").length,
      "Owned Copies": physical.length,
      Format: [...new Set(item.copies.map((c) => c.format))].join(", "),
      Location: [...new Set(physical.map((c) => placePath(c.locationId)).filter(Boolean))].join("; "),
      "Lent To": item.copies.map((c) => c.lentTo).filter(Boolean).join("; "),
      "Due Back": item.copies.map((c) => c.dueBackAt).filter(Boolean).join("; "),
    };
  });
  // A title or note starting with "=", "+", "-" or "@" would run as a formula in a spreadsheet; it gets an apostrophe in front.
  return Papa.unparse({ fields: [...EXPORT_COLUMNS], data: rows.map((r) => EXPORT_COLUMNS.map((c) => r[c])) }, { newline: "\n", escapeFormulae: true });
}

/**
 * Books a reader typed in are private to them, so they go with the account. One that somebody else has too, say
 * from a shared list, passes to that reader instead: clearing who added it would show it to everyone.
 */
async function removeTypedBooks(db: DbLike, userId: string) {
  for (const e of await db.query.editions.findMany({ where: eq(editions.addedBy, userId) })) {
    const copy = await db.query.copies.findFirst({ where: eq(copies.editionId, e.id) });
    if (copy) await db.update(editions).set({ addedBy: copy.userId }).where(eq(editions.id, e.id));
    // A catalogue edition stays; so does the only edition of a book, until the book itself is looked at below.
    else if (e.openLibraryKey) await db.update(editions).set({ addedBy: null }).where(eq(editions.id, e.id));
    else if ((await db.$count(editions, eq(editions.workId, e.workId))) > 1) await db.delete(editions).where(eq(editions.id, e.id));
  }
  for (const w of await db.query.works.findMany({ where: eq(works.addedBy, userId) })) {
    const holders = [
      await db.select({ id: copies.userId }).from(copies).innerJoin(editions, eq(copies.editionId, editions.id)).where(eq(editions.workId, w.id)).limit(1),
      await db.select({ id: readingStatus.userId }).from(readingStatus).where(eq(readingStatus.workId, w.id)).limit(1),
      await db.select({ id: readThroughs.userId }).from(readThroughs).where(eq(readThroughs.workId, w.id)).limit(1),
      await db.select({ id: lists.userId }).from(listItems).innerJoin(lists, eq(listItems.listId, lists.id)).where(eq(listItems.workId, w.id)).limit(1),
      await db.select({ id: bingoSquares.userId }).from(bingoSquares).where(eq(bingoSquares.workId, w.id)).limit(1),
      await db.select({ id: challengeMembers.userId }).from(challengeBooks).innerJoin(challengeMembers, eq(challengeBooks.challengeId, challengeMembers.challengeId)).where(eq(challengeBooks.workId, w.id)).limit(1),
      await db.select({ id: bookNotes.userId }).from(bookNotes).where(eq(bookNotes.workId, w.id)).limit(1),
    ].flat();
    const next = holders[0]?.id;
    if (next) {
      await db.update(works).set({ addedBy: next }).where(eq(works.id, w.id));
      await db.update(editions).set({ addedBy: next }).where(and(eq(editions.workId, w.id), eq(editions.addedBy, userId)));
    } else if (w.openLibraryKey) await db.update(works).set({ addedBy: null }).where(eq(works.id, w.id));
    else {
      await db.delete(editions).where(eq(editions.workId, w.id));
      await db.delete(works).where(eq(works.id, w.id));
    }
  }
  // What is left is the only edition of a catalogue book. The book stays; what they typed about it doesn't.
  await db.delete(editions).where(eq(editions.addedBy, userId));
}

/**
 * Removes everything the user owns. Catalogue works and editions stay: they are shared.
 * Deletes table by table rather than trusting cascades, which need a per-connection foreign_keys pragma.
 */
export async function deleteAccount(db: DbLike, userId: string) {
  const me = await db.query.user.findFirst({ where: eq(user.id, userId) });
  if (!me) return;
  // Challenges others are in outlive the account that started them.
  await handOverChallenges(db, userId);
  const sessionIds = db.select({ id: snapSessions.id }).from(snapSessions).where(eq(snapSessions.userId, userId));
  const listIds = db.select({ id: lists.id }).from(lists).where(eq(lists.userId, userId));
  await db.delete(snapSpines).where(inArray(snapSpines.sessionId, sessionIds));
  await db.delete(modelUsage).where(eq(modelUsage.userId, userId));
  await db.delete(feedback).where(eq(feedback.userId, userId));
  await db.delete(snapSessions).where(eq(snapSessions.userId, userId));
  await db.delete(importRecords).where(eq(importRecords.userId, userId));
  await db.delete(listItems).where(inArray(listItems.listId, listIds));
  await db.delete(listShares).where(inArray(listShares.listId, listIds));
  await db.delete(listShares).where(eq(listShares.email, me.email.toLowerCase()));
  await db.delete(lists).where(eq(lists.userId, userId));
  await db.delete(readThroughs).where(eq(readThroughs.userId, userId));
  await db.delete(genreTags).where(eq(genreTags.userId, userId));
  await db.delete(bookNotes).where(eq(bookNotes.userId, userId));
  await db.delete(readingStatus).where(eq(readingStatus.userId, userId));
  await db.delete(copies).where(eq(copies.userId, userId));
  await db.update(locations).set({ parentId: null }).where(eq(locations.userId, userId));
  await db.delete(locations).where(eq(locations.userId, userId));
  await db.delete(bingoSquares).where(eq(bingoSquares.userId, userId));
  await db.delete(bingoSkips).where(eq(bingoSkips.userId, userId));
  await db.delete(challengeCounts).where(eq(challengeCounts.userId, userId));
  await db.delete(challengeMembers).where(eq(challengeMembers.userId, userId));
  // What handOverChallenges left: challenges nobody else is in.
  await db.delete(challengeBooks).where(inArray(challengeBooks.challengeId, db.select({ id: challenges.id }).from(challenges).where(eq(challenges.ownerId, userId))));
  await db.delete(challenges).where(eq(challenges.ownerId, userId));
  await db.update(librarianRuns).set({ userId: null }).where(eq(librarianRuns.userId, userId));
  await db.delete(sameBooks).where(eq(sameBooks.userId, userId));
  await db.delete(blocks).where(or(eq(blocks.userId, userId), eq(blocks.blockedId, userId)));
  // Handles stay reserved, tied to nobody, so an old link never leads to a different person.
  await db.update(pastHandles).set({ userId: null }).where(eq(pastHandles.userId, userId));
  if (me.handle) await db.insert(pastHandles).values({ handle: me.handle, userId: null }).onConflictDoNothing();
  await removeTypedBooks(db, userId);
  await db.delete(friendships).where(or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId)));
  // Friends' books lent to this reader stay lent, just no longer linked to the account.
  await db.update(copies).set({ lentToUser: null }).where(eq(copies.lentToUser, userId));
  // People this reader invited keep their accounts; they just no longer point here.
  await db.update(user).set({ invitedBy: null }).where(eq(user.invitedBy, userId));
  await db.delete(session).where(eq(session.userId, userId));
  await db.delete(account).where(eq(account.userId, userId));
  // Pending sign-in links keep the address inside a JSON value, keyed by token.
  await db.delete(verification).where(sql`instr(${verification.value}, ${`"email":${JSON.stringify(me.email)}`}) > 0`);
  await db.delete(user).where(eq(user.id, userId));
}
