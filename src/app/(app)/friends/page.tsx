import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { borrowedFromFriends, friendsOverview, type Reader } from "@/domain/friends";
import { FriendButton } from "@/components/friend-button";
import { ReaderPlate } from "@/components/reader-plate";
import { LinkButton, PageHead } from "@/components/ui";
import { formatDate, plural } from "@/lib/labels";
import { requireUser } from "@/server/auth";
import { FindReader } from "./find-reader";

export const metadata: Metadata = { title: "Friends" };

function Person({ r, aside, note }: { r: Reader; aside?: React.ReactNode; note?: string }) {
  return (
    <li className="flex flex-wrap items-center gap-3 border-b border-rule py-3">
      <ReaderPlate plate={r.plate} size={34} />
      <span className="flex min-w-0 flex-1 flex-col">
        {r.handle ? (
          <Link href={`/u/${r.handle}`} className="truncate text-[15px] hover:underline">
            {r.name}
          </Link>
        ) : (
          <span className="truncate text-[15px]">{r.name}</span>
        )}
        <span className="truncate text-xs text-ink-3">{[r.handle && `@${r.handle}`, note].filter(Boolean).join(" · ")}</span>
      </span>
      {aside}
    </li>
  );
}

export default async function FriendsPage() {
  const user = await requireUser();
  const [{ friends, received, sent }, borrowing] = await Promise.all([friendsOverview(db, user.id), borrowedFromFriends(db, user.id)]);
  return (
    <div className="flex flex-col gap-10">
      <PageHead
        eyebrow="Friends"
        title="Reading friends"
        actions={
          <LinkButton href="/invite" variant="line" size="sm">
            Invite friends
          </LinkButton>
        }
      >
        Friends see what you&apos;re reading and what you&apos;ve just finished. Everyone else sees only your bookplate and badges.
      </PageHead>

      {received.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="border-b border-rule pb-2 font-serif text-2xl">Wants to be friends</h2>
          <ul className="flex flex-col">
            {received.map((r) => (
              <Person key={r.id} r={r} aside={<FriendButton otherId={r.id} relation="received" name={r.name} />} />
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-4">
        <h2 className="flex items-baseline justify-between border-b border-rule pb-2">
          <span className="font-serif text-2xl">Your friends</span>
          <span className="label num">{friends.length}</span>
        </h2>
        {friends.length === 0 ? (
          <p className="text-[15px] text-ink-2">No friends yet. Send someone your invite link, or add a reader by their handle below.</p>
        ) : (
          <ul className="flex flex-col">
            {friends.map((f) => (
              <Person key={f.id} r={f} note={`friends since ${formatDate(f.since)}`} />
            ))}
          </ul>
        )}
      </section>

      {borrowing.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="border-b border-rule pb-2 font-serif text-2xl">Borrowing from friends</h2>
          <ul className="flex flex-col">
            {borrowing.map((b) => (
              <li key={`${b.owner.id}:${b.workId}`} className="flex flex-wrap items-center gap-3 border-b border-rule py-3">
                <ReaderPlate plate={b.owner.plate} size={28} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <Link href={`/book/${b.workId}`} className="truncate font-serif text-[16px] hover:underline">
                    {b.title}
                  </Link>
                  <span className="text-xs text-ink-3">
                    {b.owner.name}&apos;s copy{b.lentAt ? ` · since ${formatDate(b.lentAt, { year: false })}` : ""}
                    {b.dueBackAt ? ` · back by ${formatDate(b.dueBackAt, { year: false })}` : ""}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="label">Add a friend by handle</h2>
        <FindReader />
      </section>

      {sent.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="label">{plural(sent.length, "request")} waiting</h2>
          <ul className="flex flex-col">
            {sent.map((r) => (
              <Person key={r.id} r={r} aside={<FriendButton otherId={r.id} relation="sent" name={r.name} />} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
