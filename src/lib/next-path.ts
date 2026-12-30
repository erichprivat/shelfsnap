/** Where every session starts. */
export const HOME = "/home";

/** Carries the address of the page being asked for from the proxy to the page itself. */
export const PATH_HEADER = "x-readmoth-path";

/**
 * Where to send someone after signing in. Only paths on this site count: anything that could
 * leave it ("//evil.example", "https://…", "/\\evil") falls back to Home.
 */
export function safeNext(raw: unknown, fallback = HOME): string {
  if (typeof raw !== "string" || raw.length > 300) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\") || /[\r\n]/.test(raw)) return fallback;
  return raw;
}

/** The code in a personal invite path like "/i/k3f9x2ab". */
export function personalInviteFromPath(path: unknown): string | null {
  if (typeof path !== "string") return null;
  return /^\/i\/([a-z0-9]{6,16})\/?$/i.exec(path)?.[1]?.toLowerCase() ?? null;
}

/** The challenge code in an invite path like "/join/abc123", if that's where someone is headed. */
export function inviteCodeFromPath(path: unknown): string | null {
  if (typeof path !== "string") return null;
  return /^\/join\/([a-z0-9]{4,32})\/?$/i.exec(path)?.[1]?.toLowerCase() ?? null;
}

/** Where someone goes after joining a challenge by link: past their profile first, if they haven't named themselves. */
export function afterJoiningPath(challengeId: string, hasProfile: boolean) {
  const challenge = `/challenges/${challengeId}`;
  return hasProfile ? challenge : `/profile?next=${encodeURIComponent(challenge)}`;
}

/** Whether a path is a single challenge, like the one afterJoiningPath leads on to. */
export const isChallengePath = (path: string) => /^\/challenges\/(?!new$)[\w-]+$/.test(path);

/** The sign-in page, remembering where someone was headed. */
export function signInPath(next: unknown) {
  const to = safeNext(next);
  return to === HOME || to === "/" || to.startsWith("/sign-in") ? "/sign-in" : `/sign-in?next=${encodeURIComponent(to)}`;
}
