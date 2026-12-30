import { describe, expect, it } from "vitest";
import { removalText } from "./removal-text";

describe("what removing a place says", () => {
  it("tells a room's own books apart from the ones on its shelves", () => {
    expect(removalText({ copyCount: 3, children: [{ name: "Tall bookcase" }] }, null)).toBe(
      "3 books directly in it will be without a shelf. Tall bookcase will become a room of its own and keep its books.",
    );
  });
  it("says where a shelf's books go", () => {
    expect(removalText({ copyCount: 1, children: [] }, "Hall")).toBe("1 book on it will move to Hall.");
    expect(removalText({ copyCount: 0, children: [] }, "Hall")).toBe("It's empty.");
  });
});
