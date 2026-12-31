import type { ReadingStatus } from "@/db/schema";

/**
 * The genres that carry colour in Readmoth. They only ever appear on things made from books:
 * spines, drawn covers, badges and readers' moths. `on` is the text colour that reads on `deep`.
 */
export const GENRES = {
  lit: { name: "Literary", deep: "#1d3fae", pale: "#b4cbff", on: "#ffffff" },
  fan: { name: "Fantasy", deep: "#0b7350", pale: "#a5efc0", on: "#ffffff" },
  sci: { name: "Science fiction", deep: "#5a2bd0", pale: "#d5bcff", on: "#ffffff" },
  cla: { name: "Classics", deep: "#e6a800", pale: "#fff0a8", on: "#0a0c0b" },
  his: { name: "History", deep: "#a01250", pale: "#ffb0cc", on: "#ffffff" },
  cri: { name: "Crime", deep: "#20262b", pale: "#ff8fb1", on: "#ffffff" },
  hor: { name: "Horror", deep: "#565800", pale: "#d3f03c", on: "#ffffff" },
  rom: { name: "Romance", deep: "#d62a74", pale: "#ffdcc8", on: "#ffffff" },
  poe: { name: "Poetry", deep: "#9a3cae", pale: "#c9f5e7", on: "#ffffff" },
  com: { name: "Comics", deep: "#1b93e6", pale: "#ffe14a", on: "#0a0c0b" },
  bio: { name: "Life stories", deep: "#8c4a1c", pale: "#ffc894", on: "#ffffff" },
  non: { name: "Non-fiction", deep: "#006f92", pale: "#a9ecf7", on: "#ffffff" },
} as const;
export type Genre = keyof typeof GENRES;

/** How much of a book is coloured in: unread books stay blank, the current one is part-filled, read ones are full. */
export type Fill = "blank" | "part" | "full";
export const fillOf = (status: ReadingStatus | null | undefined): Fill => (status === "read" ? "full" : status === "reading" || status === "paused" || status === "dnf" ? "part" : "blank");

const SCI = /\b(science[- ]fiction|sci-fi|dystopias?|dystopian|cyberpunk|space opera)\b/i;
const FANTASY = /\b(fantasy|magic|wizards|dragons)\b/i;
const CRIME = /\b(detective|mystery|crime|thrillers?|noir|murder|suspense|spy stories)\b/i;
/** "Comics & graphic novels, general" is left out: catalogues put it on prose too. */
const COMICS = /^(?!comics & graphic novels, general$).*\b(comics?|comic books?|graphic novels?|manga|bandes? dessinées?)\b/i;
const HORROR = /\b(horror|ghost stories|vampires?|haunted houses?)\b/i;
/** Books of poems. Books about poetry are filed under its history and criticism. */
const POETRY = /\b(poetry|poems|gedichte|lyrik|dikt)\b(?!.*\b(criticism|history)\b)/i;
/** Romance languages are not a love story. */
const ROMANCE = /\b(romance(?! (languages?|philology|literature))|love stories|liebesromane?)\b/i;
const LIFE = /\b(biograph(?:y|ies)|autobiograph(?:y|ies)|memoirs?|personal narratives|diaries|biografie)\b/i;
const FICTION = /\b(fiction|novels?|romane?|(?:short|detective and mystery|spy|ghost|horror|love|adventure) stories|fairy tales|drama)\b/i;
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
  ["gothic", "hor"],
  ["rococo", "rom"],
  ["impressionist", "poe"],
  ["popart", "com"],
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
  // Catalogues call many old novels love stories or ghost stories; those stay classics.
  const old = b.year !== null && b.year < CLASSIC_BEFORE;
  const guess = (): Genre => {
    if (has(COMICS) && !refused.has("com")) return "com";
    if (has(SCI) && !refused.has("sci")) return "sci";
    if (has(FANTASY) && !refused.has("fan")) return "fan";
    if (has(HORROR) && !refused.has("hor") && !old) return "hor";
    if (has(CRIME) && !refused.has("cri")) return fiction ? "cri" : "non";
    if (has(HISTORICAL)) return "his";
    if (has(POETRY) && !refused.has("poe")) return "poe";
    if (has(ROMANCE) && !refused.has("rom") && !old) return "rom";
    if (!fiction && has(LIFE)) return "bio";
    if (!fiction && has(FACT) && !refused.has("non")) return "non";
    if (!fiction && has(HISTORY)) return "his";
    if (b.subjects.length === 0) {
      if (/\bhistory of\b/i.test(b.title)) return "his";
      if (FACT_TITLE.test(b.title) && !refused.has("non")) return "non";
    }
    if (old && !refused.has("cla")) return "cla";
    return "lit";
  };
  return guess();
}
