import { describe, expect, it } from "vitest";
import { GENRES, genreOf, type Genre } from "@/lib/genre";
import { allotBands, BLANK_MOTH, drawMoth } from "@/lib/moth";
import { leadGenre, mothCaption, mothFrom } from "./moths";

const reads = (...genres: Genre[]) => genres.map((genre, i) => ({ genre, finishedOn: `2026-01-${String(i + 1).padStart(2, "0")}`, language: "eng" }));

describe("genreOf", () => {
  const book = (subjects: string[], year: number | null = 2001, title = "A book") => genreOf({ title, year, subjects });
  it("reads the catalogue's subjects", () => {
    expect(book(["Science fiction", "Fiction"])).toBe("sci");
    expect(book(["Fiction, fantasy, general"])).toBe("fan");
    expect(book(["Detective and mystery stories", "Fiction"])).toBe("cri");
    expect(book(["Historical fiction"])).toBe("his");
    expect(book(["History", "Germany"])).toBe("his");
    expect(book(["Psychology", "Thought and thinking"])).toBe("non");
  });
  it("tells the smaller genres apart", () => {
    expect(book(["Fiction, horror"])).toBe("hor");
    expect(book(["Ghost stories", "Fiction, fantasy, general"])).toBe("fan");
    expect(book(["Horror", "Detective and mystery stories"])).toBe("hor");
    expect(book(["Fiction, romance, contemporary", "Fiction"])).toBe("rom");
    expect(book(["American poetry"])).toBe("poe");
    expect(book(["Comic books, strips", "Science fiction"])).toBe("com");
    expect(book(["Biography", "Politicians", "History"])).toBe("bio");
  });
  it("is not fooled by subjects that only sound like them", () => {
    expect(book(["Romance languages", "Linguistics"])).toBe("lit");
    expect(book(["Poetry, history and criticism", "Essays"])).toBe("non");
    expect(book(["Love stories", "Fiction"], 1813)).toBe("cla");
    expect(book(["Ghost stories", "Fiction"], 1843)).toBe("cla");
    expect(book(["Comics & graphic novels, general", "German fiction"], 1960)).toBe("lit");
    expect(book(["Biography", "Fiction"])).toBe("lit");
  });
  it("lets the reader's tags settle the smaller genres too", () => {
    expect(genreOf({ title: "x", year: 2000, subjects: ["Fiction"] }, { gothic: true })).toBe("hor");
    expect(genreOf({ title: "x", year: 2000, subjects: ["Love stories", "Fiction"] }, { rococo: false })).toBe("lit");
  });
  it("does not match inside words", () => {
    expect(book(["Imagical realism", "Fiction"])).toBe("lit");
  });
  it("calls old fiction a classic, and falls back to literary", () => {
    expect(book([], 1866)).toBe("cla");
    expect(book([], null)).toBe("lit");
  });
  it("goes by the title only when nothing else is known", () => {
    expect(book([], 2016, "When Crack Was King: A People's History of a Misunderstood Era")).toBe("his");
    expect(book(["Fiction"], 2016, "A History of the World")).toBe("lit");
  });
  it("lets the reader's own tags win", () => {
    expect(genreOf({ title: "x", year: 2000, subjects: ["Fantasy"] }, { retro: true })).toBe("sci");
    expect(genreOf({ title: "x", year: 2000, subjects: ["Fantasy", "Fiction"] }, { nouveau: false })).toBe("lit");
  });
});

describe("a reader's moth", () => {
  it("keeps its wings until another genre is clearly ahead", () => {
    expect(leadGenre(reads("lit", "fan", "fan", "fan"))).toBe("lit");
    expect(leadGenre(reads("lit", "fan", "fan", "fan", "fan"))).toBe("fan");
    expect(leadGenre([])).toBeNull();
  });
  it("counts genres and languages", () => {
    const m = mothFrom("u1", [...reads("lit", "lit"), { genre: "sci", finishedOn: "2026-02-01", language: "ger" }]);
    expect(m).toMatchObject({ genres: { lit: 2, sci: 1 }, languages: 2, read: 3, lead: "lit" });
  });
  it("shares bands in proportion", () => {
    const bands = allotBands([["lit", 6], ["fan", 3]], 9);
    expect(bands.filter((b) => b === "lit")).toHaveLength(6);
  });
  it("draws the same moth every time, and a blank one before the first book", () => {
    const m = mothFrom("u1", reads("lit", "fan", "lit"));
    expect(drawMoth(m, "a")).toEqual(drawMoth(m, "a"));
    expect(drawMoth(BLANK_MOTH, "a").body).toContain("var(--blank)");
    expect(drawMoth(m, "a").body).not.toMatch(/NaN|undefined/);
  });
  it("fits its frame in every genre, at its largest", () => {
    for (const lead of Object.keys(GENRES) as Genre[]) {
      const { viewBox, body } = drawMoth({ genres: { [lead]: 300 }, lead, languages: 1, read: 300, seed: 5 }, "a");
      const [x, y, w, h] = viewBox.split(" ").map(Number) as [number, number, number, number];
      const outline = [...body.matchAll(/<clipPath[^>]*><path d="([^"]+)"/g)].map((m) => m[1]).join("");
      const points = [...outline.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])] as const);
      expect(points.length).toBeGreaterThan(20);
      expect(points.filter(([px, py]) => px > x + w || py < y || py > y + h), lead).toEqual([]);
    }
  });
  it("says what it is made of", () => {
    expect(mothCaption(BLANK_MOTH)).toMatch(/No books read yet/);
    expect(mothCaption(mothFrom("u1", reads("lit")))).toBe("1 book read.");
  });
});
