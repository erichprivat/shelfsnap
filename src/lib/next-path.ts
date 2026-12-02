/** Where every session starts. */
export const HOME = "/home";

/**
 * Where to send someone after signing in. Only paths on this site count: anything that could
 * leave it ("//evil.example", "https://…", "/\\evil") falls back to Home.
 */
export function safeNext(raw: unknown, fallback = HOME): string {
  if (typeof raw !== "string" || raw.length > 300) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\") || /[\r\n]/.test(raw)) return fallback;
  return raw;
}
