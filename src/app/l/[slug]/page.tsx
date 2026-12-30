import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { db } from "@/db";
import { DomainError } from "@/domain/errors";
import { listWithItems } from "@/domain/lists";
import { Cover } from "@/components/cover";
import { Wordmark } from "@/components/logo";
import { genreOf } from "@/lib/genre";
import { plural } from "@/lib/labels";

const load = cache(async (slug: string) =>
  listWithItems(db, { slug }).catch((e) => {
    if (e instanceof DomainError) notFound();
    throw e;
  }),
);

export async function generateMetadata({ params }: PageProps<"/l/[slug]">): Promise<Metadata> {
  const list = await load((await params).slug);
  return { title: list.name, description: list.description ?? plural(list.items.length, "book"), robots: { index: false } };
}

export default async function PublicList({ params }: PageProps<"/l/[slug]">) {
  const list = await load((await params).slug);
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-5 sm:px-6">
        <Link href="/" aria-label="Readmoth, start page">
          <Wordmark />
        </Link>
        <Link href="/" className="link py-2">
          What is Readmoth?
        </Link>
      </header>
      <main className="mx-auto flex max-w-7xl flex-col gap-8 px-4 pt-4 pb-20 sm:px-6">
        <header className="flex min-w-0 flex-col gap-3">
          <h1 className="display text-[2.4rem] sm:text-[3.25rem]">{list.name}</h1>
          {list.description && <p className="max-w-xl text-[17px] break-words whitespace-pre-line">{list.description}</p>}
          <p className="data">{plural(list.items.length, "book")}</p>
        </header>
        {list.items.length === 0 ? (
          <p>Nothing on this list yet.</p>
        ) : (
          <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {list.items.map((it, i) => (
              <li key={it.workId} className="drawer flex flex-col justify-between gap-3">
                <Cover
                  seed={it.workId}
                  title={it.work.title}
                  authors={it.work.authors}
                  url={it.work.editions.find((e) => e.coverUrl)?.coverUrl ?? null}
                  genre={genreOf({ title: it.work.title, year: it.work.firstPublishYear, subjects: it.work.subjects })}
                  fill="full"
                />
                <p className="tag">
                  <b>
                    {i + 1}. {it.work.title}
                  </b>
                  {it.work.authors[0]}
                </p>
              </li>
            ))}
          </ol>
        )}
      </main>
    </div>
  );
}
