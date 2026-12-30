/**
 * What Claude knows about a book, looked up once per book and shared by every reader. Only facts about the
 * book itself: nothing about a reader, and nothing guessed about who an author is beyond where they're from.
 * No database here, so pages can use it too.
 */
export const FORMS = ["novel", "novella", "short stories", "poetry", "play", "graphic novel", "memoir", "biography", "essays", "other nonfiction"] as const;
export type Form = (typeof FORMS)[number];

/** Bingo squares the check answers directly. The rest follow from other facts, or are the reader's to judge. */
export const TRAITS = [
  "set-in-past", "set-in-future", "historical-fiction", "ancient-world", "war-time", "turn-of-century", "medieval",
  "island-setting", "cold-place", "desert-setting", "at-sea", "travel-writing", "small-town", "train-journey", "immigrant-story", "place-in-title",
  "poetry", "science-fiction", "fantasy", "crime", "thriller", "horror", "romance", "graphic-novel", "essays", "short-stories", "biography", "memoir",
  "history", "philosophy", "science", "nature-writing", "art-book", "music-book", "food-book", "play", "satire", "childrens-classic", "young-adult",
  "true-crime", "self-help", "business", "politics", "religion-myth", "name-title", "series-start", "debut", "under-30", "over-70", "banned",
  "prize-winner", "two-authors", "letters", "unreliable", "working-class", "elder-narrator", "child-narrator", "refugee-story", "multiple-narrators",
] as const;
export type Trait = (typeof TRAITS)[number];

/** Goes up when the questions change, so books are asked about again. */
export const CHECK_VERSION = 1;

export type BookCheck = {
  /** False when Claude doesn't recognise the book; then nothing else is filled in. */
  known: boolean;
  form: Form | null;
  /** Two-letter country codes. */
  authorCountries: string[];
  settings: string[];
  /** Two-letter code of the language it was written in. */
  originalLanguage: string | null;
  traits: string[];
  /** Plain lower-case words for what it's about. */
  topics: string[];
};

const set = (codes: string) => new Set(codes.split(" "));
export const REGIONS = {
  nordic: set("NO SE DK FI IS FO GL AX"),
  africa: set("DZ AO BJ BW BF BI CM CV CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW"),
  latinAmerica: set("AR BO BR CL CO CR CU DO EC SV GT HN MX NI PA PY PE PR UY VE"),
  southAmerica: set("AR BO BR CL CO EC GY PY PE SR UY VE GF"),
  asia: set("AF BD BT BN KH CN HK IN ID JP KZ KG LA MO MY MV MN MM NP KP KR PK PH SG LK TW TJ TH TL TM UZ VN"),
  middleEast: set("BH EG IR IQ IL JO KW LB OM PS QA SA SY TR AE YE"),
  oceania: set("AU NZ FJ PG WS TO VU SB KI FM MH NR PW TV"),
  easternEurope: set("AL BA BG BY CZ EE HR HU LT LV MD ME MK PL RO RS SI SK UA RU XK"),
  scandinavia: set("NO SE DK FI IS FO"),
} as const;

const LANGUAGES: Record<string, string> = {
  eng: "en", ger: "de", deu: "de", nor: "no", nob: "no", nno: "no", nb: "no", nn: "no", fre: "fr", fra: "fr", spa: "es", ita: "it", swe: "sv", dan: "da",
  dut: "nl", nld: "nl", por: "pt", rus: "ru", pol: "pl", fin: "fi", ice: "is", isl: "is", jpn: "ja", chi: "zh", zho: "zh", kor: "ko", ara: "ar", gre: "el", ell: "el",
  lat: "la", hun: "hu", cze: "cs", ces: "cs", tur: "tr", heb: "he", per: "fa", fas: "fa", rum: "ro", ron: "ro", ukr: "uk", cat: "ca", grc: "grc",
};
/** One code per language, whichever way a catalogue writes it. Null when it isn't one we know. */
export function languageCode(raw: string | null | undefined): string | null {
  const l = raw?.trim().toLowerCase();
  if (!l) return null;
  return LANGUAGES[l] ?? (Object.values(LANGUAGES).includes(l) ? l : null);
}

const COUNTRY = /^[A-Z]{2}$/;
export const countryCodes = (raw: unknown, max = 60): string[] =>
  Array.isArray(raw) ? [...new Set(raw.map((c) => String(c).trim().toUpperCase()).map((c) => (c === "UK" ? "GB" : c)).filter((c) => COUNTRY.test(c)))].slice(0, max) : [];
export const topicWords = (raw: unknown, max = 12): string[] =>
  Array.isArray(raw) ? [...new Set(raw.map((t) => String(t).trim().toLowerCase().slice(0, 40)).filter((t) => t.length > 1))].slice(0, max) : [];

/** Keeps only what makes sense, whatever came back. */
export function tidyCheck(raw: BookCheck): BookCheck {
  if (!raw.known) return { known: false, form: null, authorCountries: [], settings: [], originalLanguage: null, traits: [], topics: [] };
  return {
    known: true,
    form: FORMS.includes(raw.form as Form) ? raw.form : null,
    authorCountries: countryCodes(raw.authorCountries, 5),
    settings: countryCodes(raw.settings, 12),
    originalLanguage: languageCode(raw.originalLanguage),
    traits: [...new Set(raw.traits)].filter((t) => (TRAITS as readonly string[]).includes(t)),
    topics: topicWords(raw.topics),
  };
}
