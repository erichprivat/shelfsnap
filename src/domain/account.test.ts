import { eq } from "drizzle-orm";
import Papa from "papaparse";
import { beforeEach, describe, expect, it } from "vitest";
import { bookNotes, copies, editions, feedback, locations, modelUsage, readThroughs, session, snapSessions, snapSpines, user, verification, works } from "@/db/schema";
import { addBook, book, makeUser, testDb, type TestDb } from "@/test/db";
import { deleteAccount, exportLibraryCsv } from "./account";
import { exportBackup } from "./account-backup";
import { createChallenge, joinByCode } from "./challenges";
import { befriend, blockReader } from "./friends";
import { handleIsFree, updateProfile } from "./profile";
import { upsertBook } from "./catalogue";
import { addCopy, lendCopy } from "./copies";
import { applyImport } from "./import/apply";
import { parseImportCsv } from "./import/parse";
import { libraryItems } from "./library";
import { addToList, createList } from "./lists";
import { submitFeedback } from "./feedback";
import { createLocation } from "./locations";
import { addNote, notesFor } from "./notes";
import { setStatus, updateReadThrough } from "./reading";
import { recordUsage } from "./usage";

let db: TestDb;
let me: string;
beforeEach(async () => {
  db = await testDb();
  me = await makeUser(db);
});

const rows = (csv: string) => Papa.parse<Record<string, string>>(csv, { header: true }).data;

async function shelvedLibrary() {
  const home = await createLocation(db, me, { name: "Home" });
  const shelf = await createLocation(db, me, { name: "Shelf 3", parentId: home.id });
  const dune = await upsertBook(db, book("Dune", "Frank Herbert", "9780441172719", { authors: ["Frank Herbert", "Brian Herbert"] }));
  const copy = await addCopy(db, me, { editionId: dune.editionId, locationId: shelf.id });
  await setStatus(db, me, dune.workId, "read", { date: "2024-03-02" });
  const rt = await db.query.readThroughs.findFirst({ where: eq(readThroughs.workId, dune.workId) });
  await updateReadThrough(db, me, rt!.id, { rating: 7, review: 'Spice, "worms" & politics,\nall at once.' });
  await lendCopy(db, me, copy.id, { to: "Ada", dueBack: "2099-01-01" });
  await addNote(db, me, dune.workId, { body: "Fear is the mind-killer.", page: 8 });
  await addNote(db, me, dune.workId, { body: "Lend to Ada next." });

  const wish = await addBook(db, "Piranesi", "Susanna Clarke");
  await setStatus(db, me, wish.workId, "want_to_read");
  const ebook = await addBook(db, "The Summer Book", "Tove Jansson");
  await addCopy(db, me, { editionId: ebook.editionId, format: "ebook" });
  return { dune, wish, ebook };
}

describe("exportLibraryCsv", () => {
  it("writes Goodreads columns with Readmoth extras at the end", async () => {
    await shelvedLibrary();
    const csv = await exportLibraryCsv(db, me);
    const [header] = csv.split("\n");
    expect(header.startsWith("Book Id,Title,Author,Additional Authors,ISBN13,My Rating")).toBe(true);
    expect(header.endsWith("Format,Location,Lent To,Due Back")).toBe(true);

    const dune = rows(csv).find((r) => r.Title === "Dune")!;
    expect(dune).toMatchObject({
      Author: "Frank Herbert",
      "Additional Authors": "Brian Herbert",
      ISBN13: "9780441172719",
      "My Rating": "4",
      "Date Read": "2024/03/02",
      "Exclusive Shelf": "read",
      "My Review": 'Spice, "worms" & politics,\nall at once.',
      "Private Notes": "p. 8: Fear is the mind-killer.\n\nLend to Ada next.",
      "Read Count": "1",
      "Owned Copies": "1",
      Bookshelves: "owned",
      Location: "Home › Shelf 3",
      "Lent To": "Ada",
      "Due Back": "2099-01-01",
    });
    expect(rows(csv).find((r) => r.Title === "Piranesi")).toMatchObject({ "Exclusive Shelf": "to-read", "Owned Copies": "0" });
    expect(rows(csv).find((r) => r.Title === "The Summer Book")).toMatchObject({ Bookshelves: "ebook", Format: "ebook", "Exclusive Shelf": "" });
  });

  it("re-imports into a fresh account as the same library", async () => {
    await shelvedLibrary();
    const csv = await exportLibraryCsv(db, me);
    const other = await makeUser(db, "Other");
    const report = await applyImport(db, other, parseImportCsv(csv));
    expect(report.imported).toBe(3);

    const summary = async (uid: string) =>
      (await libraryItems(db, uid))
        .map((i) => ({ title: i.title, status: i.status, formats: i.copies.map((c) => c.format).sort() }))
        .sort((a, b) => a.title.localeCompare(b.title));
    expect(await summary(other)).toEqual(await summary(me));
    const duneId = (await libraryItems(db, other)).find((i) => i.title === "Dune")!.workId;
    expect((await notesFor(db, other, duneId)).map((n) => n.body)).toEqual(["p. 8: Fear is the mind-killer.\n\nLend to Ada next."]);
  });

  it("still writes the header row for an empty library", async () => {
    expect(await exportLibraryCsv(db, me)).toMatch(/^Book Id,Title,.*,Due Back\n?$/);
  });

  it("only exports the requesting user's books", async () => {
    await shelvedLibrary();
    const other = await makeUser(db, "Other");
    const theirs = await addBook(db, "Not mine", "X");
    await addCopy(db, other, { editionId: theirs.editionId });
    expect(rows(await exportLibraryCsv(db, me)).map((r) => r.Title)).not.toContain("Not mine");
  });
});

describe("exportLibraryCsv in a spreadsheet", () => {
  it("doesn't let a title, note or shelf run as a formula", async () => {
    const b = await addBook(db, '=HYPERLINK("https://evil.example")', "@author");
    await setStatus(db, me, b.workId, "want_to_read");
    await addNote(db, me, b.workId, { body: "+1 for the ending" });
    const [row] = rows(await exportLibraryCsv(db, me));
    expect(row).toMatchObject({ Title: `'=HYPERLINK("https://evil.example")`, Author: "'@author", "Private Notes": "'+1 for the ending" });
  });

  it("finishes when rooms point at each other", async () => {
    await shelvedLibrary();
    const [a, b] = await db.query.locations.findMany();
    await db.update(locations).set({ parentId: b!.id }).where(eq(locations.id, a!.id));
    await db.update(locations).set({ parentId: a!.id }).where(eq(locations.id, b!.id));
    expect(rows(await exportLibraryCsv(db, me))).toHaveLength(3);
    expect((await exportBackup(db, me)).places).toHaveLength(2);
  });
});

describe("exportBackup", () => {
  it("holds what the CSV can't: half stars, shelves, loans, every read, notes, lists and challenges", async () => {
    const { dune, wish } = await shelvedLibrary();
    const list = await createList(db, me, { name: "Winter", description: "Short days" });
    await addToList(db, me, list.id, wish.workId, "A gift");
    await createChallenge(db, me, { kind: "books", title: "Ten books", startsOn: "2027-01-01", endsOn: "2027-12-31", target: 10 });
    const backup = JSON.parse(JSON.stringify(await exportBackup(db, me)));
    expect(backup.books.find((b: { id: string }) => b.id === dune.workId)).toMatchObject({
      title: "Dune",
      status: "read",
      copies: [{ format: "physical", place: ["Home", "Shelf 3"], edition: { isbn13: "9780441172719" }, loan: { to: "Ada", dueBack: "2099-01-01" } }],
      reads: [{ outcome: "finished", finishedOn: "2024-03-02", stars: 3.5, review: 'Spice, "worms" & politics,\nall at once.' }],
      notes: [{ text: "Fear is the mind-killer.", page: 8 }, { text: "Lend to Ada next." }],
    });
    expect(backup.lists).toMatchObject([{ name: "Winter", description: "Short days", books: [{ title: "Piranesi", note: "A gift" }] }]);
    expect(backup.challenges).toMatchObject([{ title: "Ten books", target: 10 }]);
    // On a list only, so it isn't one of their books; "Piranesi" is tracked, so it is.
    expect(backup.books).toHaveLength(3);
  });

  it("names friends without their address, and leaves out everyone else's books", async () => {
    const other = await makeUser(db, "Bo Ferren");
    await befriend(db, me, other);
    const theirs = await addBook(db, "Not mine", "X");
    await addCopy(db, other, { editionId: theirs.editionId });
    const text = JSON.stringify(await exportBackup(db, me));
    const email = (await db.query.user.findFirst({ where: eq(user.id, other) }))!.email;
    expect(text).toContain("Bo Ferren");
    expect(text).not.toContain(email);
    expect(text).not.toContain("Not mine");
  });
});

describe("deleteAccount", () => {
  it("hands shared challenges on, drops blocks and keeps the handle from anyone else", async () => {
    const other = await makeUser(db, "Bo Ferren");
    await updateProfile(db, me, { name: "Ada Quill", handle: "ada_old" });
    await updateProfile(db, me, { name: "Ada Quill", handle: "ada_new" });
    const dates = { startsOn: "2027-01-01", endsOn: "2027-12-31", target: 10, kind: "books" as const };
    const shared = await createChallenge(db, me, { ...dates, title: "Together" });
    await joinByCode(db, other, shared.joinCode);
    await blockReader(db, other, me);
    await db.transaction((tx) => deleteAccount(tx, me));
    expect((await db.query.challenges.findMany()).map((c) => [c.title, c.ownerId])).toEqual([["Together", other]]);
    expect(await db.query.blocks.findMany()).toEqual([]);
    expect(await handleIsFree(db, "ada_old", other)).toBe(false);
    expect(await handleIsFree(db, "ada_new", other)).toBe(false);
    expect((await db.query.pastHandles.findMany()).every((h) => h.userId === null)).toBe(true);
  });

  it("removes everything the user owns and nothing anyone else does", async () => {
    const { dune } = await shelvedLibrary();
    const list = await createList(db, me, { name: "Favourites" });
    await addToList(db, me, list.id, dune.workId);
    const [snap] = await db.insert(snapSessions).values({ userId: me, imagePath: `${me}/x.jpg`, status: "ready" }).returning();
    await db.insert(snapSpines).values({ sessionId: snap.id, ordinal: 0, rawText: "Dune", state: "matched" });
    await recordUsage(db, me, snap.id, { model: "claude-opus-5-5", inputTokens: 10, outputTokens: 5 });
    await submitFeedback(db, me, { message: "Love it" });
    const myEmail = (await db.query.user.findFirst({ where: eq(user.id, me) }))!.email;
    const expiry = new Date(Date.now() + 60_000);
    await db.insert(session).values({ id: "s1", userId: me, token: "t1", expiresAt: expiry });
    await db.insert(verification).values([
      { id: "v1", identifier: "tok-a", value: JSON.stringify({ email: myEmail }), expiresAt: expiry },
      // An address that would match if "_" or "%" were treated as wildcards.
      { id: "v2", identifier: "tok-b", value: JSON.stringify({ email: myEmail.replace(/^./, "%") }), expiresAt: expiry },
    ]);

    const other = await makeUser(db, "Other");
    const theirs = await addBook(db, "Theirs", "Y");
    await addCopy(db, other, { editionId: theirs.editionId });
    await createLocation(db, other, { name: "Their room" });

    await deleteAccount(db, me);

    expect(await db.query.user.findFirst({ where: eq(user.id, me) })).toBeUndefined();
    for (const [table, col] of [
      [copies, copies.userId],
      [locations, locations.userId],
      [readThroughs, readThroughs.userId],
      [bookNotes, bookNotes.userId],
      [snapSessions, snapSessions.userId],
      [modelUsage, modelUsage.userId],
      [session, session.userId],
      [feedback, feedback.userId],
    ] as const) {
      expect(await db.select().from(table).where(eq(col, me))).toHaveLength(0);
    }
    expect(await db.select().from(snapSpines)).toHaveLength(0);
    expect((await db.select().from(verification)).map((v) => v.id)).toEqual(["v2"]);
    expect(await db.query.lists.findMany()).toHaveLength(0);

    expect(await db.select().from(copies).where(eq(copies.userId, other))).toHaveLength(1);
    expect(await db.select().from(locations).where(eq(locations.userId, other))).toHaveLength(1);
    // The shared catalogue stays.
    expect(await db.query.works.findFirst({ where: eq(works.id, dune.workId) })).toBeDefined();
    expect(await db.query.editions.findFirst({ where: eq(editions.id, dune.editionId) })).toBeDefined();
  });

  it("does nothing for an unknown user", async () => {
    await expect(deleteAccount(db, "nobody")).resolves.toBeUndefined();
  });
});

it("takes the books a reader typed in along with the account, unless someone else has them", async () => {
  const other = await makeUser(db, "Friend");
  const typed = { id: me, typed: true };
  const secret = await upsertBook(db, book("My family history", "Somebody"), typed);
  const shared = await upsertBook(db, book("Village cookbook", "Somebody"), typed);
  await setStatus(db, me, secret.workId, "read");
  await setStatus(db, other, shared.workId, "want_to_read");
  await deleteAccount(db, me);
  expect(await db.query.works.findFirst({ where: eq(works.id, secret.workId) })).toBeUndefined();
  expect(await db.query.editions.findFirst({ where: eq(editions.workId, secret.workId) })).toBeUndefined();
  expect((await db.query.works.findFirst({ where: eq(works.id, shared.workId) }))!.addedBy).toBe(other);
  expect((await db.query.editions.findFirst({ where: eq(editions.workId, shared.workId) }))!.addedBy).toBe(other);
});
