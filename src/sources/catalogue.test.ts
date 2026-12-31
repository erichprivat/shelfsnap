import { describe, expect, it, vi } from "vitest";
import type { BookRecord, CatalogueSource } from "@/domain/catalogue";
import { parseIsbn } from "@/domain/isbn";
import { TwoCatalogues } from "./catalogue";

const isbn = parseIsbn("9781590171998")!;
const old: BookRecord = { title: "Harbour Lights", authors: ["Someone Else"] };
const wanted: BookRecord = { title: "Lantern Harbour", authors: ["Bo Ferren"] };
const down = () => Promise.reject(new Error("offline"));

function two(main: Partial<CatalogueSource>, google: { byIsbn?: () => Promise<BookRecord | null>; search?: () => Promise<BookRecord[]> } = {}) {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const fallback = { lookupIsbn: vi.fn(google.byIsbn ?? (async () => null)), search: vi.fn(google.search ?? (async () => [])) };
  return { fallback, both: new TwoCatalogues({ lookupIsbn: async () => null, search: async () => [], searchByTitle: async () => [], ...main }, fallback) };
}

describe("TwoCatalogues", () => {
  it("asks Google for an ISBN only when Open Library has no answer", async () => {
    const known = two({ lookupIsbn: async () => wanted });
    expect(await known.both.lookupIsbn(isbn)).toBe(wanted);
    expect(known.fallback.lookupIsbn).not.toHaveBeenCalled();
    expect(await two({}, { byIsbn: async () => wanted }).both.lookupIsbn(isbn)).toBe(wanted);
    expect(await two({ lookupIsbn: down }, { byIsbn: async () => wanted }).both.lookupIsbn(isbn)).toBe(wanted);
  });

  it("says a book doesn't exist only when both catalogues said so", async () => {
    expect(await two({}).both.lookupIsbn(isbn)).toBeNull();
    await expect(two({ lookupIsbn: down }).both.lookupIsbn(isbn)).rejects.toThrow("offline");
    await expect(two({}, { byIsbn: down }).both.lookupIsbn(isbn)).rejects.toThrow("offline");
  });

  it("puts Google's finds first when none of Open Library's fit", async () => {
    const google = { search: async () => [wanted, { title: "Notes", authors: ["Nobody"] }] };
    expect(await two({ search: async () => [old] }, google).both.search("lantern harbour ferren", 5)).toEqual([wanted, old]);
    const fits = two({ search: async () => [wanted] }, google);
    expect(await fits.both.search("lantern harbour", 5)).toEqual([wanted]);
    expect(fits.fallback.search).not.toHaveBeenCalled();
  });

  it("keeps Open Library's finds when Google is down, and reports Open Library being down", async () => {
    expect(await two({ search: async () => [old] }, { search: down }).both.search("lantern harbour", 5)).toEqual([old]);
    await expect(two({ search: down }).both.search("lantern harbour", 5)).rejects.toThrow("offline");
  });
});
