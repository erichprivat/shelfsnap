import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { magicLink } from "better-auth/plugins/magic-link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { canSignUp, INVITE_COOKIE, isAdmin } from "./access";
import { keepSeat, takeSeat } from "@/domain/invite-seats";
import { acceptInvite, personalInvite } from "@/domain/personal-invites";
import { PATH_HEADER, personalInviteFromPath, signInPath } from "@/lib/next-path";
import { MAX_PASSWORD, MIN_PASSWORD } from "@/lib/password";
import { isInvitePath } from "./invites";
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
function invitePath(ctx: HookContext) {
  const cookie = ctx?.getCookie?.(INVITE_COOKIE) ?? "";
  // Cookies set before personal links held a bare challenge code.
  const fromCookie = cookie.startsWith("/") ? cookie : `/join/${cookie}`;
  return [ctx?.query?.newUserCallbackURL, ctx?.query?.callbackURL, fromCookie].find(isInvitePath) ?? null;
}

const newUserId = () => crypto.randomUUID().replaceAll("-", "");

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "sqlite", schema }),
  socialProviders,
  // Readers can connect a Google or Apple account with a different address from the account page.
  // Unlinking every provider is fine: the email link always works.
  account: { accountLinking: { enabled: true, trustedProviders: ["google", "apple"], allowDifferentEmails: true, allowUnlinkingAll: true } },
  session: { expiresIn: 60 * 60 * 24 * 60, updateAge: 60 * 60 * 24 },
  trustedOrigins: process.env.BETTER_AUTH_URL ? [process.env.BETTER_AUTH_URL] : undefined,
  // A password is only ever added to an account by the reader who is signed in to it, so it can't be used to get past
  // the invite or to claim someone else's address. A forgotten one is replaced after signing in with an email link.
  emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: MIN_PASSWORD, maxPasswordLength: MAX_PASSWORD },
  // The forms go through their own actions, which limit how often each can be tried. Asking the API directly would get around that.
  disabledPaths: ["/sign-in/magic-link", "/sign-in/email", "/sign-up/email", "/change-password", "/verify-password", "/request-password-reset", "/reset-password"],
  databaseHooks: {
    user: {
      create: {
        // Decides for every way of signing in. An invited newcomer takes one of the link's seats before the account exists.
        before: async (u, ctx) => {
          if (canSignUp(u.email)) return;
          const id = newUserId();
          return (await takeSeat(db, invitePath(ctx), id, { unlimited: isAdmin })) ? { data: { ...u, id } } : false;
        },
        // Credits the reader whose link it was straight away, so the seat counts even if the newcomer never gets to the next page.
        after: async (u, ctx) => {
          try {
            const personal = await personalInvite(db, personalInviteFromPath(invitePath(ctx)));
            if (personal) await acceptInvite(db, u.id, personal);
            await keepSeat(db, u.id);
          } catch (e) {
            // The account is made and the link is used up: let them in. The invite page credits it again.
            console.error("crediting an invite failed", e);
          }
        },
      },
    },
  },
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

const readSession = async () => auth.api.getSession({ headers: await headers() });

/** Who is signed in. A busy database can fail one read, so it gets a second try before the page gives up. */
export const getSession = cache(async () => {
  try {
    return await readSession();
  } catch (e) {
    if (!(e instanceof Error) || e.message !== "Failed to get session") throw e;
    console.warn("session read failed, trying once more", e.cause ?? e);
    await new Promise((r) => setTimeout(r, 200));
    return readSession();
  }
});

/** The signed-in user, or a redirect to sign-in and back. Use at the top of every private page and action. */
export async function requireUser(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) redirect(signInPath((await headers()).get(PATH_HEADER)));
  return session.user;
}
