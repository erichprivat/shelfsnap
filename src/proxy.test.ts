import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.BETTER_AUTH_URL = "https://readmoth.test";
});
import { proxy } from "./proxy";

const ask = (url: string, headers: Record<string, string> = {}) => proxy(new NextRequest(url, { headers: { host: new URL(url).host, ...headers } }));
const passedOn = (res: Response) => res.headers.get("x-middleware-request-x-readmoth-path");

it("sends the platform's and www addresses to the real one", () => {
  for (const host of ["readmoth.fly.dev", "www.readmoth.test"]) {
    const res = ask(`https://${host}/i/abc?x=1`);
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toBe("https://readmoth.test/i/abc?x=1");
  }
  expect(ask("http://10.0.0.1/api/health").status).toBe(200);
});

it("tells a page its own address, whatever the visitor claims", () => {
  expect(passedOn(ask("https://readmoth.test/library?show=want", { "x-readmoth-path": "/elsewhere" }))).toBe("/library?show=want");
  expect(passedOn(ask("https://readmoth.test/api/export", { "x-readmoth-path": "/elsewhere" }))).toBeNull();
});
