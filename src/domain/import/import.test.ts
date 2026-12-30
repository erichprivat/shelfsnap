import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { copies, importRecords, listItems, lists, readThroughs, works } from "@/db/schema";
import { addBook, makeUser, testDb, type TestDb } from "@/test/db";
import { exportLibraryCsv } from "../account";
import { addCopy } from "../copies";
import { libraryItems } from "../library";
import { createList, updateList } from "../lists";
import { createLocation } from "../locations";
import { setStatus, getStatus } from "../reading";
import { applyImport } from "./apply";
import { htmlToText, parseImportCsv, parseStoryGraphDates, toHalfStars } from "./parse";

const fixture = (name: string) => readFileSync(path.join(__dirname, "fixtures", name), "utf8");

describe("Goodreads decimal ratings", () => {
  it.each([["5", 10], ["5.0", 10], ["4.75", 10], ["4.25", 9], ["3.0", 6], ["2.5", 5], ["2.0", 4], ["0", null]])("reads %s stars", (raw, expected) => {
    const csv = `Book Id,Title,Author,My Rating,Exclusive Shelf\n1,Dune,Frank Herbert,${raw},read`;
    expect(parseImportCsv(csv).rows[0]!.rating).toBe(expected);
  });
});

describe("parseImportCsv", () => {
  it("rejects empty, unknown and BOM-only files", () => {
    expect(() => parseImportCsv("")).toThrow(/empty/);
    expect(() => parseImportCsv("﻿  \n")).toThrow(/empty/);
    expect(() => parseImportCsv("a,b,c\n1,2,3")).toThrow(/recognise/);
  });

  it("parses a Goodreads export with all its quirks", () => {
    const { source, rows, skipped } = parseImportCsv("﻿" + fixture("goodreads.csv").replace(/\n/g, "\r\n"));
    expect(source).toBe("goodreads");
    expect(skipped).toEqual([
      { line: 6, reason: "missing title" },
      { line: 8, reason: "duplicate of an earlier row" },
    ]);
    const [dune, piranesi, wind, kindle, weird] = rows;

    expect(dune!.record.edition?.isbn13).toBe("9780441172719");
    expect(dune!.record.firstPublishYear).toBe(1965);
    expect(dune!.status).toBe("read");
    expect(dune!.rating).toBe(10);
    expect(dune!.review).toBe("Spice!\n\nLoved it & will reread.");
    expect(dune!.notes).toEqual([]);
    expect(rows.find((r) => r.record.title === "Piranesi")!.notes).toEqual([{ body: "Gift from Mum", page: null, addedAt: null }]);
    expect(dune!.reads).toEqual([
      { outcome: "finished", startedAt: null, finishedAt: "2024-03-02" },
      { outcome: "finished", startedAt: null, finishedAt: null },
    ]);
    expect(dune!.ownedCopies).toBe(1);
    expect(dune!.ownedFormat).toBe("physical");

    expect(piranesi!.record.edition?.isbn13).toBeNull();
    expect(piranesi!.status).toBe("reading");
    expect(piranesi!.rating).toBeNull();
    expect(piranesi!.ownedCopies).toBe(1);

    expect(wind!.status).toBe("dnf");
    expect(wind!.reads[0]!.outcome).toBe("dnf");

    expect(kindle!.status).toBe("want_to_read");
    expect(kindle!.ownedFormat).toBe("ebook");
    expect(kindle!.ownedCopies).toBe(1);

    expect(weird!.status).toBeNull();
    expect(weird!.warnings[0]).toMatch(/On your shelf/);
  });

  it("parses a StoryGraph export", () => {
    const { source, rows } = parseImportCsv(fixture("storygraph.csv"));
    expect(source).toBe("storygraph");
    const [stoner, sult, middlemarch, overstory, badDates] = rows;

    expect(stoner!.rating).toBe(8);
    expect(stoner!.reads).toEqual([
      { outcome: "finished", startedAt: "2023-01-05", finishedAt: "2023-01-20" },
      { outcome: "finished", startedAt: "2024-02-01", finishedAt: "2024-02-20" },
    ]);
    expect(stoner!.ownedCopies).toBe(1);

    expect(sult!.externalId).toBe("sg-uid-123");
    expect(sult!.status).toBe("reading");
    expect(sult!.reads).toEqual([{ outcome: "in_progress", startedAt: "2024-03-01", finishedAt: null }]);

    expect(middlemarch!.status).toBe("dnf");
    expect(middlemarch!.ownedFormat).toBe("ebook");
    expect(middlemarch!.rating).toBe(3);
    expect(middlemarch!.reads).toEqual([{ outcome: "dnf", startedAt: null, finishedAt: "2024-04-01" }]);

    expect(overstory!.status).toBe("want_to_read");
    expect(overstory!.reads).toEqual([]);

    expect(badDates!.reads).toEqual([{ outcome: "finished", startedAt: null, finishedAt: "2024-03-01" }]);
  });

  it("rejects files over the row limit", () => {
    const header = "Title,Authors,Read Status\n";
    const body = Array.from({ length: 20_001 }, (_, i) => `Book ${i},A,to-read`).join("\n");
    expect(() => parseImportCsv(header + body)).toThrow(/more than/);
  });
});

it("toHalfStars rounds quarter stars and ignores zero", () => {
  expect(toHalfStars(3.75)).toBe(8);
  expect(toHalfStars(3.25)).toBe(7);
  expect(toHalfStars(0)).toBeNull();
  expect(toHalfStars(7)).toBe(10);
});

it("htmlToText keeps paragraphs and decodes entities", () => {
  expect(htmlToText("<p>One</p><p>Two &#39;quoted&#39;</p><b>x</b>")).toBe("One\n\nTwo 'quoted'x");
});

it("parseStoryGraphDates handles open and partial ranges", () => {
  expect(parseStoryGraphDates("2024/03/01-")).toEqual([{ startedAt: "2024-03-01", finishedAt: null }]);
  expect(parseStoryGraphDates("-2024/03/09")).toEqual([{ startedAt: null, finishedAt: "2024-03-09" }]);
  expect(parseStoryGraphDates("2024/03/09")).toEqual([{ startedAt: null, finishedAt: "2024-03-09" }]);
  expect(parseStoryGraphDates("")).toEqual([]);
});

describe("applyImport", () => {
  let db: TestDb;
  let me: string;
  beforeEach(async () => {
    db = await testDb();
    me = await makeUser(db);
  });

  it("imports everything and is idempotent on re-run", async () => {
    const parsed = parseImportCsv(fixture("goodreads.csv"));
    const first = await applyImport(db, me, parsed);
    expect(first).toMatchObject({ imported: 5, alreadyImported: 0, failed: [] });
    expect(first.copiesAdded).toBe(3);
    expect(first.warnings).toHaveLength(1);

    const counts = async () => ({ works: await db.$count(works), copies: await db.$count(copies), reads: await db.$count(readThroughs) });
    const before = await counts();
    const second = await applyImport(db, me, parsed);
    expect(second).toMatchObject({ imported: 0, alreadyImported: 5 });
    expect(await counts()).toEqual(before);
  });

  it("puts the rating and review on the latest read only", async () => {
    await applyImport(db, me, parseImportCsv(fixture("goodreads.csv")));
    const dune = await db.query.works.findFirst({ where: (t, { eq }) => eq(t.title, "Dune") });
    const reads = await db.query.readThroughs.findMany({ where: (t, { eq }) => eq(t.workId, dune!.id) });
    expect(reads.filter((r) => r.rating !== null)).toEqual([expect.objectContaining({ finishedAt: "2024-03-02", rating: 10 })]);
  });

  it("never overrides what the user already did in Readmoth", async () => {
    const { workId, editionId } = await addBook(db, "Dune", "Frank Herbert", "9780441172719");
    await setStatus(db, me, workId, "reading");
    await addCopy(db, me, { editionId });
    const report = await applyImport(db, me, parseImportCsv(fixture("goodreads.csv")));
    expect(report.statusesKept).toBe(1);
    expect(await getStatus(db, me, workId)).toBe("reading");
    const duneCopies = await db.query.copies.findMany({ where: (t, { eq }) => eq(t.editionId, editionId) });
    expect(duneCopies).toHaveLength(1);
    const duneReads = await db.query.readThroughs.findMany({ where: (t, { eq }) => eq(t.workId, workId) });
    expect(duneReads).toHaveLength(1);
  });

  it("merges a StoryGraph import on top of a Goodreads one by ISBN", async () => {
    await applyImport(db, me, parseImportCsv(fixture("goodreads.csv")));
    const report = await applyImport(db, me, parseImportCsv(fixture("storygraph.csv")));
    expect(report.imported).toBe(5);
    expect(await db.$count(works)).toBe(10);
  });

  it("keeps each user's import separate", async () => {
    const other = await makeUser(db, "Other");
    const parsed = parseImportCsv(fixture("storygraph.csv"));
    await applyImport(db, me, parsed);
    const theirs = await applyImport(db, other, parsed);
    expect(theirs.imported).toBe(5);
  });
});

describe("reading damaged files", () => {
  const head = "Book Id,Title,Author,My Rating,Exclusive Shelf\n";
  it("skips rows with the wrong number of columns and says so", () => {
    const { rows, skipped } = parseImportCsv(`${head}1,Lantern Harbour,Bo Ferren,4,read\n2,Lost, Comma,Bo Ferren,4,read\n3,Short\n4,Mothwing,Ada Quill,5,read`);
    expect(rows.map((x) => x.record.title)).toEqual(["Lantern Harbour", "Mothwing"]);
    expect(skipped.map((x) => x.line)).toEqual([3, 4]);
    expect(skipped[0]!.reason).toMatch(/more columns/);
    expect(skipped[1]!.reason).toMatch(/columns are missing/);
  });
  it("doesn't import a row whose quotation mark never closes", () => {
    const { rows, skipped } = parseImportCsv(`${head}1,Lantern Harbour,Bo Ferren,4,read\n2,"Mothwing,Ada Quill,5,read\n3,Brick,Bo Ferren,3,read`);
    expect(rows).toHaveLength(1);
    expect(skipped).toHaveLength(1);
  });
});

describe("importing on top of an earlier import", () => {
  let db: TestDb;
  let me: string;
  const csv = (rating: string, shelf = "read") => parseImportCsv(`Book Id,Title,Author,My Rating,Date Read,Exclusive Shelf\n7,Lantern Harbour,Bo Ferren,${rating},2024/03/02,${shelf}`);
  const reads = () => db.query.readThroughs.findMany();
  /** The state an import left before decimals were read properly. */
  const oldImport = async () => {
    await applyImport(db, me, csv("4.25"));
    await db.update(readThroughs).set({ rating: 10 });
    await db.delete(importRecords).where(eq(importRecords.externalId, "7#rating"));
  };
  beforeEach(async () => {
    db = await testDb();
    me = await makeUser(db);
  });

  it("puts a misread rating right, once", async () => {
    await oldImport();
    expect(await applyImport(db, me, csv("4.25"))).toMatchObject({ imported: 0, alreadyImported: 1, ratingsCorrected: 1 });
    expect((await reads())[0]!.rating).toBe(9);
    // Five stars after that is the reader's own opinion.
    await db.update(readThroughs).set({ rating: 10 });
    expect((await applyImport(db, me, csv("4.25"))).ratingsCorrected).toBe(0);
    expect((await reads())[0]!.rating).toBe(10);
  });

  it("leaves a rating or date the reader changed alone", async () => {
    await oldImport();
    await db.update(readThroughs).set({ rating: 6 });
    expect((await applyImport(db, me, csv("4.25"))).ratingsCorrected).toBe(0);
    expect((await reads())[0]!.rating).toBe(6);
    const other = await makeUser(db, "Other");
    me = other;
    await oldImport();
    await db.update(readThroughs).set({ finishedAt: "2024-05-05" }).where(eq(readThroughs.userId, other));
    expect((await applyImport(db, me, csv("4.25"))).ratingsCorrected).toBe(0);
  });

  it("doesn't touch a rating this version imported", async () => {
    await applyImport(db, me, csv("4.25"));
    await db.update(readThroughs).set({ rating: 10 });
    expect((await applyImport(db, me, csv("4.25"))).ratingsCorrected).toBe(0);
  });

  it("puts books from the reader's own shelves on a list", async () => {
    const report = await applyImport(db, me, csv("0", "summer-house"));
    expect(report.lists).toEqual([{ name: "summer house", books: 1 }]);
    expect(await db.query.listItems.findMany()).toHaveLength(1);
    await applyImport(db, me, csv("0", "summer-house"));
    expect(await db.query.lists.findMany()).toHaveLength(1);
    // Taken off the list by hand: it stays off.
    await db.delete(listItems);
    await applyImport(db, me, csv("0", "summer-house"));
    expect(await db.query.listItems.findMany()).toHaveLength(0);
  });

  it("counts only what really went in", async () => {
    const parsed = csv("4");
    parsed.rows[0]!.record.title = "x".repeat(400);
    expect(await applyImport(db, me, parsed)).toMatchObject({ imported: 0, failed: [{ reason: "the title is too long" }] });
    expect(await reads()).toEqual([]);
  });
});

describe("importing our own export", () => {
  it("gives titles that look like formulas back as they were", async () => {
    const db = await testDb();
    const me = await makeUser(db);
    for (const title of ["=1+1", "+1 Lamp", "-273 Degrees", "@home", "'Tis the Season"]) {
      const { workId } = await addBook(db, title, "Bo Ferren");
      await setStatus(db, me, workId, "read");
    }
    const csv = await exportLibraryCsv(db, me);
    expect(csv).toContain(`"'=1+1"`);
    expect(parseImportCsv(csv).rows.map((r) => r.record.title).sort()).toEqual(["'Tis the Season", "+1 Lamp", "-273 Degrees", "=1+1", "@home"].sort());
  });
});

describe("shelves from Goodreads and shelves at home", () => {
  let db: TestDb;
  let me: string;
  beforeEach(async () => {
    db = await testDb();
    me = await makeUser(db);
  });
  const HEAD = "Book Id,Title,Author,My Rating,Bookshelves,Exclusive Shelf";
  const load = (...rows: string[]) => applyImport(db, me, parseImportCsv([HEAD, ...rows].join("\n")));
  const myLists = async () => (await db.query.lists.findMany({ where: eq(lists.userId, me), with: { items: true } })).map((l) => [l.name, l.importedFrom, l.items.length]).sort();

  it("keeps every shelf of the reader's own, not the ones about reading or owning", async () => {
    const [row] = parseImportCsv(`${HEAD}\n1,Dune,Frank Herbert,0,"to-read, for-someone-else, owned, kindle, sea_stories",to-read`).rows;
    expect(row).toMatchObject({ status: "want_to_read", shelves: ["for-someone-else", "sea_stories"], ownedCopies: 1 });
  });

  it("never fills a list the reader made here, even one with the same name", async () => {
    const mine = await createList(db, me, { name: "Favorites" });
    const report = await load("1,Dune,Frank Herbert,5,favorites,read", '2,Emma,Jane Austen,4,"favorites, classics",read');
    expect(report.lists).toEqual([{ name: "favorites", books: 2 }, { name: "classics", books: 1 }]);
    expect(await myLists()).toEqual([["Favorites", null, 0], ["classics", "goodreads", 1], ["favorites", "goodreads", 2]]);
    expect(await db.$count(listItems, eq(listItems.listId, mine.id))).toBe(0);
  });

  it("finds its own list again after a rename, and doesn't put back what was taken off", async () => {
    await load("1,Dune,Frank Herbert,5,favorites,read");
    const [list] = await db.query.lists.findMany({ where: eq(lists.userId, me) });
    await updateList(db, me, list!.id, { name: "The best" });
    await db.delete(listItems);
    await load("1,Dune,Frank Herbert,5,favorites,read", "2,Emma,Jane Austen,4,favorites,read");
    expect(await myLists()).toEqual([["The best", "goodreads", 1]]);
  });

  it("leaves the shelves at home alone, and meets a book that already stands there", async () => {
    const room = await createLocation(db, me, { name: "Hallway" });
    const { editionId, workId } = await addBook(db, "Dune", "Frank Herbert");
    const copy = await addCopy(db, me, { editionId, locationId: room.id });
    const report = await load('1,"Dune (Dune, #1)",Frank Herbert,5,favorites,read', "2,Emma,Jane Austen,0,to-read,to-read");
    expect(report.copiesAdded).toBe(0);
    expect(await db.query.copies.findMany()).toMatchObject([{ id: copy.id, locationId: room.id }]);
    expect(await getStatus(db, me, workId)).toBe("read");
    const items = await libraryItems(db, me);
    expect(items.map((i) => [i.title, i.copies.length]).sort()).toEqual([["Dune", 1], ["Emma", 0]]);
  });
});
