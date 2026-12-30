import { rm } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { user } from "@/db/schema";
import { makeUser } from "@/test/db";
import { db, migrateDb } from "@/db";
import { auth } from "./auth";
import { lastDevMagicLink } from "./email";
import { inviteCodeOf, INVITES_PER_READER } from "@/domain/personal-invites";
import { signInPath } from "@/lib/next-path";

// The modules below read their settings as they load, and imports load before anything else in this
// file, so the settings are hoisted above them. Without this the test would open the real database.
// It is a file because an in-memory database has a single connection, and these sign in side by side.
const dir = vi.hoisted(() => {
  const made = process.getBuiltinModule("node:fs").mkdtempSync(`${process.getBuiltinModule("node:os").tmpdir()}/readmoth-auth-`);
  const env = {
    DATABASE_URL: `file:${made}/test.db`,
    BETTER_AUTH_URL: "http://localhost:3000",
    BETTER_AUTH_SECRET: "a-secret-only-for-this-test-0123456789",
    RESEND_API_KEY: "",
    SIGNUPS: "invite",
    INVITED_EMAILS: "",
    ADMIN_EMAILS: "",
  };
  Object.assign(process.env, env);
  return made;
});
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ set: () => {} }) }));

beforeAll(() => migrateDb(db));
afterAll(() => rm(dir, { recursive: true, force: true }));
beforeEach(() => vi.spyOn(console, "info").mockImplementation(() => {}));

async function linkFor(email: string, next: string) {
  await auth.api.signInMagicLink({ body: { email, callbackURL: next, newUserCallbackURL: next, errorCallbackURL: signInPath(next) }, headers: new Headers() });
  return lastDevMagicLink(email)!;
}
const open = async (url: string) => new URL((await auth.handler(new Request(url))).headers.get("location")!, "http://localhost:3000");

describe("invite-only sign-ups", () => {
  it("lets in no more than the link's seats when everyone opens their email at once", async () => {
    const host = await makeUser(db, "Host Reader");
    const next = `/i/${await inviteCodeOf(db, host)}`;
    const emails = Array.from({ length: INVITES_PER_READER + 4 }, (_, i) => `guest${i}@example.test`);
    const links = await Promise.all(emails.map((e) => linkFor(e, next)));
    const landed = await Promise.all(links.map(open));
    expect(landed.filter((u) => u.pathname === next)).toHaveLength(INVITES_PER_READER);
    const refused = landed.filter((u) => u.pathname === "/sign-in");
    expect(refused).toHaveLength(4);
    expect(refused[0]!.searchParams.get("next")).toBe(next);
    expect(refused[0]!.searchParams.get("error")).toBe("failed_to_create_user");
    expect(await db.$count(user, eq(user.invitedBy, host))).toBe(INVITES_PER_READER);
  });

  it("refuses strangers, and says so on the sign-in page", async () => {
    expect((await open(await linkFor("stranger@example.test", "/home"))).searchParams.get("error")).toBe("failed_to_create_user");
    expect(await db.query.user.findFirst({ where: eq(user.email, "stranger@example.test") })).toBeUndefined();
  });
});

it("sends a used link back to sign-in with the way onward kept", async () => {
  await db.insert(user).values({ id: "reader", name: "Reader", email: "reader@example.test", emailVerified: true });
  const link = await linkFor("reader@example.test", "/book/abc");
  expect((await open(link)).pathname).toBe("/book/abc");
  const again = await open(link);
  expect(again.pathname + again.search).toBe("/sign-in?next=%2Fbook%2Fabc&error=INVALID_TOKEN");
});

it("doesn't send links to anyone asking the API directly", async () => {
  const res = await auth.handler(new Request("http://localhost:3000/api/auth/sign-in/magic-link", { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: JSON.stringify({ email: "reader@example.test" }) }));
  expect(res.status).toBe(404);
});
