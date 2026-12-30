import type { Metadata } from "next";
import Link from "next/link";
import { AddTabs } from "@/components/section-tabs";
import { PageHead } from "@/components/ui";
import { requireUser } from "@/server/auth";
import { FindBook } from "./find-book";

export const metadata: Metadata = { title: "Find a book" };

export default async function AddPage({ searchParams }: PageProps<"/add">) {
  await requireUser();
  const reading = (await searchParams).for === "reading";
  return (
    <div className="flex flex-col gap-8">
      <AddTabs current="/add" />
      <PageHead title={reading ? "What are you reading?" : "Find a book"}>
        Search by title or author, type the ISBN from the back cover, or scan its barcode.
        {!reading && (
          <>
            {" "}
            Coming from Goodreads or StoryGraph?{" "}
            <Link href="/import" className="link">
              Import your history
            </Link>
            .
          </>
        )}
      </PageHead>
      <FindBook reading={reading} />
    </div>
  );
}
