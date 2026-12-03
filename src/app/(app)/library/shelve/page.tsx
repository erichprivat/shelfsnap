import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { libraryItems, shelvesFor } from "@/domain/library";
import { PageHead } from "@/components/ui";
import { plural } from "@/lib/labels";
import { placeOrder, placePaths } from "@/lib/places";
import { requireUser } from "@/server/auth";
import { ShelveForm, type ShelveBook } from "./shelve-form";

export const metadata: Metadata = { title: "Shelve books" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function ShelvePage({ searchParams }: PageProps<"/library/shelve">) {
  const user = await requireUser();
  const sp = await searchParams;
  const [items, places] = await Promise.all([libraryItems(db, user.id), shelvesFor(db, user.id)]);
  const paths = placePaths(places);
  const fromParam = one(sp.from);
  const from = fromParam && paths.has(fromParam) ? fromParam : null;

  // Every print copy, grouped by where it stands now.
  const bySource = new Map<string | null, (ShelveBook & { position: number })[]>();
  for (const item of items) {
    for (const c of item.copies) {
      if (c.format !== "physical") continue;
      const list = bySource.get(c.locationId) ?? [];
      list.push({ copyId: c.id, workId: item.workId, title: item.title, author: item.authors[0] ?? null, coverUrl: c.coverUrl ?? item.coverUrl, lentTo: c.lentTo, position: c.position });
      bySource.set(c.locationId, list);
    }
  }
  const books = bySource.get(from) ?? [];
  // A shelf lists its books as they stand; the unshelved pile is easier to scan by title.
  books.sort(from ? (a, b) => a.position - b.position : (a, b) => a.title.localeCompare(b.title));

  const ordered = placeOrder(places);
  const sources = [
    { id: null, label: "Not yet shelved", count: bySource.get(null)?.length ?? 0 },
    ...ordered.map((p) => ({ id: p.id, label: paths.get(p.id)!.join(" / "), count: bySource.get(p.id)?.length ?? 0 })),
  ].filter((s) => s.count > 0 || s.id === from);

  return (
    <div className="flex flex-col gap-8 pb-40 lg:pb-28">
      <PageHead eyebrow="Library" title="Shelve books">
        Pick the books that stand together, then choose their shelf. They line up in the order you pick them.
      </PageHead>

      {sources.length > 1 && (
        <nav className="-mx-1 flex gap-1 overflow-x-auto pb-1 [scrollbar-width:none]" aria-label="Books from">
          {sources.map((s) => (
            <Link
              key={s.id ?? "unplaced"}
              href={s.id ? `/library/shelve?from=${s.id}` : "/library/shelve"}
              aria-current={s.id === from ? "true" : undefined}
              className="flex shrink-0 items-baseline gap-1.5 rounded-full border border-transparent px-3 py-1 text-[13px] text-ink-2 hover:text-ink aria-[current=true]:border-ink aria-[current=true]:text-ink"
            >
              <span className={s.id ? "" : "text-ochre"}>{s.label}</span>
              <span className="num text-ink-3">{s.count}</span>
            </Link>
          ))}
        </nav>
      )}

      {books.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <p className="font-serif text-2xl">{from ? "This shelf is empty." : "Every book has a place."}</p>
          <p className="text-ink-2">
            {places.length === 0 ? (
              <>
                Set up your{" "}
                <Link href="/places" className="underline underline-offset-4">
                  rooms &amp; shelves
                </Link>{" "}
                first, or make one when you shelve.
              </>
            ) : (
              <Link href="/library" className="underline underline-offset-4">
                Back to the library
              </Link>
            )}
          </p>
        </div>
      ) : (
        <>
          <p className="-mt-4 text-sm text-ink-3">{plural(books.length, "book")} {from ? "on this shelf" : "without a shelf"}</p>
          <ShelveForm from={from} books={books.map((b) => ({ copyId: b.copyId, workId: b.workId, title: b.title, author: b.author, coverUrl: b.coverUrl, lentTo: b.lentTo }))} places={ordered.map((p) => ({ id: p.id, parentId: p.parentId, label: paths.get(p.id)!.join(" / ") }))} />
        </>
      )}
    </div>
  );
}
