import { describe, expect, it } from "vitest";
import { inviteCodeFromPath, safeNext } from "./next-path";

describe("safeNext", () => {
  it("keeps paths on this site", () => {
    expect(safeNext("/join/abc123")).toBe("/join/abc123");
    expect(safeNext("/challenges?x=1")).toBe("/challenges?x=1");
  });
  it("refuses anything that could leave it", () => {
    for (const bad of ["//evil.example", "https://evil.example", "/\\evil.example", "join", "", undefined, ["/a"], "/a\nb"]) {
      expect(safeNext(bad)).toBe("/home");
    }
  });
});

describe("inviteCodeFromPath", () => {
  it("finds the code in an invite path", () => {
    expect(inviteCodeFromPath("/join/AbC234xyz9")).toBe("abc234xyz9");
    expect(inviteCodeFromPath("/join/abc234xyz9/")).toBe("abc234xyz9");
  });
  it("ignores everything else", () => {
    for (const other of ["/home", "/join/", "/join/a/b", "/join/abc234xyz9?x=1", "/join/../admin", undefined, 3]) {
      expect(inviteCodeFromPath(other)).toBeNull();
    }
  });
});
