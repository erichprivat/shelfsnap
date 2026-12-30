import { describe, expect, it } from "vitest";
import { addTallies, snapTally, tallyText } from "./snap-tally";

describe("how a photo turned out", () => {
  it("counts what was recognised, and leaves out what isn't a book", () => {
    const t = snapTally(["matched", "confirmed", "duplicate", "ambiguous", "unmatched", "rejected"]);
    expect(t).toEqual({ books: 5, recognised: 3, owned: 1 });
    expect(tallyText(t)).toBe("3 of 5 books recognised. You may already have 1 of them");
  });

  it("reads well at the edges", () => {
    expect(tallyText(snapTally([]))).toBe("No books found");
    expect(tallyText(snapTally(["matched"]))).toBe("1 book found and recognised");
    expect(tallyText(snapTally(["unmatched"]))).toBe("0 of 1 book recognised");
    expect(tallyText(snapTally(["matched", "matched"]))).toBe("All 2 books recognised");
    expect(tallyText(snapTally(["duplicate", "duplicate"]))).toBe("All 2 books recognised. You may already have all of them");
  });

  it("adds photos up", () => {
    expect(addTallies([snapTally(["matched"]), snapTally(["unmatched", "duplicate"])])).toEqual({ books: 3, recognised: 2, owned: 1 });
  });
});
