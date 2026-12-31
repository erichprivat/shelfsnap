import { eq } from "drizzle-orm";
import { beforeEach, expect, it } from "vitest";
import { editions } from "@/db/schema";
import { book, makeUser, testDb, type TestDb } from "@/test/db";
import { upsertBook } from "./catalogue";
import { addCopy } from "./copies";
import { coverChoices, setCover, type CoverSources } from "./covers";

const WRONG = "https://covers.openlibrary.org/b/id/1-L.jpg";
const OTHER = "https://covers.openlibrary.org/b/id/2-L.jpg";
const GOOGLE = "https://books.google.com/books/content?id=x&zoom=1";
const RIGHT = `${GOOGLE}&fife=w600`;

let db: TestDb;
let me: string;
let workId: string;
let editionId: string;
const sources = (google: string | null | Error = GOOGLE, ol: string[] | Error = [WRONG, OTHER]): CoverSources => ({
  openLibrary: { workCovers: async () => { if (ol instanceof Error) throw ol; return ol; } },
  googleBooks: { lookup: async () => { if (google instanceof Error) throw google; return { description: null, pageCount: null, publisher: null, publishYear: null, isbn13: null, coverUrl: google }; } },
});

beforeEach(async () => {
  db = await testDb();
  me = await makeUser(db);
  ({ workId, editionId } = await upsertBook(db, book("The Mothwing Atlas", "Ada Quay", undefined, { openLibraryKey: "/works/OL1W", edition: { openLibraryKey: "/books/OL1M", coverUrl: WRONG } })));
});

it("offers the catalogues' other covers, not the one it has", async () => {
  await addCopy(db, me, { editionId });
  expect(await coverChoices(db, sources(), me, workId, editionId)).toEqual([RIGHT, OTHER]);
});

it("replaces the wrong cover on every edition that has it, and only there", async () => {
  await addCopy(db, me, { editionId });
  await db.insert(editions).values([{ id: "same", workId, title: "Atlas", coverUrl: WRONG }, { id: "own", workId, title: "Atlas", coverUrl: OTHER }]);
  await setCover(db, sources(), me, workId, editionId, RIGHT);
  const covers = Object.fromEntries((await db.query.editions.findMany({ where: eq(editions.workId, workId) })).map((e) => [e.id, e.coverUrl]));
  expect(covers).toEqual({ [editionId]: RIGHT, same: RIGHT, own: OTHER });
});

it("takes no picture from elsewhere, and no change from someone without the book", async () => {
  await expect(setCover(db, sources(), me, workId, editionId, RIGHT)).rejects.toThrow(/library first/);
  await addCopy(db, me, { editionId });
  await expect(setCover(db, sources(), me, workId, editionId, "https://evil.example/x.jpg")).rejects.toThrow(/isn't available/);
});

it("does with one catalogue when the other is down, and says so when there's nothing", async () => {
  await addCopy(db, me, { editionId });
  expect(await coverChoices(db, sources(new Error("down")), me, workId, editionId)).toEqual([OTHER]);
  await expect(coverChoices(db, sources(new Error("down"), []), me, workId, editionId)).rejects.toThrow(/aren't answering/);
  expect(await coverChoices(db, sources(null, []), me, workId, editionId)).toEqual([]);
});
