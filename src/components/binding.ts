import type { ReadingStatus } from "@/db/schema";
import { hashSeed } from "@/lib/moth";

/**
 * How a book stands on the shelf: thicker with more pages, a little taller or shorter than its
 * neighbours, and lettered as wide as its thickness allows. The same book always looks the same.
 */
export function spineGeometry(seed: string, title: string, pageCount: number | null) {
  const h = hashSeed(`${seed}:geo`);
  const pages = pageCount ?? 180 + (h % 320);
  const width = Math.round(Math.max(30, Math.min(66, 24 + pages / 30)));
  const height = 236 - (h % 5) * 9 - (pages < 200 ? 16 : 0);
  const stretch = Math.round(50 + Math.min(60, (width - 30) * 1.5));
  // Roughly how wide one letter is, in ems, at each stretch.
  const letter = stretch < 65 ? 0.47 : stretch < 85 ? 0.56 : 0.68;
  const room = height - 34;
  const fontSize = Math.max(11, Math.min(width * 0.56, 25, room / (Math.max(title.length, 1) * letter)));
  /** Long titles run on past the spine; they are cut with an ellipsis. */
  const titleLength = title.length * fontSize * letter;
  return { width, height, stretch, fontSize, spare: room - titleLength };
}

/** The share of a spine or cover that is coloured in. */
export const FILLED: Record<"blank" | "part" | "full", number> = { blank: 0, part: 50, full: 100 };

export function authorSurname(authors: string[]) {
  const words = (authors[0] ?? "").split(/\s+/);
  const last = words.at(-1) ?? "";
  return last.length > 3 ? last : (authors[0] ?? "");
}

export const STATUS_WORD: Record<ReadingStatus, string> = { want_to_read: "want to read", reading: "reading", paused: "paused", read: "read", dnf: "didn't finish" };
