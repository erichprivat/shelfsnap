import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { copies } from "@/db/schema";
import { makeUser, testDb, type TestDb } from "@/test/db";
import { libraryItems } from "../library";
import { notesFor } from "../notes";
import { applyImport } from "./apply";
import { clippingDate, parseKindleClippings, splitTitleLine } from "./kindle";

const clippings = readFileSync(path.join(__dirname, "fixtures", "my-clippings.txt"), "utf8");

describe("Kindle clippings", () => {
  it("reads books, highlights and notes, and skips bookmarks and documents", () => {
    const { source, rows, skipped } = parseKindleClippings(clippings);
    expect(source).toBe("kindle");
    expect(rows.map((r) => [r.record.title, r.record.authors])).toEqual([
      ["Piranesi", ["Susanna Clarke"]],
      ["Dune (Dune Chronicles, #1)", ["Frank Herbert"]],
      ["Der Steppenwolf", ["Hermann Hesse"]],
    ]);
    const piranesi = rows[0]!;
    expect(piranesi).toMatchObject({ ownedCopies: 1, ownedFormat: "ebook", status: null });
    // The extended highlight replaced the shorter one; the bookmark is gone.
    expect(piranesi.notes.map((n) => [n.body, n.page])).toEqual([
      ["“The Beauty of the House is immeasurable; its Kindness infinite.”", 12],
      ["The statues as a memory palace?", 44],
    ]);
    expect(piranesi.notes[0]!.addedAt?.toISOString()).toBe("2023-04-03T21:04:30.000Z");
    expect(rows[1]!.notes[0]).toMatchObject({ body: "“Fear is the mind-killer.”", page: null });
    expect(rows[2]!.notes[0]).toMatchObject({ body: "“Nur für Verrückte.”", page: 7 });
    expect(skipped).toEqual([expect.objectContaining({ reason: expect.stringContaining("holiday-tickets.pdf") })]);
  });

  it("parses the title line and both date styles", () => {
    expect(splitTitleLine("Moby-Dick; or, The Whale (Herman Melville)")).toEqual({ title: "Moby-Dick; or, The Whale", authors: ["Herman Melville"] });
    expect(splitTitleLine("Good Omens (Pratchett, Terry; Gaiman, Neil)")).toEqual({ title: "Good Omens", authors: ["Terry Pratchett", "Neil Gaiman"] });
    expect(splitTitleLine("No author here")).toEqual({ title: "No author here", authors: [] });
    expect(clippingDate("Added on Friday, March 1, 2024 9:15:02 PM")?.toISOString()).toBe("2024-03-01T21:15:02.000Z");
    expect(clippingDate("Hinzugefügt am Sonntag, 5. Mai 2024")).toBeNull();
  });

  it("refuses files that aren't clippings", () => {
    expect(() => parseKindleClippings("")).toThrow(/empty/);
    expect(() => parseKindleClippings("Just some notes\nwith no separators")).toThrow(/My Clippings/);
  });
});

describe("Kindle import", () => {
  let db: TestDb;
  let me: string;
  beforeEach(async () => {
    db = await testDb();
    me = await makeUser(db);
  });

  it("adds ebooks with their highlights, and only new highlights on a second import", async () => {
    const report = await applyImport(db, me, parseKindleClippings(clippings));
    expect(report).toMatchObject({ source: "kindle", imported: 3, copiesAdded: 3, notesAdded: 4 });
    const items = await libraryItems(db, me);
    expect(items.flatMap((i) => i.copies.map((c) => c.format))).toEqual(["ebook", "ebook", "ebook"]);
    const piranesi = items.find((i) => i.title === "Piranesi")!;
    expect((await notesFor(db, me, piranesi.workId)).map((n) => n.page)).toEqual([44, 12]);

    const grown = clippings + "Piranesi (Clarke, Susanna)\n- Your Highlight on page 90 | Added on Monday, 1 May 2023 08:00:00\n\nThe House is valuable because it is the House.\n==========\n";
    const again = await applyImport(db, me, parseKindleClippings(grown));
    expect(again).toMatchObject({ imported: 0, alreadyImported: 3, copiesAdded: 0, notesAdded: 1 });
    expect(await notesFor(db, me, piranesi.workId)).toHaveLength(3);
    expect(await db.$count(copies)).toBe(3);
  });
});
