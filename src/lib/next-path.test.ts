import { describe, expect, it } from "vitest";
import { afterJoiningPath, inviteCodeFromPath, isChallengePath, personalInviteFromPath, safeNext, signInPath } from "./next-path";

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

describe("personalInviteFromPath", () => {
  it("reads the code from a personal invite path", () => {
    expect(personalInviteFromPath("/i/K3F9X2AB")).toBe("k3f9x2ab");
    expect(personalInviteFromPath("/i/k3f9x2ab/")).toBe("k3f9x2ab");
  });
  it("ignores everything else", () => {
    for (const other of ["/i/", "/i/abc", "/join/k3f9x2ab", "/i/k3f9x2ab/x", "/i/k3f9x2ab?x=1", null]) {
      expect(personalInviteFromPath(other)).toBeNull();
    }
  });
});

describe("after joining a challenge by link", () => {
  it("goes by the profile only for readers without one", () => {
    expect(afterJoiningPath("abc-123", true)).toBe("/challenges/abc-123");
    const path = afterJoiningPath("abc-123", false);
    expect(path).toBe("/profile?next=%2Fchallenges%2Fabc-123");
    expect(isChallengePath(safeNext(new URL(path, "https://x.test").searchParams.get("next")))).toBe(true);
  });
  it("knows a challenge from other pages", () => {
    for (const other of ["/home", "/challenges", "/challenges/new", "/challenges/a/b"]) expect(isChallengePath(other)).toBe(false);
  });
});

describe("signInPath", () => {
  it("remembers where someone was headed", () => {
    expect(signInPath("/book/abc?tab=notes")).toBe("/sign-in?next=%2Fbook%2Fabc%3Ftab%3Dnotes");
  });
  it("leaves out Home, sign-in itself and addresses elsewhere", () => {
    for (const plain of ["/home", "/", "/sign-in/check-email", "https://evil.example", null]) expect(signInPath(plain)).toBe("/sign-in");
  });
});
