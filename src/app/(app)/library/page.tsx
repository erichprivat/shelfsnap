import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Cover } from "@/components/cover";
import { SearchForm } from "@/components/search-form";
import { AddTabs, LibraryTabs } from "@/components/section-tabs";
import { StatusMenu } from "@/components/status-menu";
import { LinkButton } from "@/components/ui";
import { db } from "@/db";
import { todayUtc } from "@/domain/dates";
import { filterLibrary, libraryItems, libraryStats, shelvesFor, type LibraryFilter, type LibraryItem } from "@/domain/library";
import { fillOf } from "@/lib/genre";
import { FORMAT_LABEL, formatDate, plural } from "@/lib/labels";
import { placeOrder, placePaths } from "@/lib/places";
import { requireUser } from "@/server/auth";
import { ArrangeShelf } from "./arrange-shelf";
import { ReadingBoard } from "./board";

export const metadata: Metadata = { title: "Library" };

const VIEWS = ["shelves", "covers", "list", "board"] as const;
type View = (typeof VIEWS)[number];
const VIEW_LABEL: Record<View, string> = { shelves: "Shelves", covers: "Covers", list: "List", board: "Board" };

/** `heading` is what the page is called with that filter on, after the number of books. */
const FILTERS: { key: string; label: string; filter: LibraryFilter }[] = [
  { key: "all", label: "Everything", filter: {} },
  { key: "owned", label: "Owned", filter: { ownership: "owned" } },
  { key: "want", label: "Want to read", filter: { status: "want_to_read" } },
  { key: "tobuy", label: "To buy", filter: { ownership: "wishlist" } },
  { key: "reading", label: "Reading", filter: { status: "reading" } },
  { key: "paused", label: "Paused", filter: { status: "paused" } },
  { key: "read", label: "Read", filter: { status: "read" } },
  { key: "dnf", label: "Didn't finish", filter: { status: "dnf" } },
  { key: "none", label: "No status", filter: { status: "none" } },
  { key: "lent", label: "Lent out", filter: { lent: true } },
];
/** Links from before "Wishlist" became "To buy". */
const OLD_FILTERS: Record<string, string> = { wishlist: "tobuy" };

/** Covers and rows shown at first, and added by each "Show more". */
const PAGE = 120;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function LibraryPage({ searchParams }: PageProps<"/library">) {
  const user = await requireUser();
  const sp = await searchParams;
  const view: View = VIEWS.includes(one(sp.view) as View) ? (one(sp.view) as View) : "shelves";
  const asked = one(sp.show) ?? "all";
  const filterKey = FILTERS.find((f) => f.key === (OLD_FILTERS[asked] ?? asked))?.key ?? "all";
  const q = one(sp.q)?.slice(0, 120) ?? "";
  const limit = Math.min(6000, Math.max(PAGE, Number.parseInt(one(sp.n) ?? "", 10) || PAGE));

  const [items, places] = await Promise.all([libraryItems(db, user.id), shelvesFor(db, user.id)]);
  if (items.length === 0) return <EmptyLibrary />;

  const today = todayUtc();
  const stats = libraryStats(items, today);
  const { filter } = FILTERS.find((f) => f.key === filterKey)!;
  const shown = filterLibrary(items, { ...filter, q }).sort((a, b) => Number(b.copies.length > 0) - Number(a.copies.length > 0) || a.title.localeCompare(b.title));
  const paths = placePaths(places);

  const href = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams();
    const merged = { view, show: filterKey, q, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v && !(k === "view" && v === "shelves") && !(k === "show" && v === "all")) p.set(k, v);
    const s = p.toString();
    return s ? `/library?${s}` : "/library";
  };
  const more = shown.length > limit ? { href: href({ n: String(limit + PAGE) }), left: shown.length - limit } : null;

  const facts = [
    { label: `read in ${today.slice(0, 4)}`, value: stats.readThisYear, href: href({ show: "read", view: "list" }) },
    { label: "to buy", value: stats.wishlist, href: href({ show: "tobuy" }) },
    { label: stats.overdue ? `lent out, ${stats.overdue} overdue` : "lent out", value: stats.lent, href: href({ show: "lent", view: "list" }), alert: stats.overdue > 0 },
    { label: "without a shelf", value: stats.unplaced, href: "/library/shelve", alert: true },
  ].filter((f) => f.value > 0);

  return (
    <div className="flex flex-col gap-6">
      <LibraryTabs current="/library" />
      <header className="flex flex-col gap-3">
        <h1 className="display text-[2.4rem] sm:text-[3.25rem]">{stats.owned > 0 ? `${plural(stats.owned, "book")} owned` : `${plural(items.length, "book")}, none owned yet`}</h1>
        <ul className="flex flex-wrap gap-x-6 gap-y-1 text-[15px]">
          {facts.map((f) => (
            <li key={f.label}>
              <Link href={f.href} className="flex items-center gap-2 py-1 underline-offset-4 hover:underline">
                {f.alert && <span className="size-2.5 rounded-full bg-pin" aria-hidden />}
                <span>
                  <b className="font-semibold">{f.value.toLocaleString("en")}</b> {f.label}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </header>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <SearchForm action="/library" q={q} label="Search your library" keep={{ view: view === "shelves" ? "" : view, show: filterKey === "all" ? "" : filterKey }} />
          <nav className="flex w-fit max-w-full gap-1 bg-lining p-1 sm:ml-auto" aria-label="View">
            {VIEWS.map((v) => (
              <Link key={v} href={href({ view: v })} aria-current={v === view ? "true" : undefined} className="choice px-3!">
                {VIEW_LABEL[v]}
              </Link>
            ))}
          </nav>
        </div>
        <nav className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0" aria-label="Filter">
          {FILTERS.map((f) => (
            <Link key={f.key} href={href({ show: f.key })} aria-current={f.key === filterKey ? "true" : undefined} className="choice shrink-0">
              {f.label}
            </Link>
          ))}
        </nav>
      </div>

      {shown.length === 0 ? (
        <div className="drawer flex flex-col items-start gap-3 p-6">
          <p className="text-[17px]">{q ? <>No book here matches “{q}”.</> : "No books here yet."}</p>
          <LinkButton href="/library" variant="line">
            Show everything
          </LinkButton>
        </div>
      ) : view === "shelves" ? (
        <ShelvesView items={shown} order={placeOrder(places)} paths={paths} today={today} arrangeable={(filterKey === "all" || filterKey === "owned") && !q} />
      ) : view === "board" ? (
        <ReadingBoard
          // Fresh state whenever the server's statuses change.
          key={shown.map((i) => `${i.workId}:${i.status}`).join(",")}
          books={shown.map((i) => ({
            workId: i.workId,
            title: i.title,
            author: i.authors[0] ?? null,
            coverUrl: i.coverUrl,
            genre: i.genre,
            status: i.status,
            readThisYear: Boolean(i.lastFinishedAt?.startsWith(today.slice(0, 4))),
          }))}
          readEarlier={shown.filter((i) => i.status === "read" && !i.lastFinishedAt?.startsWith(today.slice(0, 4))).length}
          readEarlierHref={href({ show: "read", view: "list" })}
        />
      ) : view === "covers" ? (
        <OwnedApart items={shown} limit={limit} show={(some) => <CoversView items={some} />} />
      ) : (
        <OwnedApart items={shown} limit={limit} show={(some) => <ListView items={some} paths={paths} today={today} />} />
      )}
      {more && (view === "covers" || view === "list") && (
        <LinkButton href={more.href} scroll={false} variant="line" className="self-start">
          Show {Math.min(PAGE, more.left)} more of {more.left.toLocaleString("en")}
        </LinkButton>
      )}
    </div>
  );
}

/** Books in the house first, then the ones only read or wanted, such as a reading history from Goodreads. */
function OwnedApart({ items, limit, show }: { items: LibraryItem[]; limit: number; show: (items: LibraryItem[]) => ReactNode }) {
  const owned = items.filter((i) => i.copies.length > 0);
  const rest = items.slice(owned.length, limit);
  if (owned.length === 0 || owned.length === items.length) return show(items.slice(0, limit));
  const part = (title: string, count: number, some: LibraryItem[]) => (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 className="display text-[1.6rem]">{title}</h2>
        <span className="data">{plural(count, "book")}</span>
      </div>
      {show(some)}
    </section>
  );
  return (
    <div className="flex flex-col gap-10">
      {part("Owned", owned.length, owned.slice(0, limit))}
      {rest.length > 0 && part("Not owned", items.length - owned.length, rest)}
    </div>
  );
}

type ShelfBook = { item: LibraryItem; copyId: string; position: number; lentTo: string | null; overdue: boolean };

function ShelvesView({ items, order, paths, today, arrangeable }: { items: LibraryItem[]; order: { id: string }[]; paths: Map<string, string[]>; today: string; arrangeable: boolean }) {
  const byShelf = new Map<string | null, ShelfBook[]>();
  const digital: LibraryItem[] = [];
  const toBuy: LibraryItem[] = [];
  const notOwned: LibraryItem[] = [];
  for (const item of items) {
    const physical = item.copies.filter((c) => c.format === "physical");
    if (item.copies.length === 0) (item.status === "want_to_read" ? toBuy : notOwned).push(item);
    else if (physical.length === 0) digital.push(item);
    for (const c of physical) {
      const list = byShelf.get(c.locationId) ?? [];
      list.push({ item, copyId: c.id, position: c.position, lentTo: c.lentTo, overdue: Boolean(c.lentTo && c.dueBackAt && c.dueBackAt < today) });
      byShelf.set(c.locationId, list);
    }
  }
  const groups = [...order.map((o) => o.id), null].filter((id) => byShelf.has(id));
  return (
    <div className="flex flex-col gap-3">
      {groups.map((id) => {
        const books = byShelf.get(id)!.sort((a, b) => a.position - b.position);
        const path = id ? (paths.get(id) ?? []) : [];
        const read = books.filter((b) => b.item.status === "read").length;
        return (
          <ArrangeShelf
            key={id ?? "unplaced"}
            heading={
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <h2 className="display text-[1.35rem]">{id ? path.at(-1) : "Without a shelf"}</h2>
                <span className="data">
                  {path.length > 1 && `${path.slice(0, -1).join(", ")}. `}
                  {plural(books.length, "book")}
                  {read > 0 && `, ${read} read`}
                </span>
              </div>
            }
            actions={
              <Link href={id ? `/library/shelve?from=${id}` : "/library/shelve"} className="link py-1 text-[15px]">
                {id ? "Move books" : "Shelve them"}
              </Link>
            }
            arrangeable={arrangeable && Boolean(id)}
            books={books.map((b) => ({
              copyId: b.copyId,
              workId: b.item.workId,
              title: b.item.title,
              authors: b.item.authors,
              pageCount: b.item.pageCount,
              year: b.item.year,
              coverUrl: b.item.coverUrl,
              genre: b.item.genre,
              status: b.item.status,
              lentTo: b.lentTo,
              overdue: b.overdue,
            }))}
          />
        );
      })}
      {digital.length > 0 && <CoverStrip title="Ebooks and audiobooks" items={digital} moreHref="/library?view=covers&show=owned" />}
      {toBuy.length > 0 && <CoverStrip title="To buy" note="You want to read these and don't own them." items={toBuy} moreHref="/library?view=covers&show=tobuy" />}
      {notOwned.length > 0 && <CoverStrip title="Not owned" note="Books you've read or tracked without a copy." items={notOwned} moreHref="/library?view=covers" />}
    </div>
  );
}

/** Long strips are cut here on the shelves; the covers view has them all. */
const STRIP = 24;

function CoverStrip({ title, note, items, moreHref }: { title: string; note?: string; items: LibraryItem[]; moreHref: string }) {
  return (
    <section className="flex flex-col gap-4 pt-8">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 className="display text-[1.6rem]">{title}</h2>
        <span className="data">{plural(items.length, "book")}</span>
        {note && <p className="basis-full text-[15px] text-ink-2">{note}</p>}
      </div>
      <CoversView items={items.slice(0, STRIP)} />
      {items.length > STRIP && (
        <Link href={moreHref} className="link self-start">
          See all {items.length.toLocaleString("en")}
        </Link>
      )}
    </section>
  );
}

function CoversView({ items }: { items: LibraryItem[] }) {
  return (
    <ul className="grid grid-cols-3 gap-x-2.5 gap-y-6 sm:grid-cols-5 lg:grid-cols-8">
      {items.map((item) => (
        <li key={item.workId} className="flex min-w-0 flex-col items-start gap-1.5">
          <Link href={`/book/${item.workId}`} className="group flex w-full flex-col gap-1.5">
            <Cover seed={item.workId} title={item.title} authors={item.authors} url={item.coverUrl} genre={item.genre} fill={fillOf(item.status)} />
            <span className="line-clamp-2 text-[15px] leading-tight font-semibold group-hover:underline">{item.title}</span>
            <span className="w-full truncate text-sm text-ink-2">{item.authors[0]}</span>
          </Link>
          <StatusMenu key={item.status} workId={item.workId} status={item.status} title={item.title} />
        </li>
      ))}
    </ul>
  );
}

function ListView({ items, paths, today }: { items: LibraryItem[]; paths: Map<string, string[]>; today: string }) {
  return (
    <ul className="flex flex-col gap-1">
      {items.map((item) => {
        const physical = item.copies.filter((c) => c.format === "physical");
        const formats = [...new Set(item.copies.map((c) => FORMAT_LABEL[c.format]))].join(", ");
        return (
          <li key={item.workId} className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 bg-lining px-3 py-2 sm:grid-cols-[2.5rem_minmax(0,5fr)_minmax(0,4fr)_9.5rem]">
            <Cover seed={item.workId} title={item.title} authors={[]} url={item.coverUrl} genre={item.genre} fill={fillOf(item.status)} size="sm" className="w-9" />
            <span className="flex min-w-0 flex-col">
              <Link href={`/book/${item.workId}`} className="leading-tight font-semibold underline-offset-4 hover:underline">
                {item.title}
              </Link>
              <span className="truncate text-[15px] text-ink-2">{item.authors.join(", ")}</span>
            </span>
            <span className="data col-span-2 col-start-2 row-start-2 sm:col-span-1 sm:col-start-auto sm:row-start-auto">
              {physical.map((c) => {
                const late = Boolean(c.lentTo && c.dueBackAt && c.dueBackAt < today);
                return (
                  <span key={c.id} className={`block ${late ? "font-semibold text-pin-text" : ""}`}>
                    {c.lentTo ? `With ${c.lentTo}${c.dueBackAt ? `, ${late ? "was due" : "due"} ${formatDate(c.dueBackAt)}` : ", no due date"}` : c.locationId ? (paths.get(c.locationId) ?? []).join(", ") : "Without a shelf"}
                  </span>
                );
              })}
              {item.copies.length === 0 ? (item.status === "want_to_read" ? "To buy" : "Not owned") : physical.length === 0 ? formats : null}
            </span>
            <StatusMenu key={item.status} workId={item.workId} status={item.status} title={item.title} className="row-start-1 justify-self-end [&_button]:bg-paper sm:row-start-auto sm:justify-self-start" />
          </li>
        );
      })}
    </ul>
  );
}

function EmptyLibrary() {
  return (
    <div className="flex flex-col gap-6">
      <LibraryTabs current="/library" />
      <h1 className="display text-[2.4rem] sm:text-[3.25rem]">Add your first books</h1>
      <div aria-hidden className="drawer flex h-64 items-end gap-1 overflow-hidden">
        {Array.from({ length: 24 }, (_, i) => (
          <span key={i} className="shrink-0 border-2 border-dashed border-ink-2" style={{ width: 30 + ((i * 37) % 30), height: `${74 + ((i * 53) % 24)}%` }} />
        ))}
      </div>
      <p className="max-w-xl text-[17px]">Photograph a shelf, search for a book, or bring your history from Goodreads, StoryGraph or Kindle. You can mix all three.</p>
      <AddTabs />
    </div>
  );
}
