import { describe, expect, it } from "vitest";
import { BADGES } from "@/domain/badges";
import { creatureName, drawCreature } from "./creature";

describe("badge creatures", () => {
  it("has one of its own for every badge, more elaborate at each level", () => {
    expect(new Set(BADGES.map((b) => creatureName(b.id))).size).toBe(BADGES.length);
    for (const b of BADGES) {
      const [one, two, three] = [1, 2, 3].map((s) => drawCreature(b.id, s));
      expect(one).not.toMatch(/NaN|undefined/);
      expect(two!.length).toBeGreaterThan(one!.length);
      expect(three!.length).toBeGreaterThan(two!.length);
    }
  });
  it("gives nothing but its shape away before it's earned", () => {
    expect(new Set(drawCreature("nouveau", 0, { locked: true }).match(/fill="[^"]*"/g))).toEqual(new Set(['fill="var(--blank-tone)"']));
  });
});
