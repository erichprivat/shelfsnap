import { describe, expect, it } from "vitest";
import { createLimiter, createPasswordLimit, createSignInLimit, LINKS_PER_ADDRESS, LINKS_PER_VISITOR, PASSWORDS_PER_ADDRESS, visitorIp } from "./sign-in-limit";

const MINUTE = 60_000;

describe("createLimiter", () => {
  it("lets a key try again once its oldest try leaves the window", () => {
    const l = createLimiter(2, 1000);
    l.add("a", 0);
    l.add("a", 400);
    expect(l.wait("a", 500)).toBe(500);
    expect(l.wait("b", 500)).toBe(0);
    expect(l.wait("a", 1000)).toBe(0);
  });
});

describe("sign-in links", () => {
  it("stops one address after a few links, then lets it ask again", () => {
    const ask = createSignInLimit();
    for (let i = 0; i < LINKS_PER_ADDRESS; i++) ask("a@example.test", "1.1.1.1", i);
    expect(() => ask("a@example.test", "2.2.2.2", 10)).toThrow(/15 minutes/);
    expect(() => ask("b@example.test", "1.1.1.1", 10)).not.toThrow();
    expect(() => ask("a@example.test", "1.1.1.1", 15 * MINUTE + 10)).not.toThrow();
  });

  it("stops one visitor working through many addresses", () => {
    const ask = createSignInLimit();
    for (let i = 0; i < LINKS_PER_VISITOR; i++) ask(`r${i}@example.test`, "1.1.1.1", i);
    expect(() => ask("new@example.test", "1.1.1.1", 100)).toThrow(/60 minutes/);
    expect(() => ask("new@example.test", "2.2.2.2", 100)).not.toThrow();
  });

  it("doesn't lump visitors without a known address together", () => {
    const ask = createSignInLimit();
    for (let i = 0; i <= LINKS_PER_VISITOR; i++) ask(`r${i}@example.test`, null, i);
  });
});

it("trusts Fly's header for the visitor's address first", () => {
  expect(visitorIp(new Headers({ "x-forwarded-for": "9.9.9.9, 8.8.8.8", "fly-client-ip": "1.1.1.1" }))).toBe("1.1.1.1");
  expect(visitorIp(new Headers({ "x-forwarded-for": "9.9.9.9, 8.8.8.8" }))).toBe("9.9.9.9");
  expect(visitorIp(new Headers())).toBeNull();
});

it("stops someone guessing one reader's password", () => {
  const attempt = createPasswordLimit();
  for (let i = 0; i < PASSWORDS_PER_ADDRESS; i++) attempt("a@example.test", null, i);
  expect(() => attempt("a@example.test", null, 100)).toThrow(/email link instead, or try again in 15 minutes/);
  expect(() => attempt("b@example.test", null, 100)).not.toThrow();
});
