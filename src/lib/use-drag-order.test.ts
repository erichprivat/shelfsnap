import { expect, it } from "vitest";
import { moveTo } from "./use-drag-order";

it("moves one row and keeps the rest in order", () => {
  const ids = ["a", "b", "c", "d"];
  expect(moveTo(ids, "a", 2)).toEqual(["b", "c", "a", "d"]);
  expect(moveTo(ids, "d", 0)).toEqual(["d", "a", "b", "c"]);
  expect(moveTo(ids, "b", 1)).toEqual(ids);
  expect(moveTo(ids, "b", 99)).toEqual(["a", "c", "d", "b"]);
  expect(moveTo(ids, "b", -1)).toEqual(["b", "a", "c", "d"]);
});
