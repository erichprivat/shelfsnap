import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/db";
import { DomainError } from "@/domain/errors";
import { isToBuy, libraryItems, shelvesFor } from "@/domain/library";
import { listWithItems } from "@/domain/lists";
import { LibraryTabs } from "@/components/section-tabs";
import { PageHead } from "@/components/ui";
import { placeOrder, placePaths } from "@/lib/places";
import { requireUser } from "@/server/auth";
import { PickForm, type PickBook, type PickGroup } from "./pick-form";

export const metadata: Metadata = { title: "Pick books for a list" };

/** Fills a list from the reader's own books: what they want to read, what stands unread on a shelf, and so on. */
export default async function PickForListPage({ params }: PageProps<"/lists/[id]/add">) {
  const user = await requireUser();
  const { id } = await params;
  const list = await listWithItems(db, { userId: user.id, id }).catch((e) => {
    if (e instanceof DomainError) notFound();
    throw e;
  });
  const [items, places] = await Promise.all([libraryItems(db, user.id), shelvesFor(db, user.id)]);
  if (items.length === 0) redirect(`/lists/${id}`);

  const paths = placePaths(places);
  const parents = new Map(places.map((p) => [p.id, p.parentId]));
  /** A shelf with the bookcase and room around it, so picking the room finds its books too. */
  const around = (place: string | null) => {
    const out: string[] = [];
    for (let at = place; at && !out.includes(at); at = parents.get(at) ?? null) out.push(at);
    return out;
  };
  const on = new Set(list.items.map((it) => it.workId));
  const books = items
    .filter((i) => !on.has(i.workId))
    .sort((a, b) => a.title.localeCompare(b.title))
    .map((i): PickBook => {
      const read = i.status === "read" || i.lastFinishedAt !== null;
      const groups: PickGroup[] = ["all"];
      if (i.status === "want_to_read") groups.push("want");
      if (i.copies.length > 0 && !read && i.status !== "dnf") groups.push("unread");
      if (isToBuy(i)) groups.push("tobuy");
      if (read) groups.push("read");
      return {
        workId: i.workId,
        title: i.title,
        author: i.authors[0] ?? null,
        coverUrl: i.coverUrl,
        genre: i.genre,
        status: i.status,
        groups,
        places: [...new Set(i.copies.flatMap((c) => around(c.locationId)))],
      };
    });

  return (
    <div className="flex flex-col gap-6">
      <LibraryTabs current="/lists" />
      <PageHead title={`Add to ${list.name}`}>
        Tick the books you want. They go on the list in the order you pick them.{" "}
        <Link href={`/lists/${id}`} className="link">
          {on.size > 0 ? "Back to the list" : "Skip this"}
        </Link>
      </PageHead>
      {books.length === 0 ? (
        <p>Every book in your library is on this list already.</p>
      ) : (
        <PickForm listId={id} books={books} places={placeOrder(places).map((p) => ({ id: p.id, label: paths.get(p.id)!.join(", ") }))} already={on.size} />
      )}
    </div>
  );
}
