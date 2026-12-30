import { beforeEach, describe, expect, it } from "vitest";
import { sameBooks } from "@/db/schema";
import { addBook, makeUser, testDb, type TestDb } from "@/test/db";
import { addCopy } from "./copies";
import { homeFor } from "./home";
import { filterLibrary, libraryItems, libraryStats } from "./library";
import { linkBooks, linksOf, ownedThroughLinks, unlinkBook } from "./library-links";
import { setStatus } from "./reading";

let db: TestDb;
let me: string;
beforeEach(async () => {
  db = await testDb();
  me = await makeUser(db);
});

describe("linking two of your books", () => {
  const pairOf = async () => {
    const english = await addBook(db, "Lantern Harbour", "Bo Ferren");
    const german = await addBook(db, "Laternenhafen", "Bo Ferren");
    await setStatus(db, me, english.workId, "want_to_read");
    await addCopy(db, me, { editionId: german.editionId });
    return { english: english.workId, german: german.workId };
  };
  const toBuy = async () => filterLibrary(await libraryItems(db, me), { ownership: "wishlist" }).map((i) => i.title);

  it("makes a copy of either count as owning it", async () => {
    const { english, german } = await pairOf();
    expect(await toBuy()).toEqual(["Lantern Harbour"]);
    await linkBooks(db, me, english, german);
    expect(await toBuy()).toEqual([]);
    const items = await libraryItems(db, me);
    expect(items.find((i) => i.workId === english)!.ownedAs).toMatchObject({ workId: german, title: "Laternenhafen" });
    expect(libraryStats(items, "2026-12-30").wishlist).toBe(0);
    expect((await homeFor(db, me, "2026-12-30")).counts.wishlist).toBe(0);
    expect([...(await ownedThroughLinks(db, me, [english]))]).toEqual([english]);
    await unlinkBook(db, me, german);
    expect(await toBuy()).toEqual(["Lantern Harbour"]);
  });

  it("links whole groups, and takes one book out without breaking the rest", async () => {
    const { english, german } = await pairOf();
    const norwegian = await addBook(db, "Lyktehavnen", "Bo Ferren");
    await setStatus(db, me, norwegian.workId, "read");
    await linkBooks(db, me, german, english);
    await linkBooks(db, me, english, norwegian.workId);
    await linkBooks(db, me, norwegian.workId, german);
    expect(await db.$count(sameBooks)).toBe(3);
    await unlinkBook(db, me, english);
    expect((await linksOf(db, me)).get(german)).toEqual([norwegian.workId]);
  });

  it("is only for the reader's own books, and only changes their library", async () => {
    const { english, german } = await pairOf();
    const stranger = await addBook(db, "Elsewhere", "Bo Ferren");
    await expect(linkBooks(db, me, english, stranger.workId)).rejects.toMatchObject({ code: "invalid_input" });
    await expect(linkBooks(db, me, english, english)).rejects.toMatchObject({ code: "invalid_input" });
    await linkBooks(db, me, english, german);
    expect((await linksOf(db, await makeUser(db, "Other"))).size).toBe(0);
  });
});
