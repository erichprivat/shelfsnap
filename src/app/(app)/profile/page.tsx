import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { user as userTable } from "@/db/schema";
import { BADGES } from "@/domain/badges";
import { plateOf, readerName, suggestHandle } from "@/domain/profile";
import { PageHead } from "@/components/ui";
import { safeNext } from "@/lib/next-path";
import { requireUser } from "@/server/auth";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Your bookplate" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function ProfilePage({ searchParams }: PageProps<"/profile">) {
  const session = await requireUser();
  const me = (await db.query.user.findFirst({ where: eq(userTable.id, session.id) }))!;
  const next = safeNext(one((await searchParams).next));
  const plate = plateOf(me);
  const named = readerName(me);
  return (
    <div className="flex flex-col gap-10">
      <PageHead eyebrow="Your profile" title="Your bookplate">
        How friends recognise you on Readmoth: a name, a handle, and an ex-libris stamp of your own. They see this and the badges you&apos;ve earned; your library stays private.
      </PageHead>
      <ProfileForm
        next={me.handle && next === "/home" ? "@profile" : next}
        submitLabel={me.handle ? "Save" : "Make my bookplate"}
        genres={BADGES.map((b) => ({ id: b.id, genre: b.genre }))}
        start={{
          name: named.startsWith("@") || named === "A reader" ? "" : named,
          handle: me.handle ?? (await suggestHandle(db, me)) ?? "",
          emblem: plate.emblem,
          colour: plate.colour,
          bio: me.bio ?? "",
          genres: me.favoriteGenres,
        }}
      />
    </div>
  );
}
