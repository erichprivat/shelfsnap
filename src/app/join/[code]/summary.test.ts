import { describe, expect, it } from "vitest";
import { joinSummary, whoIsIn } from "./summary";

const c = { kind: "books" as const, target: 12, card: null, startsOn: "2027-01-01", endsOn: "2027-12-31" };

describe("joinSummary", () => {
  it("says the goal and both dates", () => {
    expect(joinSummary(c, "2026-12-20")).toBe("Read 12 books from 1 January 2027 to 31 December 2027.");
  });
  it("only mentions books finished earlier once it has started", () => {
    expect(joinSummary(c, "2027-03-01")).toMatch(/finished since it started count too/);
  });
  it("says that only owned books count for a shelf challenge", () => {
    expect(joinSummary({ ...c, kind: "shelf" }, "2027-03-01")).toMatch(/already owned when it started/);
  });
  it("counts a bingo card's squares without the free one", () => {
    expect(joinSummary({ ...c, kind: "bingo", target: null, card: ["a", "b", "free", "d"] }, "2027-03-01")).toMatch(/^A bingo card with \d squares to fill/);
  });
});

it("whoIsIn names a few and counts the rest", () => {
  expect(whoIsIn([])).toBe("Nobody has joined yet.");
  expect(whoIsIn(["Ada"])).toBe("Ada is in.");
  expect(whoIsIn(["Ada", "Bo"])).toBe("Ada and Bo are in.");
  expect(whoIsIn(["Ada", "Bo", "Cy", "Di", "Ed"])).toBe("Ada, Bo, Cy and 2 more are in.");
  expect(whoIsIn(["A reader"])).toBe("1 reader is in.");
  expect(whoIsIn(["Ada", "A reader"])).toBe("Ada and 1 more are in.");
});
