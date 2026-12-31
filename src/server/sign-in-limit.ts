import { conflict } from "@/domain/errors";

const MINUTE = 60_000;

/** Counts tries per key over a sliding window. Kept in memory: the app runs as one process. */
export function createLimiter(max: number, windowMs: number) {
  const tries = new Map<string, number[]>();
  const recent = (key: string, now: number) => (tries.get(key) ?? []).filter((t) => now - t < windowMs);
  return {
    /** Milliseconds until this key may try again; 0 when it may now. */
    wait(key: string, now: number) {
      const times = recent(key, now);
      return times.length < max ? 0 : times[times.length - max]! + windowMs - now;
    },
    add(key: string, now: number) {
      if (tries.size > 5000) for (const k of tries.keys()) if (recent(k, now).length === 0) tries.delete(k);
      tries.set(key, [...recent(key, now), now]);
    },
  };
}

export const LINKS_PER_ADDRESS = 5;
export const LINKS_PER_VISITOR = 30;

/**
 * How often sign-in links can be asked for: per email address, and per visitor so one can't work
 * through a list of addresses. Call it before looking at whether an account exists, so the answer
 * is the same either way.
 */
export function createSignInLimit() {
  const addresses = createLimiter(LINKS_PER_ADDRESS, 15 * MINUTE);
  const visitors = createLimiter(LINKS_PER_VISITOR, 60 * MINUTE);
  return (email: string, ip: string | null, now = Date.now()) => {
    const wait = Math.max(addresses.wait(email, now), ip ? visitors.wait(ip, now) : 0);
    if (wait > 0) {
      const minutes = Math.ceil(wait / MINUTE);
      throw conflict(`That's a lot of sign-in links. Use the newest one in your inbox, or ask again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`);
    }
    addresses.add(email, now);
    if (ip) visitors.add(ip, now);
  };
}

export const PASSWORDS_PER_ADDRESS = 10;
export const PASSWORDS_PER_VISITOR = 50;

/** How often a password can be tried, right or wrong. The email link keeps working for a reader someone else locks out. */
export function createPasswordLimit() {
  const addresses = createLimiter(PASSWORDS_PER_ADDRESS, 15 * MINUTE);
  const visitors = createLimiter(PASSWORDS_PER_VISITOR, 60 * MINUTE);
  return (email: string, ip: string | null, now = Date.now()) => {
    const wait = Math.max(addresses.wait(email, now), ip ? visitors.wait(ip, now) : 0);
    if (wait > 0) {
      const minutes = Math.ceil(wait / MINUTE);
      throw conflict(`That's a lot of tries. Use an email link instead, or try again in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.`);
    }
    addresses.add(email, now);
    if (ip) visitors.add(ip, now);
  };
}

const limitPassword = createPasswordLimit();
export const limitPasswordTries = (email: string, h: Headers) => limitPassword(email, visitorIp(h));

const limit = createSignInLimit();

/** The visitor's address: Fly sets the first header itself, so it can't be made up. */
export const visitorIp = (h: Headers) => h.get("fly-client-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;

/** Off while links are only logged (development without an email provider): there is no inbox to flood. */
export function limitSignInLinks(email: string, h: Headers) {
  if (process.env.NODE_ENV !== "production" && !process.env.RESEND_API_KEY) return;
  limit(email, visitorIp(h));
}
