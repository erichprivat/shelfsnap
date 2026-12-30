import type { Metadata } from "next";
import { db } from "@/db";
import { locationTree } from "@/domain/locations";
import { LibraryTabs } from "@/components/section-tabs";
import { PageHead } from "@/components/ui";
import { requireUser } from "@/server/auth";
import { PlacesEditor } from "./places-editor";

export const metadata: Metadata = { title: "Rooms and shelves" };

export default async function PlacesPage() {
  const user = await requireUser();
  const tree = await locationTree(db, user.id);
  return (
    <div className="flex flex-col gap-8">
      <LibraryTabs current="/places" />
      <PageHead title="Rooms and shelves">Set them up the way they stand at home, so you can look up where a book is. A shelf can sit in a bookcase, and a bookcase in a room.</PageHead>
      <PlacesEditor tree={tree} />
    </div>
  );
}
