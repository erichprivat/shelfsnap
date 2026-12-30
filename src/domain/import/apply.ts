import { and, eq, isNull, sql } from "drizzle-orm";
import type { Db, DbLike } from "@/db";
import { bookNotes, copies, editions, importRecords, listItems, lists, readingStatus, readThroughs } from "@/db/schema";
import { MAX_NOTE } from "../notes";
import { MAX_AUTHOR, MAX_TITLE, upsertBook } from "../catalogue";
import { DomainError } from "../errors";
import { addToList, createList, MAX_LIST_ITEMS, MAX_LISTS } from "../lists";
import { positionBetween } from "../ordering";
import { MAX_REVIEW } from "../reading";
import type { ImportRow, ImportSource, ParseResult } from "./types";

export type ImportReport = {
  source: ImportSource;
  imported: number;
  alreadyImported: number;
  copiesAdded: number;
  notesAdded: number;
  statusesKept: number;
  /** Ratings an earlier import got wrong, put right. */
  ratingsCorrected: number;
  /** Lists made from the reader's own shelves, with how many books went on each. */
  lists: { name: string; books: number }[];
  /** Some shelves got no list, because the reader has as many lists as fit. */
  listsFull: boolean;
  failed: { line: number; title: string; reason: string }[];
  skipped: { line: number; reason: string }[];
  warnings: { line: number; title: string; message: string }[];
};

/** Adds the row's notes to the book, skipping any the reader already has word for word. */
async function addNotes(tx: DbLike, userId: string, workId: string, row: ImportRow, report: ImportReport) {
  if (row.notes.length === 0) return;
  const have = new Set(
    (await tx.select({ body: bookNotes.body }).from(bookNotes).where(and(eq(bookNotes.userId, userId), eq(bookNotes.workId, workId)))).map((n) => n.body),
  );
  for (const n of row.notes) {
    const body = n.body.slice(0, MAX_NOTE);
    if (have.has(body)) continue;
    have.add(body);
    await tx.insert(bookNotes).values({ userId, workId, body, page: n.page, ...(n.addedAt ? { createdAt: n.addedAt, updatedAt: n.addedAt } : {}) });
    report.notesAdded++;
  }
}

/** Says that this row's rating has been read properly, so a later import leaves whatever the reader makes of it. */
const ratingDone = (row: ImportRow) => `${row.externalId}#rating`;

/**
 * Earlier imports read "4.25" as five stars. Puts that right on the read the import made, only while its rating and
 * dates are still what the import wrote: anything else is the reader's own.
 */
async function correctRating(tx: DbLike, userId: string, source: ImportSource, row: ImportRow, workId: string, report: ImportReport) {
  if (row.misreadRating == null || row.reads.length === 0) return;
  const mark = { userId, source, externalId: ratingDone(row), workId };
  const [fresh] = await tx.insert(importRecords).values(mark).onConflictDoNothing().returning({ id: importRecords.externalId });
  if (!fresh) return;
  const dates = new Set<string>(row.reads.map((r) => r.finishedAt ?? ""));
  const rated = (await tx.query.readThroughs.findMany({ where: and(eq(readThroughs.userId, userId), eq(readThroughs.workId, workId)) })).filter((r) => r.rating !== null);
  const wrong = rated.length === 1 && rated[0]!.rating === row.misreadRating && dates.has(rated[0]!.finishedAt ?? "") ? rated[0]! : null;
  if (!wrong) return;
  await tx.update(readThroughs).set({ rating: row.rating }).where(eq(readThroughs.id, wrong.id));
  report.ratingsCorrected++;
}

type Shelves = { full: boolean; idOf(tx: DbLike, name: string): Promise<{ id: string; isNew: boolean } | null>; added(name: string): void };

/**
 * The reader's own shelves become lists, made the first time a book needs one. They're kept apart from lists the reader
 * made here: a shelf only ever fills the list an import made for it, even when another list has the same name.
 */
function shelfLists(userId: string, source: ImportSource): Shelves & { report(): ImportReport["lists"] } {
  const known = new Map<string, { id: string; isNew: boolean }>();
  const count = new Map<string, number>();
  const nameOf = (raw: string) => raw.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return {
    full: false,
    async idOf(tx, raw) {
      const name = nameOf(raw);
      if (!name) return null;
      const hit = known.get(name.toLowerCase());
      // A list made for a row that then failed was rolled back with it.
      if (hit && (await tx.query.lists.findFirst({ where: eq(lists.id, hit.id), columns: { id: true } }))) return hit;
      const mine = await tx.query.lists.findMany({ where: eq(lists.userId, userId), columns: { id: true, importedFrom: true, importedShelf: true } });
      const same = mine.find((l) => l.importedFrom === source && l.importedShelf === name.toLowerCase());
      if (!same && mine.length >= MAX_LISTS) {
        this.full = true;
        return null;
      }
      const list = same ? { id: same.id, isNew: false } : { id: (await createList(tx, userId, { name, importedFrom: source, importedShelf: name.toLowerCase() })).id, isNew: true };
      known.set(name.toLowerCase(), list);
      return list;
    },
    added(raw) {
      count.set(nameOf(raw), (count.get(nameOf(raw)) ?? 0) + 1);
    },
    report: () => [...count].map(([name, books]) => ({ name, books })),
  };
}

/** Puts the book on the list of each shelf it stands on. Returns the shelves it's new to. */
async function putOnShelfLists(tx: DbLike, userId: string, shelves: Shelves, row: ImportRow, workId: string, onlyNew: boolean): Promise<string[]> {
  const added: string[] = [];
  for (const shelf of row.shelves ?? []) {
    const list = await shelves.idOf(tx, shelf);
    if (!list || (onlyNew && !list.isNew)) continue;
    if (await tx.query.listItems.findFirst({ where: and(eq(listItems.listId, list.id), eq(listItems.workId, workId)) })) continue;
    if ((await tx.$count(listItems, eq(listItems.listId, list.id))) >= MAX_LIST_ITEMS) {
      row.warnings.push(`Not on the list “${shelf}”, which has reached ${MAX_LIST_ITEMS.toLocaleString("en")} books`);
      continue;
    }
    await addToList(tx, userId, list.id, workId);
    added.push(shelf);
  }
  return added;
}

async function applyRow(db: Db, userId: string, source: ImportSource, row: ImportRow, total: ImportReport, shelves: Shelves) {
  if (row.record.title.length > MAX_TITLE) throw new DomainError("invalid_input", "the title is too long");
  // Counted apart until the row is safely in: a row that fails halfway leaves nothing behind, in the numbers either.
  const report = { ...total, imported: 0, alreadyImported: 0, copiesAdded: 0, notesAdded: 0, statusesKept: 0, ratingsCorrected: 0 };
  let listed: string[] = [];
  await db.transaction(async (tx) => {
    const seen = await tx.query.importRecords.findFirst({
      where: and(eq(importRecords.userId, userId), eq(importRecords.source, source), eq(importRecords.externalId, row.externalId)),
    });
    if (seen) {
      report.alreadyImported++;
      // A clippings file grows over time: a book seen before can still bring new highlights.
      await addNotes(tx, userId, seen.workId, row, report);
      await correctRating(tx, userId, source, row, seen.workId, report);
      // Books on the reader's own shelves used to come in unseen; they turn up once their list is made.
      listed = await putOnShelfLists(tx, userId, shelves, row, seen.workId, true);
      return;
    }

    const { workId, editionId } = await upsertBook(
      tx,
      { ...row.record, authors: row.record.authors.slice(0, 20).map((a) => a.slice(0, MAX_AUTHOR)) },
      // Goodreads and StoryGraph books come from their catalogues; a Kindle also holds files only its owner knows about.
      { id: userId, typed: source === "kindle" },
    );

    const existingStatus = await tx.query.readingStatus.findFirst({
      where: and(eq(readingStatus.userId, userId), eq(readingStatus.workId, workId)),
    });
    const existingReads = await tx.query.readThroughs.findFirst({
      where: and(eq(readThroughs.userId, userId), eq(readThroughs.workId, workId)),
    });

    if (row.status && existingStatus && existingStatus.status !== row.status) {
      report.statusesKept++;
    } else if (row.status && !existingStatus) {
      await tx.insert(readingStatus).values({ userId, workId, status: row.status });
    }

    if (!existingReads && row.reads.length) {
      // The rating and review belong to the most recent read.
      const latestIdx = row.reads.reduce(
        (best, r, i) => ((r.finishedAt ?? "") > (row.reads[best]!.finishedAt ?? "") ? i : best),
        0,
      );
      await tx.insert(readThroughs).values(
        row.reads.map((r, i) => {
          const closed = r.outcome !== "in_progress";
          const startedAt = r.startedAt && r.finishedAt && r.startedAt > r.finishedAt ? null : r.startedAt;
          return {
            userId,
            workId,
            editionId,
            outcome: r.outcome,
            startedAt,
            finishedAt: r.finishedAt,
            rating: closed && i === latestIdx ? row.rating : null,
            review: i === latestIdx ? (row.review?.slice(0, MAX_REVIEW) ?? null) : null,
          };
        }),
      );
    }

    await addNotes(tx, userId, workId, row, report);

    if (row.ownedCopies > 0) {
      const ownsWork = await tx
        .select({ id: copies.id })
        .from(copies)
        .innerJoin(editions, eq(copies.editionId, editions.id))
        .where(and(eq(copies.userId, userId), eq(editions.workId, workId)))
        .limit(1);
      if (ownsWork.length === 0) {
        const [end] = await tx
          .select({ p: sql<number | null>`max(${copies.position})` })
          .from(copies)
          .where(and(eq(copies.userId, userId), isNull(copies.locationId)));
        for (let i = 0; i < row.ownedCopies; i++) {
          await tx.insert(copies).values({
            userId,
            editionId,
            format: row.ownedFormat,
            locationId: null,
            position: positionBetween((end?.p ?? 0) + i, null),
          });
          report.copiesAdded++;
        }
      }
    }

    listed = await putOnShelfLists(tx, userId, shelves, row, workId, false);
    await tx.insert(importRecords).values({ userId, source, externalId: row.externalId, workId });
    if (row.misreadRating != null) await tx.insert(importRecords).values({ userId, source, externalId: ratingDone(row), workId }).onConflictDoNothing();
    report.imported++;
  });
  for (const k of ["imported", "alreadyImported", "copiesAdded", "notesAdded", "statusesKept", "ratingsCorrected"] as const) total[k] += report[k];
  for (const shelf of listed) shelves.added(shelf);
}

/** Applies parsed rows one by one, so a single bad row never sinks the whole import. Safe to re-run. */
export async function applyImport(db: Db, userId: string, parsed: ParseResult): Promise<ImportReport> {
  const report: ImportReport = {
    source: parsed.source,
    imported: 0,
    alreadyImported: 0,
    copiesAdded: 0,
    notesAdded: 0,
    statusesKept: 0,
    ratingsCorrected: 0,
    lists: [],
    listsFull: false,
    failed: [],
    skipped: parsed.skipped,
    warnings: [],
  };
  const shelves = shelfLists(userId, parsed.source);
  for (const row of parsed.rows) {
    try {
      await applyRow(db, userId, parsed.source, row, report, shelves);
      for (const message of row.warnings) report.warnings.push({ line: row.line, title: row.record.title, message });
    } catch (e) {
      report.failed.push({ line: row.line, title: row.record.title, reason: e instanceof DomainError ? e.message : "this one didn't go in. Import the file again to retry it" });
      if (!(e instanceof DomainError)) console.error(`Import row ${row.line} failed`, e);
    }
  }
  report.lists = shelves.report();
  report.listsFull = shelves.full;
  return report;
}
