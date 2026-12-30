import type { ReadingStatus } from "@/db/schema";

/**
 * The seven genres that carry colour in Readmoth. They only ever appear on things made from books:
 * spines, drawn covers, badges and readers' moths. `on` is the text colour that reads on `deep`.
 */
export const GENRES = {
  lit: { name: "Literary", deep: "#1d3fae", pale: "#b4cbff", on: "#ffffff" },
  fan: { name: "Fantasy", deep: "#0b7350", pale: "#a5efc0", on: "#ffffff" },
  sci: { name: "Science fiction", deep: "#5a2bd0", pale: "#d5bcff", on: "#ffffff" },
  cla: { name: "Classics", deep: "#e6a800", pale: "#fff0a8", on: "#0a0c0b" },
  his: { name: "History", deep: "#a01250", pale: "#ffb0cc", on: "#ffffff" },
  cri: { name: "Crime", deep: "#20262b", pale: "#ff8fb1", on: "#ffffff" },
  non: { name: "Non-fiction", deep: "#006f92", pale: "#a9ecf7", on: "#ffffff" },
} as const;
export type Genre = keyof typeof GENRES;

/** How much of a book is coloured in: unread books stay blank, the current one is part-filled, read ones are full. */
export type Fill = "blank" | "part" | "full";
export const fillOf = (status: ReadingStatus | null | undefined): Fill => (status === "read" ? "full" : status === "reading" || status === "paused" || status === "dnf" ? "part" : "blank");

const SCI = /\b(science[- ]fiction|sci-fi|dystopias?|dystopian|cyberpunk|space opera)\b/i;
const FANTASY = /\b(fantasy|magic|wizards|dragons)\b/i;
const CRIME = /\b(detective|mystery|crime|thrillers?|noir|murder|suspense|spy stories)\b/i;
const FICTION = /\b(fiction|novels?|romane?|(?:short|detective and mystery|spy|ghost|horror|love|adventure) stories|fairy tales|drama|poetry)\b/i;
const HISTORICAL = /\bhistorical (fiction|novel)|fiction, historical/i;
const HISTORY = /\b(history|civilization|geschichte)\b/i;
const FACT =
  /\b(biography|autobiography|memoirs?|essays?|philosophy|psychology|politics|political science|economics|business|management|leadership|travel|self-help|non-?fiction|sociology|religion|technology|design|cooking|cookery|physics|mathematics|biology|science)\b/i;
/** Only for books the catalogues know nothing about: titles that say plainly what they are. */
const FACT_TITLE = /\b(psychology|true story|how to|guide to|the science of|an introduction|making a difference|leadership|manifesto|way of being|memoir|essays)\b/i;

/** Books first published before this are classics unless they are clearly something else. */
const CLASSIC_BEFORE = 1930;

export type GenreFacts = { title: string; year: number | null; subjects: string[] };

/** The reader's own genre tags (badge ids) that settle a book's genre outright. */
const TAG_GENRE: [string, Genre][] = [
  ["retro", "sci"],
  ["nouveau", "fan"],
  ["noir", "cri"],
  ["constructivist", "cri"],
  ["neoclassical", "cla"],
  ["bauhaus", "non"],
  ["poster", "non"],
];

/** One genre per book, so a spine has one colour. The reader's own tags win over the catalogue. */
export function genreOf(b: GenreFacts, tags: Record<string, boolean> = {}): Genre {
  const tagged = TAG_GENRE.find(([id]) => tags[id] === true);
  if (tagged) return tagged[1];
  const refused = new Set(TAG_GENRE.filter(([id]) => tags[id] === false).map(([, g]) => g));
  const has = (re: RegExp) => b.subjects.some((s) => re.test(s));
  const fiction = has(FICTION);
  const guess = (): Genre => {
    if (has(SCI) && !refused.has("sci")) return "sci";
    if (has(FANTASY) && !refused.has("fan")) return "fan";
    if (has(CRIME) && !refused.has("cri")) return fiction ? "cri" : "non";
    if (has(HISTORICAL)) return "his";
    if (!fiction && has(FACT) && !refused.has("non")) return "non";
    if (!fiction && has(HISTORY)) return "his";
    if (b.subjects.length === 0) {
      if (/\bhistory of\b/i.test(b.title)) return "his";
      if (FACT_TITLE.test(b.title) && !refused.has("non")) return "non";
    }
    if (b.year !== null && b.year < CLASSIC_BEFORE && !refused.has("cla")) return "cla";
    return "lit";
  };
  return guess();
}
