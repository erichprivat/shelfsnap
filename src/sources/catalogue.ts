import type { BookRecord, CatalogueSource } from "@/domain/catalogue";
import type { Isbn13 } from "@/domain/isbn";
import { tokenCoverage } from "@/domain/text";

type Fallback = {
  lookupIsbn(isbn: Isbn13): Promise<BookRecord | null>;
  search(query: string): Promise<BookRecord[]>;
};

const describe = (e: unknown) => (e instanceof Error ? e.message : e);

/** Whether a record has nearly every word searched for in its title and authors. */
const answers = (query: string, r: BookRecord) => tokenCoverage([r.title, r.subtitle, r.edition?.title, ...r.authors].filter(Boolean).join(" "), query) >= 0.8;

/** Open Library, then Google Books for what it doesn't have: mostly new books and European editions. */
export class TwoCatalogues implements CatalogueSource {
  constructor(
    private readonly main: CatalogueSource,
    private readonly fallback: Fallback,
  ) {}

  async lookupIsbn(isbn: Isbn13): Promise<BookRecord | null> {
    let found: BookRecord | null = null;
    let down: unknown = null;
    try {
      found = await this.main.lookupIsbn(isbn);
      // A bare edition record can lack its author; Google may know.
      if (found?.authors.length) return found;
    } catch (e) {
      down = e;
      console.error("ISBN lookup failed (Open Library):", describe(e));
    }
    try {
      const other = await this.fallback.lookupIsbn(isbn);
      if (other) return other;
    } catch (e) {
      down ??= e;
      console.error("ISBN lookup failed (Google Books):", describe(e));
    }
    // "No such book" is only true if both of them said so.
    if (!found && down) throw down;
    return found;
  }

  async search(query: string, limit: number): Promise<BookRecord[]> {
    return this.orFallback(query, await this.main.search(query, limit));
  }

  async searchByTitle(title: string, author: string | null, limit: number): Promise<BookRecord[]> {
    return this.orFallback([title, author].filter(Boolean).join(" "), await this.main.searchByTitle(title, author, limit));
  }

  /** Google's finds go first: they're only asked for when none of Open Library's fit. */
  private async orFallback(query: string, found: BookRecord[]): Promise<BookRecord[]> {
    if (found.some((r) => answers(query, r))) return found;
    try {
      return [...(await this.fallback.search(query)).filter((r) => answers(query, r)), ...found];
    } catch (e) {
      console.error("Search failed (Google Books):", describe(e));
      return found;
    }
  }
}
