"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/db";
import { readingStatuses, type CopyFormat, type ReadingStatus } from "@/db/schema";
import { createManualBook, getVisibleEdition, resolveIsbn, searchLocal, upsertBook } from "@/domain/catalogue";
import { addCopy, changeDueDate, lendCopy, moveCopies, moveCopy, removeCopy, reorderCopy, returnCopy, updateCopyDetails } from "@/domain/copies";
import { coverChoices, setCover } from "@/domain/covers";
import { DomainError, invalid } from "@/domain/errors";
import { fillCards } from "@/domain/challenges";
import { finishSummary } from "@/domain/finish";
import { setGenreTag } from "@/domain/badges";
import { libraryItems } from "@/domain/library";
import { linkBooks, linksOf, unlinkBook } from "@/domain/library-links";
import { createLocation } from "@/domain/locations";
import { clearStatus, deleteReadThrough, setStatus, startReread, updateReadThrough } from "@/domain/reading";
import { parseIsbn } from "@/domain/isbn";
import { matchesSearch } from "@/domain/text";
import { languageName } from "@/lib/language";
import { run } from "@/server/action";
import { requireUser } from "@/server/auth";
import { catalogueSource, checkLibraryBooks, coverSources, enrichBook } from "@/server/services";

const touched = (workId?: string) => {
  revalidatePath("/library");
  revalidatePath("/home");
  revalidatePath("/lists", "layout");
  if (workId) revalidatePath(`/book/${workId}`);
};

/** Bingo cards follow what's finished. What the reader just did stands even if this fails; the card catches up when it's opened. */
async function updateCards(userId: string) {
  await fillCards(db, userId).catch((e) => console.error("bingo cards not updated", e));
  revalidatePath("/challenges", "layout");
  // A book nobody's challenge has met before: Claude may know a square it fills.
  after(checkLibraryBooks);
}

function asStatus(s: string): ReadingStatus {
  if (!(readingStatuses as readonly string[]).includes(s)) throw invalid("Unknown reading status");
  return s as ReadingStatus;
}

export async function setStatusAction(workId: string, status: string, opts: { date?: string | null; dateUnknown?: boolean } = {}) {
  const user = await requireUser();
  return run(async () => {
    const next = asStatus(status);
    await setStatus(db, user.id, workId, next, opts);
    await updateCards(user.id);
    touched(workId);
    // What finishing meant, for the finish sheet. The status change stands even if this fails.
    return next === "read" ? finishSummary(db, user.id, workId).catch(() => null) : null;
  });
}

export async function clearStatusAction(workId: string) {
  const user = await requireUser();
  return run(async () => {
    await clearStatus(db, user.id, workId);
    await updateCards(user.id);
    touched(workId);
  });
}

export async function startRereadAction(workId: string) {
  const user = await requireUser();
  return run(async () => {
    await startReread(db, user.id, workId);
    touched(workId);
  });
}

export async function updateReadAction(
  workId: string,
  id: string,
  patch: { startedAt?: string | null; finishedAt?: string | null; rating?: number | null; review?: string | null },
) {
  const user = await requireUser();
  return run(async () => {
    await updateReadThrough(db, user.id, id, patch);
    await updateCards(user.id);
    touched(workId);
  });
}

export async function deleteReadAction(workId: string, id: string) {
  const user = await requireUser();
  return run(async () => {
    await deleteReadThrough(db, user.id, id);
    await updateCards(user.id);
    touched(workId);
  });
}

export async function addCopyAction(
  workId: string,
  input: { editionId: string; locationId?: string | null; format?: CopyFormat; allowDuplicate?: boolean },
) {
  const user = await requireUser();
  return run(async () => {
    const copy = await addCopy(db, user.id, input);
    touched(workId);
    after(() => enrichBook(workId));
    return copy.id;
  });
}

export async function moveCopyAction(workId: string, copyId: string, locationId: string | null) {
  const user = await requireUser();
  return run(async () => {
    await moveCopy(db, user.id, copyId, locationId);
    touched(workId);
  });
}

/** Shelves several books at once, onto an existing place or a new one made on the spot. */
export async function moveCopiesAction(copyIds: string[], to: { locationId: string | null } | { newPlace: string; parentId: string | null }) {
  const user = await requireUser();
  return run(async () => {
    if (!Array.isArray(copyIds) || copyIds.some((id) => typeof id !== "string")) throw invalid("Pick at least one book");
    const locationId = "newPlace" in to ? (await createLocation(db, user.id, { name: to.newPlace, parentId: to.parentId })).id : to.locationId;
    const moved = await moveCopies(db, user.id, copyIds, locationId);
    touched();
    revalidatePath("/places");
    return { moved, locationId };
  });
}

export async function reorderCopyAction(copyId: string, afterCopyId: string | null) {
  const user = await requireUser();
  return run(async () => {
    await reorderCopy(db, user.id, copyId, afterCopyId);
    touched();
  });
}

export async function lendCopyAction(workId: string, copyId: string, input: { to: string; friendId?: string | null; dueBack?: string | null }) {
  const user = await requireUser();
  return run(async () => {
    await lendCopy(db, user.id, copyId, { to: String(input?.to ?? ""), friendId: input?.friendId ? String(input.friendId) : null, dueBack: input?.dueBack ?? null });
    touched(workId);
  });
}

export async function changeDueDateAction(workId: string, copyId: string, dueBack: string | null) {
  const user = await requireUser();
  return run(async () => {
    await changeDueDate(db, user.id, copyId, dueBack);
    touched(workId);
  });
}

export async function returnCopyAction(workId: string, copyId: string) {
  const user = await requireUser();
  return run(async () => {
    await returnCopy(db, user.id, copyId);
    touched(workId);
  });
}

export async function updateCopyAction(workId: string, copyId: string, patch: Parameters<typeof updateCopyDetails>[3]) {
  const user = await requireUser();
  return run(async () => {
    await updateCopyDetails(db, user.id, copyId, patch);
    touched(workId);
  });
}

export async function removeCopyAction(workId: string, copyId: string) {
  const user = await requireUser();
  return run(async () => {
    await removeCopy(db, user.id, copyId);
    touched(workId);
  });
}

export type FoundBook = {
  workId: string;
  editionId: string;
  title: string;
  authors: string[];
  year: number | null;
  coverUrl: string | null;
  isbn13: string | null;
};

/** The one book with this ISBN, or nothing. */
async function findByIsbn(isbn: string, userId: string): Promise<FoundBook[]> {
  try {
    const { workId, editionId } = await resolveIsbn(db, catalogueSource, isbn, { id: userId });
    const e = await getVisibleEdition(db, editionId, { id: userId });
    return [{ workId, editionId, title: e.title, authors: e.work.authors, year: e.work.firstPublishYear, coverUrl: e.coverUrl, isbn13: e.isbn13 }];
  } catch (e) {
    if (e instanceof DomainError && e.code === "not_found") return [];
    throw e;
  }
}

/** Searches the local catalogue, then the outside ones; remote hits are cached so they can be added by id. An ISBN finds its own book. */
export async function searchBooksAction(query: string) {
  const user = await requireUser();
  return run(async (): Promise<FoundBook[]> => {
    const q = String(query).trim().slice(0, 200);
    if (q.length < 2) return [];
    if (parseIsbn(q)) return findByIsbn(q, user.id);
    const found = new Map<string, FoundBook>();
    for (const w of await searchLocal(db, q, 8, { id: user.id })) {
      const e = w.editions.find((x) => x.coverUrl) ?? w.editions[0];
      if (e) found.set(w.id, { workId: w.id, editionId: e.id, title: w.title, authors: w.authors, year: w.firstPublishYear, coverUrl: e.coverUrl, isbn13: e.isbn13 });
    }
    let remote: Awaited<ReturnType<typeof catalogueSource.search>> = [];
    try {
      remote = await catalogueSource.search(q, 10);
    } catch {
      if (found.size === 0) throw invalid("The book catalogue is unreachable right now. Try again shortly.");
    }
    for (const rec of remote) {
      const { workId, editionId } = await upsertBook(db, rec, { id: user.id });
      if (found.has(workId)) continue;
      found.set(workId, {
        workId,
        editionId,
        title: rec.title,
        authors: rec.authors,
        year: rec.firstPublishYear ?? null,
        coverUrl: rec.edition?.coverUrl ?? null,
        isbn13: rec.edition?.isbn13 ?? null,
      });
    }
    return [...found.values()].slice(0, 12);
  });
}

export async function lookupIsbnAction(isbn: string) {
  const user = await requireUser();
  return run(async () => resolveIsbn(db, catalogueSource, String(isbn), { id: user.id }));
}

/** Adds a book the catalogue doesn't know, typed in by the user, as owned, wanted or being read. */
export async function addManualBookAction(input: { title: string; author?: string | null; isbn?: string | null }, intent: "own" | "want" | "reading") {
  const user = await requireUser();
  return run(async () => {
    const { workId, editionId } = await createManualBook(db, user.id, input);
    if (intent === "own") await addCopy(db, user.id, { editionId });
    else await setStatus(db, user.id, workId, intent === "reading" ? "reading" : "want_to_read");
    touched(workId);
    after(() => enrichBook(workId));
    return workId;
  });
}

export async function setGenreTagAction(workId: string, badgeId: string, fits: boolean | null) {
  const user = await requireUser();
  return run(async () => {
    await setGenreTag(db, user.id, String(workId), String(badgeId), fits === null ? null : Boolean(fits));
    revalidatePath(`/book/${workId}`);
    revalidatePath("/badges");
  });
}

/** Other covers for a book whose cover is wrong. */
export async function coverChoicesAction(workId: string, editionId: string) {
  const user = await requireUser();
  return run(() => coverChoices(db, coverSources, user.id, String(workId), String(editionId)));
}

export async function setCoverAction(workId: string, editionId: string, url: string) {
  const user = await requireUser();
  return run(async () => {
    await setCover(db, coverSources, user.id, String(workId), String(editionId), String(url));
    // Covers show on nearly every page.
    revalidatePath("/", "layout");
  });
}

/** Two of the reader's books are the same one, e.g. a translation: a copy of either counts for both. */
export async function linkBooksAction(workId: string, otherId: string) {
  const user = await requireUser();
  return run(async () => {
    await linkBooks(db, user.id, String(workId), String(otherId));
    touched(workId);
    revalidatePath(`/book/${otherId}`);
  });
}

export async function unlinkBookAction(workId: string, otherId: string) {
  const user = await requireUser();
  return run(async () => {
    await unlinkBook(db, user.id, String(otherId));
    touched(workId);
    revalidatePath(`/book/${otherId}`);
  });
}

export type LinkChoice = { workId: string; title: string; author: string | null; language: string | null; owned: boolean };

/** The reader's own books matching a search, to pick the one that's the same as `workId`. */
export async function myBooksAction(workId: string, query: string) {
  const user = await requireUser();
  return run(async (): Promise<LinkChoice[]> => {
    const q = String(query).trim().slice(0, 120);
    if (!q) return [];
    const [items, links] = await Promise.all([libraryItems(db, user.id), linksOf(db, user.id)]);
    const already = new Set([workId, ...(links.get(workId) ?? [])]);
    return items
      .filter((i) => !already.has(i.workId) && matchesSearch(`${i.title} ${i.authors.join(" ")}`, q))
      .slice(0, 8)
      .map((i) => ({ workId: i.workId, title: i.title, author: i.authors[0] ?? null, language: languageName(i.copies[0]?.language), owned: i.copies.length > 0 }));
  });
}
