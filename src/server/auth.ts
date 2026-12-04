import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins/magic-link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { canSignUp, INVITE_COOKIE } from "./access";
import { invitePathAdmits, isInvitePath } from "./invites";
import { sendMagicLinkEmail } from "./email";

export { canSignUp, isAdmin } from "./access";

const socialProviders = {
  ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
    ? { google: { clientId: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET } }
    : {}),
  ...(process.env.APPLE_CLIENT_ID && process.env.APPLE_CLIENT_SECRET
    ? { apple: { clientId: process.env.APPLE_CLIENT_ID, clientSecret: process.env.APPLE_CLIENT_SECRET } }
    : {}),
};

export const enabledSocialProviders = Object.keys(socialProviders) as ("google" | "apple")[];

type HookContext = { query?: Record<string, unknown>; getCookie?: (name: string) => string | null | undefined } | null | undefined;

/**
 * A new account made from an invite (a friend's challenge, or a reader's personal link): the email
 * link carries it, social sign-in a cookie holding the invite path.
 */
async function viaInvite(ctx: HookContext) {
  const cookie = ctx?.getCookie?.(INVITE_COOKIE) ?? "";
  // Cookies set before personal links held a bare challenge code.
  const fromCookie = cookie.startsWith("/") ? cookie : `/join/${cookie}`;
  for (const path of [ctx?.query?.newUserCallbackURL, ctx?.query?.callbackURL, fromCookie]) {
    if (isInvitePath(path)) return invitePathAdmits(path);
  }
  return false;
}

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "sqlite", schema }),
  socialProviders,
  // Readers can connect a Google or Apple account with a different address from the account page.
  // Unlinking every provider is fine: the email link always works.
  account: { accountLinking: { enabled: true, trustedProviders: ["google", "apple"], allowDifferentEmails: true, allowUnlinkingAll: true } },
  session: { expiresIn: 60 * 60 * 24 * 60, updateAge: 60 * 60 * 24 },
  trustedOrigins: process.env.BETTER_AUTH_URL ? [process.env.BETTER_AUTH_URL] : undefined,
  // Backstop for every sign-in route; the magic-link form checks first so uninvited readers aren't emailed a dead link.
  databaseHooks: { user: { create: { before: async (u, ctx) => (canSignUp(u.email, await viaInvite(ctx)) ? undefined : false) } } },
  // Fly puts the visitor's address in Fly-Client-IP; without it, rate limits share one bucket for everyone.
  advanced: { ipAddress: { ipAddressHeaders: ["fly-client-ip", "x-forwarded-for"] } },
  plugins: [
    magicLink({
      expiresIn: 60 * 15,
      sendMagicLink: async ({ email, url }) => sendMagicLinkEmail(email, url),
    }),
    nextCookies(),
  ],
});

export type SessionUser = typeof auth.$Infer.Session.user;

export const getSession = cache(async () => auth.api.getSession({ headers: await headers() }));

/** The signed-in user, or a redirect to sign-in. Use at the top of every private page and action. */
export async function requireUser(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) redirect("/sign-in");
  return session.user;
}
