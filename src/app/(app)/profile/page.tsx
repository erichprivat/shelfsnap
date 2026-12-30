import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { ReaderMoth } from "@/components/reader-moth";
import { PageHead } from "@/components/ui";
import { db } from "@/db";
import { user as userTable } from "@/db/schema";
import { BADGES } from "@/domain/badges";
import { mothCaption, mothOf } from "@/domain/moths";
import { readerName, suggestHandle } from "@/domain/profile";
import { isChallengePath, safeNext } from "@/lib/next-path";
import { requireUser } from "@/server/auth";
import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Your profile" };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function ProfilePage({ searchParams }: PageProps<"/profile">) {
  const session = await requireUser();
  const [me, moth] = await Promise.all([db.query.user.findFirst({ where: eq(userTable.id, session.id) }), mothOf(db, session.id)]);
  const next = safeNext(one((await searchParams).next));
  // Just joined a challenge by link: the short version, with a way past it.
  const joining = !me!.handle && isChallengePath(next);
  const named = readerName(me!);
  return (
    <div className="flex flex-col gap-8">
      <PageHead title={joining ? "Tell the others who you are" : "Your profile"}>
        {joining
          ? "The people in this challenge see your name, handle and moth next to your progress. Skip it and you show up as “A reader”."
          : "Any reader who has your handle can see your name, moth, badges and what you write here. Friends also see what you're reading. Your library stays private."}
      </PageHead>
      <div className="grid items-start gap-8 lg:grid-cols-[1fr_20rem]">
        <ProfileForm
          next={me!.handle && next === "/home" ? "@profile" : next}
          submitLabel={me!.handle ? "Save" : joining ? "Go to the challenge" : "Save my profile"}
          short={joining}
          genres={BADGES.map((b) => ({ id: b.id, genre: b.genre }))}
          start={{
            name: named.startsWith("@") || named === "A reader" ? "" : named,
            handle: me!.handle ?? (await suggestHandle(db, me!)) ?? "",
            bio: me!.bio ?? "",
            genres: me!.favoriteGenres,
          }}
        />
        <aside className="drawer order-first flex flex-col items-center gap-3 p-5 lg:order-none">
          <ReaderMoth moth={moth} className="max-w-60 lg:max-w-none" />
          <p className="tag">
            <b>Your moth</b>
            {mothCaption(moth)} It draws itself from what you read.
          </p>
        </aside>
      </div>
    </div>
  );
}
