import type { CopyFormat, ReadingStatus } from "@/db/schema";

export const STATUS_LABEL: Record<ReadingStatus, string> = {
  want_to_read: "Want to read",
  reading: "Reading",
  paused: "Paused",
  read: "Read",
  dnf: "Didn't finish",
};

/** The order statuses are offered in, from not started to done. */
export const STATUS_ORDER: ReadingStatus[] = ["want_to_read", "reading", "paused", "read", "dnf"];

export const FORMAT_LABEL: Record<CopyFormat, string> = { physical: "Print", ebook: "Ebook", audio: "Audiobook" };

export const SOURCE_NAME = { goodreads: "Goodreads", storygraph: "The StoryGraph", kindle: "Kindle" } as const;

/** Tells a list that came from elsewhere from one the reader made here, wherever both are offered. */
export const listLabel = (l: { name: string; importedFrom: keyof typeof SOURCE_NAME | null }) => (l.importedFrom ? `${l.name} (${SOURCE_NAME[l.importedFrom]})` : l.name);

export function formatDate(iso: string | null | undefined, opts: { year?: boolean } = {}) {
  if (!iso) return null;
  const d = new Date(`${iso}T12:00:00Z`);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(opts.year === false ? {} : { year: "numeric" }) });
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;

export function stars(halfStars: number | null) {
  if (!halfStars) return null;
  return "★".repeat(Math.floor(halfStars / 2)) + (halfStars % 2 ? "½" : "");
}
