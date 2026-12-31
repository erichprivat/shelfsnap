import { rm } from "node:fs/promises";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { session, user } from "@/db/schema";
import { makeUser } from "@/test/db";
import { db, migrateDb } from "@/db";
import { auth } from "./auth";
import { lastDevMagicLink } from "./email";
import { JUST_SIGNED_IN_MS, savePassword } from "./passwords";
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

describe("passwords", () => {
  const PASSWORD = "moths-like-lamps";
  const post = (path: string, body: object) => auth.handler(new Request(`http://localhost:3000/api/auth${path}`, { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: JSON.stringify(body) }));
  const signIn = (email: string, password: string) => auth.api.signInEmail({ body: { email, password }, headers: new Headers() });

  async function signedIn(id: string) {
    const email = `${id}@example.test`;
    await db.insert(user).values({ id, name: id, email, emailVerified: true });
    const res = await auth.handler(new Request(await linkFor(email, "/home")));
    const headers = new Headers({ cookie: res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") });
    return { email, headers, current: (await auth.api.getSession({ headers }))! };
  }

  it("work once the signed-in reader sets one, and not before", async () => {
    const { email, headers, current } = await signedIn("pw-new");
    await expect(signIn(email, PASSWORD)).rejects.toThrow(/Invalid email or password/);
    await expect(savePassword(current, { password: "short", currentPassword: "" }, headers)).rejects.toThrow(/at least 10/);
    await savePassword(current, { password: PASSWORD, currentPassword: "" }, headers);
    expect((await signIn(email, PASSWORD)).user.email).toBe(email);
    await expect(signIn(email, "moths-like-candles")).rejects.toThrow(/Invalid email or password/);
  });

  it("ask for the current one to change it, unless the reader just signed in, and sign out other devices", async () => {
    const { email, headers, current } = await signedIn("pw-change");
    await savePassword(current, { password: PASSWORD, currentPassword: "" }, headers);
    await signIn(email, PASSWORD);
    expect(await db.$count(session, eq(session.userId, "pw-change"))).toBe(2);
    const old = { ...current, session: { ...current.session, createdAt: new Date(Date.now() - JUST_SIGNED_IN_MS - 1000) } };
    await expect(savePassword(old, { password: "another-lamp", currentPassword: "wrong-one-here" }, headers)).rejects.toThrow(/isn't your current/);
    await savePassword(old, { password: "another-lamp", currentPassword: PASSWORD }, headers);
    expect(await db.$count(session, eq(session.userId, "pw-change"))).toBe(1);
    await savePassword(current, { password: "a-third-lamp", currentPassword: "" }, headers);
    expect((await signIn(email, "a-third-lamp")).user.email).toBe(email);
  });

  it("can't make an account, or be tried around the form's limit", async () => {
    await expect(auth.api.signUpEmail({ body: { email: "new@example.test", password: PASSWORD, name: "New" } })).rejects.toThrow();
    for (const path of ["/sign-in/email", "/sign-up/email", "/change-password", "/verify-password", "/request-password-reset", "/reset-password"]) expect((await post(path, { email: "new@example.test", password: PASSWORD, name: "New" })).status, path).toBe(404);
    expect(await db.query.user.findFirst({ where: eq(user.email, "new@example.test") })).toBeUndefined();
  });
});
