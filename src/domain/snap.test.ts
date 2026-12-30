import { asc, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { copies, snapSessions, snapSpines } from "@/db/schema";
import { SpineReaderError, type DetectedSpine, type SpineReader } from "@/sources/spine-reader";
import { addBook, book, makeUser, testDb, type TestDb } from "@/test/db";
import { createManualBook, upsertBook, type BookRecord, type CatalogueSource } from "./catalogue";
import { addCopy } from "./copies";
import { createLocation } from "./locations";
import {
  addMissedBook,
  correctSpine,
  classify,
  commitSnap,
  confirmAllMatched,
  confirmSpine,
  createSnapSession,
  expireSnapPhotos,
  markNewDuplicates,
  needsRematch,
  NOT_A_SHELF,
  PHOTO_RETENTION_MS,
  processSnap,
  rejectSpine,
  rematchSnap,
  scoreCandidate,
  undoSpine,
  validateSnapUpload,
} from "./snap";

const spine = (text: string, title: string | null = null, author: string | null = null): DetectedSpine => ({ text, title, author, box: null });
const reader = (spines: DetectedSpine[] | Error): SpineReader => ({
  name: "fake",
  read: async () => {
    if (spines instanceof Error) throw spines;
    return { spines, isShelf: true, usage: null };
  },
});
const catalogue = (records: BookRecord[] = [], opts: { down?: boolean; fieldsOnly?: BookRecord[] } = {}): CatalogueSource => ({
  lookupIsbn: async () => null,
  search: async (q) => {
    if (opts.down) throw new Error("offline");
    const words = q.toLowerCase().split(/\s+/);
    return records.filter((r) => words.some((w) => w.length > 2 && r.title.toLowerCase().includes(w)));
  },
  searchByTitle: async (title) => {
    if (opts.down) throw new Error("offline");
    return (opts.fieldsOnly ?? []).filter((r) => r.title.toLowerCase() === title.toLowerCase());
  },
});
const image = new Uint8Array([1, 2, 3]);

let db: TestDb;
let me: string;
beforeEach(async () => {
  db = await testDb();
  me = await makeUser(db);
});

async function snap(spines: DetectedSpine[] | Error, records: BookRecord[] = [], locationId: string | null = null, opts = {}) {
  const session = await createSnapSession(db, me, { imagePath: "x.jpg", locationId });
  const result = await processSnap(db, reader(spines), catalogue(records, opts), me, session.id, image);
  const rows = await db.query.snapSpines.findMany({ where: eq(snapSpines.sessionId, session.id), orderBy: [asc(snapSpines.ordinal)] });
  return { session: result, rows };
}

describe("scoring", () => {
  it("scores an exact title and author highly", () => {
    expect(scoreCandidate(spine("PIRANESI SUSANNA CLARKE"), { title: "Piranesi", authors: ["Susanna Clarke"] })).toBeGreaterThan(0.95);
  });
  it("gives nothing when the title is missing, whatever the author", () => {
    expect(scoreCandidate(spine("SUSANNA CLARKE"), { title: "Jonathan Strange & Mr Norrell", authors: ["Susanna Clarke"] })).toBe(0);
  });
  it("leans on the author for one-word titles", () => {
    const right = scoreCandidate(spine("SULT KNUT HAMSUN"), { title: "Sult", authors: ["Knut Hamsun"] });
    const wrong = scoreCandidate(spine("SULT KNUT HAMSUN"), { title: "Sult", authors: ["Someone Else"] });
    expect(right).toBeGreaterThanOrEqual(0.8);
    expect(wrong).toBeLessThan(0.6);
  });
  it("classifies by confidence and margin", () => {
    expect(classify([], false)).toBe("unmatched");
    expect(classify([{ score: 0.3 }], false)).toBe("unmatched");
    expect(classify([{ score: 0.6 }], false)).toBe("ambiguous");
    expect(classify([{ score: 0.95 }, { score: 0.9 }], false)).toBe("ambiguous");
    expect(classify([{ score: 0.95 }, { score: 0.5 }], false)).toBe("matched");
    expect(classify([{ score: 0.95 }], true)).toBe("duplicate");
  });
});

describe("validateSnapUpload", () => {
  it("rejects empty, huge and non-image files", () => {
    expect(() => validateSnapUpload({ size: 0, type: "image/jpeg" })).toThrow();
    expect(() => validateSnapUpload({ size: 21 * 1024 * 1024, type: "image/jpeg" })).toThrow();
    expect(() => validateSnapUpload({ size: 10, type: "application/pdf" })).toThrow();
    expect(() => validateSnapUpload({ size: 10, type: "image/heic" })).not.toThrow();
  });
});

describe("processSnap", () => {
  it("sorts spines into matched, ambiguous and unmatched in shelf order", async () => {
    const { session, rows } = await snap(
      [spine("PIRANESI SUSANNA CLARKE", "Piranesi", "Susanna Clarke"), spine("THE REMAINS OF THE"), spine("~~~"), spine("WAR")],
      [book("Piranesi", "Susanna Clarke"), book("The Remains of the Day", "Kazuo Ishiguro"), book("War and Peace", "Leo Tolstoy"), book("The War of the Worlds", "H. G. Wells")],
    );
    expect(session.status).toBe("ready");
    expect(rows.map((r) => r.state)).toEqual(["matched", "ambiguous", "ambiguous"]);
    expect(rows[0]!.chosenEditionId).not.toBeNull();
    expect(rows[1]!.candidates.length).toBeGreaterThan(0);
  });

  it("prefers books already in the local catalogue without calling out", async () => {
    await addBook(db, "Stoner", "John Williams");
    const { rows } = await snap([spine("STONER JOHN WILLIAMS", "Stoner", "John Williams")], [], null, { down: true });
    expect(rows[0]!.state).toBe("matched");
  });

  it("flags books the user already owns as duplicates", async () => {
    const { editionId } = await addBook(db, "Stoner", "John Williams");
    await addCopy(db, me, { editionId });
    const { rows } = await snap([spine("STONER JOHN WILLIAMS", "Stoner", "John Williams")]);
    expect(rows[0]!.state).toBe("duplicate");
  });

  it("degrades to unmatched when the catalogue is down", async () => {
    const { session, rows } = await snap([spine("PIRANESI SUSANNA CLARKE")], [], null, { down: true });
    expect(session.status).toBe("ready");
    expect(rows[0]!.state).toBe("unmatched");
    expect(session.catalogueError).toBe(true);
  });

  it("doesn't match a scrap of two letters to a book called that, but still finds a two-letter title", async () => {
    const { rows } = await snap([spine("SS"), spine("KING IT", "It", "Stephen King")], [], null, { fieldsOnly: [book("SS", "Someone Else"), book("It", "Stephen King")] });
    expect(rows.map((r) => r.state)).toEqual(["unmatched", "matched"]);
  });

  it("records reader failures on the session with a friendly message", async () => {
    const { session } = await snap(new SpineReaderError("Try a closer shot."));
    expect(session).toMatchObject({ status: "failed", error: "Try a closer shot." });
    const { session: unknown } = await snap(new Error("boom"));
    expect(unknown.error).not.toContain("boom");
  });

  it("handles a photo with no books", async () => {
    const { session, rows } = await snap([]);
    expect(session.status).toBe("ready");
    expect(rows).toEqual([]);
  });

  it("can be retried after a failure without duplicating spines", async () => {
    const session = await createSnapSession(db, me, { imagePath: "x.jpg", locationId: null });
    await processSnap(db, reader(new SpineReaderError("x")), catalogue(), me, session.id, image);
    await processSnap(db, reader([spine("A BOOK")]), catalogue(), me, session.id, image);
    await processSnap(db, reader([spine("A BOOK"), spine("ANOTHER")]), catalogue(), me, session.id, image);
    expect(await db.$count(snapSpines, eq(snapSpines.sessionId, session.id))).toBe(1);
  });
});

describe("overlapping photos of one shelf", () => {
  const lanterns = () => [spine("LANTERNS OF BERGEN INGRID SOLHEIM", "Lanterns of Bergen", "Ingrid Solheim")];
  const records = () => [book("Lanterns of Bergen", "Ingrid Solheim")];
  const readEarlier = (id: string) => db.update(snapSessions).set({ createdAt: new Date(Date.now() - 60_000) }).where(eq(snapSessions.id, id));
  const stateOf = async (id: string) => (await db.query.snapSpines.findFirst({ where: eq(snapSpines.sessionId, id) }))!.state;

  it("turns a match into a duplicate once another photo has added the book", async () => {
    const first = await snap(lanterns(), records());
    const second = await snap(lanterns(), records());
    await confirmAllMatched(db, me, first.session.id);
    await commitSnap(db, me, first.session.id);
    expect(await markNewDuplicates(db, me, second.session.id)).toBe(1);
    expect(await stateOf(second.session.id)).toBe("duplicate");
    expect(await confirmAllMatched(db, me, second.session.id)).toBe(0);
  });

  it("skips a confirmed book that another photo added after this one was read", async () => {
    const first = await snap(lanterns(), records());
    const second = await snap(lanterns(), records());
    await readEarlier(second.session.id);
    await confirmAllMatched(db, me, first.session.id);
    await confirmAllMatched(db, me, second.session.id);
    await commitSnap(db, me, first.session.id);
    expect(await commitSnap(db, me, second.session.id)).toMatchObject({ added: 0, skipped: 1 });
    expect(await db.$count(copies)).toBe(1);
  });

  it("adds a second copy when the reader confirms a book they already owned when the photo was read", async () => {
    const first = await snap(lanterns(), records());
    await confirmAllMatched(db, me, first.session.id);
    await commitSnap(db, me, first.session.id);
    await db.update(copies).set({ createdAt: new Date(Date.now() - 120_000) });
    const second = await snap(lanterns(), records());
    await readEarlier(second.session.id);
    expect(await stateOf(second.session.id)).toBe("duplicate");
    await confirmSpine(db, me, second.rows[0]!.id);
    expect(await commitSnap(db, me, second.session.id)).toMatchObject({ added: 1, skipped: 0 });
    expect(await db.$count(copies)).toBe(2);
  });
});

describe("photo lifecycle", () => {
  const notAShelf: SpineReader = { name: "fake", read: async () => ({ spines: [], isShelf: false, usage: null }) };

  it("fails a photo that isn't a shelf and stops keeping it", async () => {
    const session = await createSnapSession(db, me, { imagePath: "cat.jpg", locationId: null });
    const result = await processSnap(db, notAShelf, catalogue(), me, session.id, image);
    expect(result).toMatchObject({ status: "failed", error: NOT_A_SHELF });
    expect(result.photoDeletedAt).toBeInstanceOf(Date);
    await expect(processSnap(db, reader([spine("A BOOK")]), catalogue(), me, session.id, image)).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("hands back the photo to delete on commit, once", async () => {
    const { session } = await snap([spine("A BOOK")]);
    expect(await commitSnap(db, me, session.id)).toEqual({ added: 0, skipped: 0, photo: "x.jpg" });
    expect((await db.query.snapSessions.findFirst({ where: eq(snapSessions.id, session.id) }))!.photoDeletedAt).toBeInstanceOf(Date);
    expect(await commitSnap(db, me, session.id)).toEqual({ added: 0, skipped: 0, photo: null });
  });

  it("expires photos of snaps left unreviewed past the retention window", async () => {
    const now = new Date("2026-11-08T12:00:00Z");
    const old = await createSnapSession(db, me, { imagePath: "old.jpg", locationId: null });
    const fresh = await createSnapSession(db, me, { imagePath: "fresh.jpg", locationId: null });
    const gone = await createSnapSession(db, me, { imagePath: "gone.jpg", locationId: null });
    const longAgo = new Date(now.getTime() - PHOTO_RETENTION_MS - 1);
    await db.update(snapSessions).set({ createdAt: longAgo }).where(eq(snapSessions.id, old.id));
    await db.update(snapSessions).set({ createdAt: longAgo, photoDeletedAt: longAgo }).where(eq(snapSessions.id, gone.id));
    await db.update(snapSessions).set({ createdAt: now }).where(eq(snapSessions.id, fresh.id));
    expect(await expireSnapPhotos(db, now)).toEqual(["old.jpg"]);
    expect(await expireSnapPhotos(db, now)).toEqual([]);
  });
});

describe("review and commit", () => {
  it("confirms matches in one tap and adds them in shelf order after existing books", async () => {
    const shelf = await createLocation(db, me, { name: "Shelf" });
    const existing = await addCopy(db, me, { editionId: (await addBook(db, "Already Here", "Someone")).editionId, locationId: shelf.id });
    const { session, rows } = await snap(
      [spine("STONER JOHN WILLIAMS", "Stoner", "John Williams"), spine("PIRANESI SUSANNA CLARKE", "Piranesi", "Susanna Clarke")],
      [book("Stoner", "John Williams"), book("Piranesi", "Susanna Clarke")],
      shelf.id,
    );
    expect(await confirmAllMatched(db, me, session.id)).toBe(2);
    expect(await commitSnap(db, me, session.id)).toMatchObject({ added: 2 });
    const onShelf = await db.query.copies.findMany({
      where: eq(copies.locationId, shelf.id),
      orderBy: [asc(copies.position)],
      with: { edition: true },
    });
    expect(onShelf.map((c) => c.edition.title)).toEqual(["Already Here", "Stoner", "Piranesi"]);
    expect(onShelf[0]!.id).toBe(existing.id);
    expect(rows).toHaveLength(2);
  });

  it("is idempotent and locks the session after commit", async () => {
    const { session, rows } = await snap([spine("STONER JOHN WILLIAMS", "Stoner", "John Williams")], [book("Stoner", "John Williams")]);
    await confirmAllMatched(db, me, session.id);
    await commitSnap(db, me, session.id);
    expect(await commitSnap(db, me, session.id)).toMatchObject({ added: 0 });
    await expect(rejectSpine(db, me, rows[0]!.id)).rejects.toMatchObject({ code: "conflict" });
    expect(await db.$count(copies)).toBe(1);
  });

  it("only adds confirmed spines; rejected and unresolved ones are skipped", async () => {
    const { session, rows } = await snap(
      [spine("STONER JOHN WILLIAMS", "Stoner", "John Williams"), spine("THE REMAINS OF THE"), spine("PIRANESI SUSANNA CLARKE", "Piranesi", "Susanna Clarke")],
      [book("Stoner", "John Williams"), book("The Remains of the Day", "Kazuo Ishiguro"), book("Piranesi", "Susanna Clarke")],
    );
    await rejectSpine(db, me, rows[0]!.id);
    await confirmAllMatched(db, me, session.id);
    expect(await commitSnap(db, me, session.id)).toMatchObject({ added: 1 });
  });

  it("lets the user pick a candidate for an ambiguous spine, and requires a pick", async () => {
    const { rows } = await snap([spine("THE REMAINS OF THE")], [book("The Remains of the Day", "Kazuo Ishiguro")]);
    const amb = rows[0]!;
    await expect(confirmSpine(db, me, amb.id)).rejects.toMatchObject({ code: "invalid_input" });
    await confirmSpine(db, me, amb.id, amb.candidates[0]!.editionId);
    await expect(confirmSpine(db, me, amb.id, "missing")).rejects.toMatchObject({ code: "not_found" });
  });

  it("keeps duplicates out of the one-tap confirm, but adds them when confirmed explicitly", async () => {
    const { editionId } = await addBook(db, "Stoner", "John Williams");
    await addCopy(db, me, { editionId });
    const { session, rows } = await snap([spine("STONER JOHN WILLIAMS", "Stoner", "John Williams")]);
    expect(await confirmAllMatched(db, me, session.id)).toBe(0);
    await confirmSpine(db, me, rows[0]!.id);
    expect(await commitSnap(db, me, session.id)).toMatchObject({ added: 1 });
    expect(await db.$count(copies)).toBe(2);
  });

  it("is private to the owner", async () => {
    const { session, rows } = await snap([spine("STONER JOHN WILLIAMS", "Stoner", "John Williams")], [book("Stoner", "John Williams")]);
    const other = await makeUser(db, "Other");
    await expect(confirmAllMatched(db, other, session.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(confirmSpine(db, other, rows[0]!.id)).rejects.toMatchObject({ code: "not_found" });
    await expect(commitSnap(db, other, session.id)).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("lessons from a real shelf photo", () => {
  it("accepts a co-author or translator anywhere in the author list", () => {
    const s = spine("Hans Werner Holzwarth Basquiat 40 TASCHEN", "Basquiat", "Hans Werner Holzwarth");
    expect(scoreCandidate(s, { title: "Basquiat", authors: ["Eleanor Nairne", "Hans Werner Holzwarth"] })).toBeGreaterThanOrEqual(0.8);
    const plague = spine("Albert Camus The Plague MODERN CLASSICS", "The Plague", "Albert Camus");
    expect(scoreCandidate(plague, { title: "The Plague", authors: ["Robin Buss", "Albert Camus"] })).toBeGreaterThanOrEqual(0.95);
  });
  it("reads only the main title of edition-flavoured records", () => {
    const s = spine("Basquiat Holzwarth", "Basquiat", "Hans Werner Holzwarth");
    expect(scoreCandidate(s, { title: "Basquiat - 40th Anniversary Edition", authors: ["Hans Werner Holzwarth"] })).toBeGreaterThanOrEqual(0.8);
  });
  it("doesn't let the byline match a volume titled after the author", () => {
    const s = spine("17212 Sternstunden der Menschheit Stefan Zweig Fischer", "Sternstunden der Menschheit", "Stefan Zweig");
    expect(scoreCandidate(s, { title: "Stefan Zweig", authors: ["Stefan Zweig"] })).toBe(0);
    expect(scoreCandidate(s, { title: "Sternstunden der Menschheit", authors: ["Stefan Zweig"] })).toBe(1);
  });
  it("falls back to a title + author search when free text finds nothing", async () => {
    const { rows } = await snap([spine("SHOW DON'T TELL CURTIS SITTENFELD", "Show Don't Tell", "Curtis Sittenfeld")], [], null, {
      fieldsOnly: [book("Show Don't Tell", "Curtis Sittenfeld")],
    });
    expect(rows[0]!.state).toBe("matched");
  });
});

describe("truncated and noisy spines", () => {
  it("never reaches confident from a fragment alone", () => {
    expect(scoreCandidate(spine("THE REMAINS OF THE"), { title: "The Remains of the Day", authors: ["Kazuo Ishiguro"] })).toBeLessThan(0.8);
    expect(scoreCandidate(spine("THE REMAINS OF THE"), { title: "The Remains of the Day", authors: ["Kazuo Ishiguro"] })).toBeGreaterThanOrEqual(0.45);
  });
  it("treats a contradicting author on the spine as evidence against", () => {
    expect(scoreCandidate(spine("SULT KNUT HAMSUN"), { title: "Sult", authors: ["Someone Else"] })).toBeLessThan(0.6);
  });
  it("still finds a book under publisher noise when the author is read", () => {
    expect(scoreCandidate(spine("PIRANESI SUSANNA CLARKE BLOOMSBURY", "Piranesi", "Susanna Clarke"), { title: "Piranesi", authors: ["Susanna Clarke"] })).toBeGreaterThanOrEqual(0.8);
  });
});

describe("manual correction and manual add", () => {
  const order = async (sessionId: string) =>
    (
      await db.query.snapSpines.findMany({ where: eq(snapSpines.sessionId, sessionId), orderBy: [asc(snapSpines.ordinal)], with: { chosenEdition: true } })
    ).map((s) => s.chosenEdition?.title ?? `?${s.rawText}`);

  it("corrects a confident match to a different book the user searched for", async () => {
    const { rows } = await snap([spine("STONER JOHN WILLIAMS", "Stoner", "John Williams")], [book("Stoner", "John Williams")]);
    const other = await addBook(db, "Augustus", "John Williams");
    await correctSpine(db, me, rows[0]!.id, { editionId: other.editionId });
    const fixed = await db.query.snapSpines.findFirst({ where: eq(snapSpines.id, rows[0]!.id) });
    expect(fixed).toMatchObject({ state: "confirmed", chosenEditionId: other.editionId });
  });

  it("creates a book the user types in when the catalogue has nothing", async () => {
    const { session, rows } = await snap([spine("ACHT BERGE PAOLO COGNETTI")]);
    expect(rows[0]!.state).toBe("unmatched");
    await correctSpine(db, me, rows[0]!.id, { title: "  Acht Berge ", author: "Paolo Cognetti" });
    expect(await commitSnap(db, me, session.id)).toMatchObject({ added: 1 });
    const work = await db.query.works.findFirst({ where: (t, { eq }) => eq(t.title, "Acht Berge") });
    expect(work?.authors).toEqual(["Paolo Cognetti"]);
  });

  it("rejects a typed-in book without a title or with a bad ISBN", async () => {
    const { rows } = await snap([spine("~~~ smudge")]);
    await expect(correctSpine(db, me, rows[0]!.id, { title: "  " })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(createManualBook(db, me, { title: "X", isbn: "123" })).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("inserts a missed book at the right place so the shelf order matches", async () => {
    const { session } = await snap(
      [spine("STONER JOHN WILLIAMS", "Stoner", "John Williams"), spine("PIRANESI SUSANNA CLARKE", "Piranesi", "Susanna Clarke")],
      [book("Stoner", "John Williams"), book("Piranesi", "Susanna Clarke")],
    );
    await addMissedBook(db, me, session.id, { title: "Sult", author: "Knut Hamsun" }, 0);
    await addMissedBook(db, me, session.id, { title: "Beloved", author: "Toni Morrison" }, null);
    await addMissedBook(db, me, session.id, { title: "Orlando", author: "Virginia Woolf" }, 3);
    expect(await order(session.id)).toEqual(["Beloved", "Stoner", "Sult", "Piranesi", "Orlando"]);

    const shelf = await createLocation(db, me, { name: "Shelf" });
    await db.update(snapSessions).set({ locationId: shelf.id }).where(eq(snapSessions.id, session.id));
    await confirmAllMatched(db, me, session.id);
    expect(await commitSnap(db, me, session.id)).toMatchObject({ added: 5 });
    const onShelf = await db.query.copies.findMany({ where: eq(copies.locationId, shelf.id), orderBy: [asc(copies.position)], with: { edition: true } });
    expect(onShelf.map((c) => c.edition.title)).toEqual(["Beloved", "Stoner", "Sult", "Piranesi", "Orlando"]);
  });

  it("works on a photo where nothing was found", async () => {
    const { session } = await snap([]);
    await addMissedBook(db, me, session.id, { title: "Sult", author: "Knut Hamsun" }, null);
    expect(await commitSnap(db, me, session.id)).toMatchObject({ added: 1 });
  });

  it("validates the position and locks after commit", async () => {
    const { session } = await snap([spine("STONER JOHN WILLIAMS", "Stoner", "John Williams")], [book("Stoner", "John Williams")]);
    await expect(addMissedBook(db, me, session.id, { title: "X" }, 5)).rejects.toMatchObject({ code: "invalid_input" });
    await expect(addMissedBook(db, me, session.id, { title: "X" }, -1)).rejects.toMatchObject({ code: "invalid_input" });
    await commitSnap(db, me, session.id);
    await expect(addMissedBook(db, me, session.id, { title: "X" }, null)).rejects.toMatchObject({ code: "conflict" });
  });

  it("is private to the owner", async () => {
    const { session, rows } = await snap([spine("STONER JOHN WILLIAMS", "Stoner", "John Williams")], [book("Stoner", "John Williams")]);
    const other = await makeUser(db, "Other");
    await expect(addMissedBook(db, other, session.id, { title: "X" }, null)).rejects.toMatchObject({ code: "not_found" });
    await expect(correctSpine(db, other, rows[0]!.id, { title: "X" })).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("matching again", () => {
  const mothwing = book("The Mothwing Atlas", "Ada Quill");
  const lantern = book("Lantern Harbour", "Bo Ferren");
  const spines = () => [spine("THE MOTHWING ATLAS QUILL", "The Mothwing Atlas", "Ada Quill"), spine("LANTERN HARBOUR FERREN", "Lantern Harbour", "Bo Ferren")];
  const rowsOf = (sessionId: string) => db.query.snapSpines.findMany({ where: eq(snapSpines.sessionId, sessionId), orderBy: [asc(snapSpines.ordinal)] });

  it("doesn't flag an outage when local books were enough", async () => {
    await upsertBook(db, mothwing);
    const { session, rows } = await snap([spines()[0]!], [], null, { down: true });
    expect(rows[0]!.state).toBe("matched");
    expect(session.catalogueError).toBe(false);
  });

  it("keeps what the reader made of each spine", async () => {
    const { rows } = await snap([spines()[0]!], [mothwing]);
    expect(rows[0]).toMatchObject({ title: "The Mothwing Atlas", author: "Ada Quill" });
  });

  it("matches spines from their stored text once the catalogue is back, without the photo", async () => {
    const { session } = await snap(spines(), [], null, { down: true });
    await db.update(snapSessions).set({ photoDeletedAt: new Date() }).where(eq(snapSessions.id, session.id));
    expect(await rematchSnap(db, catalogue([mothwing, lantern]), me, session.id)).toEqual({ matched: 2, unreachable: false });
    const rows = await rowsOf(session.id);
    expect(rows.map((r) => r.state)).toEqual(["matched", "matched"]);
    expect(rows.every((r) => r.chosenEditionId)).toBe(true);
    expect((await db.query.snapSessions.findFirst({ where: eq(snapSessions.id, session.id) }))!.catalogueError).toBe(false);
  });

  it("leaves spines the reader already decided on alone", async () => {
    const { session, rows } = await snap(spines(), [], null, { down: true });
    const manual = await createManualBook(db, me, { title: "The Mothwing Atlas (signed)", author: "Ada Quill" });
    await confirmSpine(db, me, rows[0]!.id, manual.editionId);
    await rejectSpine(db, me, rows[1]!.id);
    expect(await rematchSnap(db, catalogue([mothwing, lantern]), me, session.id)).toEqual({ matched: 0, unreachable: false });
    expect((await rowsOf(session.id)).map((r) => [r.state, r.chosenEditionId])).toEqual([["confirmed", manual.editionId], ["rejected", null]]);
  });

  it("falls back to the raw text for spines read before titles were kept", async () => {
    const { session, rows } = await snap([spines()[0]!], [], null, { down: true });
    await db.update(snapSpines).set({ title: null, author: null }).where(eq(snapSpines.id, rows[0]!.id));
    expect((await rematchSnap(db, catalogue([mothwing]), me, session.id)).matched).toBe(1);
  });

  it("says so when the catalogue is still down", async () => {
    const { session } = await snap([spines()[0]!], [], null, { down: true });
    expect(await rematchSnap(db, catalogue([], { down: true }), me, session.id)).toEqual({ matched: 0, unreachable: true });
  });

  it("refuses once the shelf is in the library", async () => {
    const { session } = await snap([spines()[0]!], [mothwing]);
    await confirmAllMatched(db, me, session.id);
    await commitSnap(db, me, session.id);
    await expect(rematchSnap(db, catalogue([mothwing]), me, session.id)).rejects.toThrow(/already/);
  });
});

describe("surname-only spines", () => {
  const atlas = { title: "Mothwing", authors: ["Ada Quill"] };

  it("counts a surname beside the title as the author", () => {
    const scored = [scoreCandidate(spine("MOTHWING QUILL"), atlas), scoreCandidate(spine("MOTHWING QUILL"), { title: "Mothwing", authors: ["Someone Else"] })];
    expect(scored[0]).toBeGreaterThanOrEqual(0.9);
    expect(classify(scored.map((score) => ({ score })), false)).toBe("matched");
  });

  it("doesn't count the surname when it's a word of the title", () => {
    // "Quill" is the title here; the other word on the spine isn't the author's name.
    expect(scoreCandidate(spine("QUILL MOTHWING"), { title: "Quill", authors: ["Ada Quill"] })).toBeLessThan(0.8);
  });

  it("matches a snap of surname-only spines without a click", async () => {
    const { rows } = await snap([spine("MOTHWING QUILL")], [book("Mothwing", "Ada Quill"), book("Mothwing", "Someone Else")]);
    expect(rows[0]!.state).toBe("matched");
  });
});

describe("matching again by itself", () => {
  it("is needed after an outage or for snaps matched before this was recorded, not otherwise", async () => {
    const ok = await snap([spine("MOTHWING QUILL")], [book("Mothwing", "Ada Quill")]);
    expect(ok.session.matchedAt).toBeInstanceOf(Date);
    expect(needsRematch(ok.session)).toBe(false);
    const down = await snap([spine("MOTHWING QUILL")], [], null, { down: true });
    expect(needsRematch(down.session)).toBe(true);
    expect(needsRematch({ ...ok.session, matchedAt: null })).toBe(true);
    expect(needsRematch({ ...ok.session, status: "committed", matchedAt: null })).toBe(false);
  });

  it("isn't needed again once matching ran with the catalogue up", async () => {
    const { session } = await snap([spine("MOTHWING QUILL")], [], null, { down: true });
    await db.update(snapSessions).set({ matchedAt: null }).where(eq(snapSessions.id, session.id));
    await rematchSnap(db, catalogue([book("Mothwing", "Ada Quill")]), me, session.id);
    expect(needsRematch((await db.query.snapSessions.findFirst({ where: eq(snapSessions.id, session.id) }))!)).toBe(false);
  });
});

describe("books of a series on one shelf", () => {
  const country = book("Night Ferry: Dream Country", "Ada Quill");
  const house = book("Night Ferry: The Doll House", "Ada Quill");
  it("picks the volume the spine names, and looks it up when only another one is known", async () => {
    await upsertBook(db, country);
    const { rows } = await snap([spine("NIGHT FERRY THE DOLL HOUSE QUILL", "Night Ferry: The Doll House", "Ada Quill")], [country, house]);
    expect(rows[0]!.state).toBe("matched");
    const e = await db.query.editions.findFirst({ where: (t, { eq }) => eq(t.id, rows[0]!.chosenEditionId!) });
    expect(e!.title).toBe("Night Ferry: The Doll House");
  });
  it("asks when the spine only says the name of the series", async () => {
    const { rows } = await snap([spine("NIGHT FERRY QUILL", "Night Ferry", "Ada Quill")], [country, house]);
    expect(rows[0]).toMatchObject({ state: "ambiguous" });
    expect(rows[0]!.candidates).toHaveLength(2);
  });
});

describe("decisions about spines", () => {
  const lantern = book("Lantern Harbour", "Bo Ferren");
  const lit = () => spine("LANTERN HARBOUR FERREN", "Lantern Harbour", "Bo Ferren");
  const stateOf = async (id: string) => (await db.query.snapSpines.findFirst({ where: eq(snapSpines.id, id) }))!;

  it("adds the second copy the reader asked for, even when another photo added the first", async () => {
    const first = await snap([lit()], [lantern]);
    const second = await snap([lit()], [lantern]);
    await db.update(snapSessions).set({ createdAt: new Date(Date.now() - 60_000) }).where(eq(snapSessions.id, second.session.id));
    await confirmAllMatched(db, me, first.session.id);
    await commitSnap(db, me, first.session.id);
    await markNewDuplicates(db, me, second.session.id);
    await confirmSpine(db, me, second.rows[0]!.id);
    expect(await commitSnap(db, me, second.session.id)).toMatchObject({ added: 1, skipped: 0 });
    expect(await db.$count(copies)).toBe(2);
  });

  it("shows a skipped book as not added", async () => {
    const first = await snap([lit()], [lantern]);
    const second = await snap([lit()], [lantern]);
    await db.update(snapSessions).set({ createdAt: new Date(Date.now() - 60_000) }).where(eq(snapSessions.id, second.session.id));
    await confirmAllMatched(db, me, first.session.id);
    await confirmAllMatched(db, me, second.session.id);
    await commitSnap(db, me, first.session.id);
    await commitSnap(db, me, second.session.id);
    expect((await stateOf(second.rows[0]!.id)).state).toBe("duplicate");
  });

  it("asks before adding the same book twice from one photo", async () => {
    const { session, rows } = await snap([lit(), lit()], [lantern]);
    expect(rows.map((x) => x.state)).toEqual(["matched", "duplicate"]);
    await confirmAllMatched(db, me, session.id);
    expect(await commitSnap(db, me, session.id)).toMatchObject({ added: 1 });
  });

  it("takes a skip back, for matches, unknown spines and books added by hand", async () => {
    const { session, rows } = await snap([lit(), spine("~ smudge")], [lantern]);
    await rejectSpine(db, me, rows[0]!.id);
    await undoSpine(db, me, rows[0]!.id);
    expect(await stateOf(rows[0]!.id)).toMatchObject({ state: "matched", chosenEditionId: rows[0]!.chosenEditionId });
    await rejectSpine(db, me, rows[1]!.id);
    await undoSpine(db, me, rows[1]!.id);
    expect((await stateOf(rows[1]!.id)).state).toBe("unmatched");
    const missed = await addMissedBook(db, me, session.id, { title: "Brick", author: "Bo Ferren" }, null);
    await rejectSpine(db, me, missed.id);
    await undoSpine(db, me, missed.id);
    expect(await stateOf(missed.id)).toMatchObject({ state: "matched", chosenEditionId: missed.chosenEditionId });
    await expect(undoSpine(db, await makeUser(db, "Other"), missed.id)).rejects.toMatchObject({ code: "not_found" });
  });

  it("keeps the ISBN of a book typed in during review", async () => {
    const { rows } = await snap([spine("~ smudge")]);
    await correctSpine(db, me, rows[0]!.id, { title: "Brick", author: "Bo Ferren", isbn: "9781590171998" });
    const { chosenEditionId } = await stateOf(rows[0]!.id);
    expect(await db.query.editions.findFirst({ where: (t, { eq }) => eq(t.id, chosenEditionId!) })).toMatchObject({ isbn13: "9781590171998", addedBy: me });
  });

  it("can't be pointed at a book another reader typed in", async () => {
    const { rows } = await snap([spine("~ smudge")]);
    const theirs = await createManualBook(db, await makeUser(db, "Other"), { title: "Diary" });
    await expect(confirmSpine(db, me, rows[0]!.id, theirs.editionId)).rejects.toMatchObject({ code: "not_found" });
  });

  it("keeps the first result when a photo is read twice at once", async () => {
    const session = await createSnapSession(db, me, { imagePath: "x.jpg", locationId: null });
    const slow: SpineReader = {
      name: "slow",
      read: async () => {
        await processSnap(db, reader([lit()]), catalogue([lantern]), me, session.id, image);
        return { spines: [lit(), lit()], isShelf: true, usage: null };
      },
    };
    await processSnap(db, slow, catalogue([lantern]), me, session.id, image);
    expect(await db.$count(snapSpines, eq(snapSpines.sessionId, session.id))).toBe(1);
  });
});
