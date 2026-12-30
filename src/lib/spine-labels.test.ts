import { describe, expect, it } from "vitest";
import { labelRows } from "./spine-labels";

const shelf = (n: number, first: number[] = []) => Array.from({ length: n }, (_, i) => ({ id: String(i), first: first.includes(i), box: { x: i / n, y: 0.1, w: 1 / n, h: 0.8 } }));

describe("labelRows", () => {
  it("never lets two numbers overlap, even 45 on a phone", () => {
    const spines = shelf(45, [10, 11, 12]);
    const rows = labelRows(spines, 350);
    const at = spines.filter((s) => rows.get(s.id) !== null).map((s) => ({ x: (s.box.x + s.box.w / 2) * 350, y: rows.get(s.id)! }));
    for (const [i, a] of at.entries()) for (const b of at.slice(i + 1)) expect(Math.abs(a.x - b.x) >= 27 || Math.abs(a.y - b.y) >= 23).toBe(true);
    for (const id of ["10", "11", "12"]) expect(rows.get(id)).not.toBeNull();
  });
  it("keeps a roomy shelf in one row", () => {
    expect([...labelRows(shelf(8), 350).values()]).toEqual(Array(8).fill(0));
  });
});
