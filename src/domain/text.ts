/**
 * Lowercase, strip punctuation, collapse whitespace. Accents are folded on Latin
 * letters only (é → e); in other scripts marks are part of the letter (й ≠ и).
 */
export function normalizeText(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
    .normalize("NFC")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * How the reader's own search compares text: spellings of the same letter are one (ß = ss, ü = ue = u,
 * ø = o), and apostrophes don't split a word ("Finnegan's" = "finnegans").
 */
export function searchText(s: string): string {
  return normalizeText(s.replace(/(\p{L})['’ʼ`´](?=\p{L})/gu, "$1"))
    .replace(/ß/g, "ss")
    .replace(/[æä]|ae/g, "a")
    .replace(/[øö]|oe|œ/g, "o")
    .replace(/ue/g, "u")
    .replace(/å|aa/g, "a");
}

/** Every word of the query starts a word of the text: "read" finds "Reader" but not "Unread". */
export function matchesSearch(text: string, query: string): boolean {
  const q = searchText(query);
  if (!q) return true;
  const words = searchText(text).split(" ");
  return q.split(" ").every((t) => words.some((w) => w.startsWith(t)));
}

const SERIES_SUFFIX = /\s*\(([^()]*?),?\s*#\s*[\d.]+(?:-[\d.]+)?\)\s*$/;

/** "Dune (Dune Chronicles, #1)" → "Dune". */
export function stripSeries(title: string): string {
  return title.replace(SERIES_SUFFIX, "").trim();
}

/** The title without series, subtitle or edition note: "Basquiat - 40th Anniversary Edition" → "Basquiat". */
export function mainTitle(title: string): string {
  return stripSeries(title).split(/:|\s[-–—]\s/)[0]!.trim();
}

/** What follows the main title: "Sandman: Dream Country" → "Dream Country". Edition notes and "a novel" don't count. */
export function subtitleOf(title: string): string {
  const parts = stripSeries(title).split(/:|\s[-–—]\s/).slice(1).map((p) => p.trim());
  return parts.filter((p) => p && !EDITION_NOTE.test(p)).join(" ");
}

const EDITION_NOTE = /\b(edition|anniversary|unabridged|ausgabe|auflage|utgave|utgåve)\b|^(an?|ein|eine|en)?\s*(novel|novella|memoir|roman|erzählung)$/i;
const VOLUME = /\b(?:vol|volume|book|part|band|teil|tome|bind|bok|no|nr)\b\.?\s*\d|\d+$/i;
const numbersIn = (s: string) => (s.match(/\d+/g) ?? []).join(" ");

/**
 * Whether two titles name the same book. A subtitle may be missing on one side ("The Hobbit" is "The Hobbit: or
 * There and Back Again"), but two different ones after a shared name are two books of a series.
 */
export function isSameTitle(a: string, b: string): boolean {
  const bare = (s: string) => normalizeText(mainTitle(s)).replace(LEADING_ARTICLE, "");
  if (bare(a) !== bare(b)) return false;
  const [x, y] = [subtitleOf(a), subtitleOf(b)];
  if (!x || !y) return !VOLUME.test(x || y);
  if (normalizeText(x) === normalizeText(y)) return true;
  const [nx, ny] = [numbersIn(x), numbersIn(y)];
  if (nx && ny && nx !== ny) return false;
  return Math.max(tokenCoverage(x, y), tokenCoverage(y, x)) >= 0.8;
}

const LEADING_ARTICLE = /^(the|a|an|der|die|das|le|la|les|el|den|det|en|et) /;

export function workMatchKey(title: string, authors: string[]): string {
  const t = normalizeText(mainTitle(title)).replace(LEADING_ARTICLE, "");
  const surname = normalizeText(authors[0] ?? "").split(" ").at(-1) ?? "";
  return `${t}|${surname}`;
}

const STOPWORDS = new Set(["the", "a", "an", "of", "and", "by", "in", "to", "de", "og", "i", "på"]);

export function tokens(s: string): string[] {
  return normalizeText(s)
    .split(" ")
    .filter((t) => t.length > 0 && !STOPWORDS.has(t));
}

/**
 * How much of the candidate's tokens appear in the observed text (0..1).
 * Spine text often carries publisher names and series noise, so recall of the
 * candidate matters more than symmetry. Tolerates single-character OCR slips.
 */
export function tokenCoverage(observed: string, candidate: string): number {
  const cand = tokens(candidate);
  if (cand.length === 0) return 0;
  const obs = tokens(observed);
  if (obs.length === 0) return 0;
  const hits = cand.filter((c) => obs.some((o) => o === c || (c.length >= 5 && editDistance(o, c) <= 1)));
  return hits.length / cand.length;
}

export function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length]!;
}

/**
 * Whether a catalogue record is the book we asked for: our title nearly all there, the record's own title
 * mostly ours ("Study Guide to …" is not the book), and, when we know it, the author present.
 */
export function isSameBook(want: { title: string; author?: string | null }, record: { title: string; subtitle?: string | null; authors: string[] }) {
  const wanted = mainTitle(want.title);
  if (tokenCoverage([record.title, record.subtitle].filter(Boolean).join(" "), wanted) < 0.8) return false;
  if (tokenCoverage(wanted, mainTitle(record.title)) < 0.6) return false;
  // "Sandman: Dream Country" isn't "Sandman: The Doll's House".
  const [ours, theirs] = [subtitleOf(want.title), subtitleOf(record.title) || (record.subtitle ?? "")];
  if (ours && theirs && Math.max(tokenCoverage(ours, theirs), tokenCoverage(theirs, ours)) < 0.5) return false;
  if (!want.author) return true;
  return record.authors.some((a) => tokenCoverage(a, want.author!) >= 0.5 || tokenCoverage(want.author!, a) >= 0.5);
}
