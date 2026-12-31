import { adminIds } from "./limits";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { db } from "@/db";
import type { CoverSources } from "@/domain/covers";
import { enrichPending, enrichWork, type EnrichSources } from "@/domain/enrich";
import { checkBooks } from "@/domain/librarian";
import { expireSnapPhotos } from "@/domain/snap";
import { TwoCatalogues } from "@/sources/catalogue";
import { GoogleBooksSource } from "@/sources/googlebooks";
import { defaultLibrarian } from "@/sources/librarian";
import { OpenLibrarySource } from "@/sources/openlibrary";
import { defaultSpineReader } from "@/sources/spine-reader";

const openLibrary = new OpenLibrarySource();
const googleBooks = new GoogleBooksSource();
export const catalogueSource = new TwoCatalogues(openLibrary, googleBooks);
const enrichSources: EnrichSources = { openLibrary, googleBooks };
export const coverSources: CoverSources = { openLibrary, googleBooks };
export const librarian = defaultLibrarian();
export const spineReader = defaultSpineReader();
/** Only real model reads cost money, so only they count against the monthly snap limit. */
export const snapsAreMetered = spineReader.name === "claude";

const UPLOAD_ROOT = path.resolve(process.env.UPLOAD_DIR ?? "data/uploads");

/** Stores an uploaded photo under the user's folder; returns a path relative to the upload root. */
export async function saveUpload(userId: string, bytes: Uint8Array, ext: string) {
  const rel = path.join(userId, `${crypto.randomUUID()}.${ext}`);
  await mkdir(path.join(UPLOAD_ROOT, userId), { recursive: true });
  await writeFile(path.join(UPLOAD_ROOT, rel), bytes);
  return rel;
}

function uploadPath(rel: string) {
  const full = path.resolve(UPLOAD_ROOT, rel);
  if (!full.startsWith(UPLOAD_ROOT + path.sep)) throw new Error("Invalid upload path");
  return full;
}

export async function readUpload(rel: string) {
  return readFile(uploadPath(rel));
}

/** Deletes photos that are no longer needed. A file that is already gone is fine. */
export async function discardUploads(rels: string[]) {
  await Promise.all(rels.map((rel) => rm(uploadPath(rel), { force: true })));
}

/** Deletes photos of snaps left unreviewed past the retention window. */
export async function sweepSnapPhotos() {
  await discardUploads(await expireSnapPhotos(db));
}

/** Removes every photo the user uploaded. */
export async function deleteUploads(userId: string) {
  const dir = path.resolve(UPLOAD_ROOT, userId);
  if (!dir.startsWith(UPLOAD_ROOT + path.sep) || dir === UPLOAD_ROOT) throw new Error("Invalid upload path");
  await rm(dir, { recursive: true, force: true });
}

let enriching: Promise<void> | null = null;
const ENRICH_BATCH = 50;
/** Enough for a big import in one go, without looping forever on books that keep failing. */
const MAX_BATCHES = 20;

/** Fetches details for owned books that lack them. One run at a time; a call during a run joins it. */
export function enrichLibraryBooks() {
  enriching ??= (async () => {
    for (let i = 0; i < MAX_BATCHES; i++) if ((await enrichPending(db, enrichSources, { limit: ENRICH_BATCH })) < ENRICH_BATCH) break;
  })()
    .catch((e) => console.error("Book details sweep failed", e))
    .finally(() => {
      enriching = null;
    });
  return enriching;
}

let checking: Promise<void> | null = null;
let checkAgain = false;

/**
 * Has Claude look at books that matter to a running challenge and haven't been looked at yet. One run at a time;
 * a call during a run has it look once more when it's done, for books that came in meanwhile.
 */
export function checkLibraryBooks(): Promise<void> {
  checkAgain = true;
  checking ??= (async () => {
    while (checkAgain) {
      checkAgain = false;
      await checkBooks(db, librarian, { except: await adminIds() }).catch((e) => console.error("Book checks failed", e));
    }
  })().finally(() => {
    checking = null;
  });
  return checking;
}

/** New books in the library: their details first, as those help Claude tell which book it is. */
export async function lookUpNewBooks() {
  await enrichLibraryBooks();
  await checkLibraryBooks();
}

/** Details for one book, e.g. when its page is opened before the sweep got to it. */
export async function enrichBook(workId: string) {
  await enrichWork(db, enrichSources, workId).catch((e) => console.error("Book details lookup failed", e));
}
