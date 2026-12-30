import type { ChallengeKind } from "@/db/schema";

/** What client and server both need to know about a challenge's name and number. No database here. */
export const MAX_TITLE = 80;
export const MAX_TARGET = 1000;

/** The name a goal gets when the reader doesn't give one. It follows the number when that changes. */
export function goalTitle(kind: ChallengeKind, target: number, year: number | string) {
  if (kind === "shelf") return `Read your shelf: ${target} in ${year}`;
  return `Read ${target} ${target === 1 ? "book" : "books"} in ${year}`;
}
