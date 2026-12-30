import type { ChallengeKind } from "@/db/schema";

/** What client and server both need to know about a challenge's name and number. No database here. */
export const MAX_TITLE = 80;
export const MAX_TARGET = 1000;
/** Books in a reading list challenge, and letters in the description of a theme. */
export const MAX_LIST_BOOKS = 300;
export const MAX_THEME = 120;

/** The name a goal gets when the reader doesn't give one. It follows the number when that changes. */
export function goalTitle(kind: ChallengeKind, target: number, year: number | string) {
  if (kind === "shelf") return `Read your shelf: ${target} in ${year}`;
  return `Read ${target} ${target === 1 ? "book" : "books"} in ${year}`;
}

/** Words a description often opens with that lose their capital inside a title; "Japanese" and names keep theirs. */
const PLAIN_START = /^(anything|biographies|books|classics|comics|crime|essays|fantasy|fiction|horror|memoirs|mysteries|non-?fiction|novellas|novels|old|new|long|short|plays|poetry|romances?|science|stories|thrillers|travel)\b/i;

/** "Read 5 Japanese novels", cut to fit when the description runs long. */
export function customTitle(target: number, theme: string) {
  const t = theme.trim().replace(PLAIN_START, (w) => w.toLowerCase());
  return `Read ${target}${t ? ` ${t}` : ""}`.slice(0, MAX_TITLE).trim();
}
