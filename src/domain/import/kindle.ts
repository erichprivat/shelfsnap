import { DomainError } from "../errors";
import { normalizeText } from "../text";
import { MAX_IMPORT_BYTES } from "./parse";
import type { ImportedNote, ImportRow, ParseResult } from "./types";

/**
 * Kindle's "My Clippings.txt": every highlight, note and bookmark made on an e-reader, one entry per
 * clipping, separated by a row of equals signs:
 *
 *   Piranesi (Clarke, Susanna)
 *   - Your Highlight on page 12 | Location 180-182 | Added on Monday, 3 April 2023 21:04:11
 *
 *   The Beauty of the House is immeasurable.
 *   ==========
 *
 * Each book becomes an ebook copy; highlights and notes become notes on it. Bookmarks carry no text
 * and are skipped. Kindles in other languages word the second line differently, so it's matched loosely.
 */

const SEPARATOR = /^={5,}\s*$/m;
const BOOKMARK = /\b(bookmark|lesezeichen|signet|marcador|segnalibro|bokmerke|bokmärke|bogmærke|bladwijzer)\b/i;
const NOTE = /\b(note|notiz|nota|notitie|merknad|anteckning|notat)\b/i;
const HIGHLIGHT = /\b(highlight|markierung|surlignement|subrayado|evidenziazione|markering|markeringen|highlight)\b/i;
const PAGE = /\b(?:page|seite|página|pagina|side|sida|pag\.?)\s+(\d{1,5})\b/i;
const DOCUMENT = /\.(pdf|docx?|txt|mobi|azw3?|epub|html?)$/i;
const MAX_NOTES_PER_BOOK = 200;

const MONTHS: Record<string, number> = {
  january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6, august: 7, september: 8, october: 9, november: 10, december: 11,
};

/** "Added on Monday, 3 April 2023 21:04:11" or "Added on Monday, April 3, 2023 9:04:11 PM". English only; other languages get no date. */
export function clippingDate(meta: string): Date | null {
  const m = meta.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})|([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})/);
  if (!m) return null;
  const [day, month, year] = m[1] ? [m[1], m[2]!, m[3]!] : [m[5]!, m[4]!, m[6]!];
  const mi = MONTHS[month.toLowerCase()];
  if (mi === undefined) return null;
  const time = meta.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i);
  let h = time ? Number(time[1]) : 12;
  if (time?.[4]) h = (h % 12) + (time[4].toUpperCase() === "PM" ? 12 : 0);
  const d = new Date(Date.UTC(Number(year), mi, Number(day), h, time ? Number(time[2]) : 0, time?.[3] ? Number(time[3]) : 0));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "Piranesi (Clarke, Susanna)" → title and authors. The author is the last bracketed group. */
export function splitTitleLine(line: string): { title: string; authors: string[] } {
  const clean = line.replace(/^﻿/, "").trim();
  const m = clean.match(/^(.*)\(([^()]*)\)\s*$/);
  if (!m || !m[1]!.trim()) return { title: clean, authors: [] };
  const authors = m[2]!
    .split(/;|&| and /)
    .map((a) => a.trim())
    .filter((a) => a && !/^unknown$/i.test(a))
    // "Clarke, Susanna" → "Susanna Clarke"; leave names with more commas alone.
    .map((a) => (a.split(",").length === 2 ? a.split(",").reverse().map((p) => p.trim()).join(" ") : a));
  return { title: m[1]!.trim(), authors };
}

export function parseKindleClippings(text: string): ParseResult {
  if (text.length > MAX_IMPORT_BYTES) throw new DomainError("unsupported_file", "That file is too large (15 MB max)");
  const clean = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  if (!clean.trim()) throw new DomainError("unsupported_file", "That file is empty");
  if (!SEPARATOR.test(clean)) {
    throw new DomainError("unsupported_file", "That doesn't look like Kindle's My Clippings.txt. Connect your Kindle by USB and find it in the documents folder.");
  }

  type Book = { title: string; authors: string[]; line: number; notes: ImportedNote[]; seen: Set<string> };
  const books = new Map<string, Book>();
  const skipped: ParseResult["skipped"] = [];
  let line = 1;
  for (const entry of clean.split(SEPARATOR)) {
    const start = line;
    line += entry.split("\n").length;
    const lines = entry.split("\n").map((l) => l.trim());
    while (lines.length && !lines[0]) lines.shift();
    if (lines.length < 2) continue;
    const [titleLine, meta, ...rest] = lines as [string, string, ...string[]];
    if (BOOKMARK.test(meta)) continue;
    const body = rest.join("\n").trim();
    if (!body) continue;

    const { title, authors } = splitTitleLine(titleLine);
    if (DOCUMENT.test(title) || (authors.length === 0 && /^[\w-]+$/.test(title))) {
      skipped.push({ line: start, reason: `“${title}” looks like a personal document, not a book` });
      continue;
    }
    const key = `${normalizeText(title)}|${normalizeText(authors[0] ?? "")}`;
    const book = books.get(key) ?? { title, authors, line: start, notes: [], seen: new Set<string>() };
    books.set(key, book);
    const isNote = NOTE.test(meta) && !HIGHLIGHT.test(meta);
    const text = isNote ? body : `“${body}”`;
    if (book.seen.has(text)) continue;
    // Kindle writes a new clipping each time a highlight is changed: a longer one replaces what it contains,
    // a shorter one inside an existing highlight adds nothing.
    const quotes = book.notes.map((n, i) => ({ i, inner: n.body.startsWith("“") ? n.body.slice(1, -1) : null }));
    if (!isNote && quotes.some((q) => q.inner?.includes(body))) continue;
    const extends_ = isNote ? -1 : (quotes.find((q) => q.inner && body.includes(q.inner))?.i ?? -1);
    const page = meta.match(PAGE)?.[1];
    const note: ImportedNote = { body: text, page: page ? Number(page) : null, addedAt: clippingDate(meta) };
    if (extends_ >= 0) book.notes[extends_] = note;
    else if (book.notes.length < MAX_NOTES_PER_BOOK) book.notes.push(note);
    book.seen.add(text);
  }

  const rows: ImportRow[] = [...books.values()].map((b) => ({
    line: b.line,
    externalId: `${normalizeText(b.title)}|${normalizeText(b.authors[0] ?? "")}`,
    record: { title: b.title, authors: b.authors, edition: { binding: "ebook" } },
    status: null,
    ownedCopies: 1,
    ownedFormat: "ebook",
    reads: [],
    rating: null,
    review: null,
    notes: b.notes,
    warnings: b.authors.length ? [] : ["No author in the clipping; check it's the right book"],
  }));
  return { source: "kindle", rows, skipped };
}
