import type { CopyFormat, ReadingStatus } from "@/db/schema";
import type { BookRecord } from "../catalogue";
import type { IsoDate } from "../dates";

export type ImportSource = "goodreads" | "storygraph" | "kindle";

export type ImportedRead = {
  outcome: "in_progress" | "finished" | "dnf";
  startedAt: IsoDate | null;
  finishedAt: IsoDate | null;
};

export type ImportedNote = { body: string; page: number | null; addedAt: Date | null };

export type ImportRow = {
  line: number;
  externalId: string;
  record: BookRecord;
  status: ReadingStatus | null;
  ownedCopies: number;
  ownedFormat: CopyFormat;
  reads: ImportedRead[];
  rating: number | null;
  /** What an earlier version of the import made of this rating, when that was wrong ("4.25" came in as five stars). */
  misreadRating?: number | null;
  /** The reader's own shelves over there, apart from the ones about reading or owning: each becomes a list. */
  shelves?: string[];
  review: string | null;
  /** Notes that aren't a review: Goodreads "Private Notes", Kindle highlights and notes. */
  notes: ImportedNote[];
  warnings: string[];
};

export type ParseResult = { source: ImportSource; rows: ImportRow[]; skipped: { line: number; reason: string }[] };
