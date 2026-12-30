import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { db } from "@/db";
import { blockedBy, borrowedFromFriends, friendsOverview, type Reader } from "@/domain/friends";
import { FriendButton } from "@/components/friend-button";
import { ReaderMoth } from "@/components/reader-moth";
import { LinkButton, PageHead, Section } from "@/components/ui";
import { formatDate } from "@/lib/labels";
import { requireUser } from "@/server/auth";
import { FindReader } from "./find-reader";

export const metadata: Metadata = { title: "Friends" };

function Person({ r, children }: { r: Reader; children?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 bg-paper p-3.5">
      <ReaderMoth moth={r.moth} size={52} />
      <span className="flex min-w-0 flex-1 basis-40 flex-col">
        {r.handle ? (
          <Link href={`/u/${r.handle}`} className="py-1 font-semibold break-words underline-offset-4 hover:underline">
            {r.name}
          </Link>
        ) : (
          <span className="font-semibold break-words">{r.name}</span>
        )}
        {r.handle && r.name !== `@${r.handle}` && <span className="data break-all">@{r.handle}</span>}
      </span>
      {children}
    </li>
  );
}

const People = ({ children }: { children: ReactNode }) => <ul className="drawer flex flex-col gap-1.5">{children}</ul>;

export default async function FriendsPage() {
  const user = await requireUser();
  const [{ friends, received, sent }, borrowing, blocked] = await Promise.all([friendsOverview(db, user.id), borrowedFromFriends(db, user.id), blockedBy(db, user.id)]);
  return (
    <div className="flex flex-col gap-10">
      <PageHead title="Friends" actions={<LinkButton href="/invite">Invite someone</LinkButton>}>
        Friends see what you&apos;re reading and have just finished. Other readers with your handle see only your profile, moth and badges.
      </PageHead>

      {received.length > 0 && (
        <Section title="Want to be friends">
          <People>
            {received.map((r) => (
              <Person key={r.id} r={r}>
                <FriendButton otherId={r.id} relation="received" name={r.name} />
              </Person>
            ))}
          </People>
        </Section>
      )}

      <Section title="Your friends" action={friends.length > 0 && <span className="data">{friends.length}</span>}>
        {friends.length === 0 ? (
          <p>No friends yet. Invite someone, or add a reader by their handle.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
            {friends.map((f) => (
              <li key={f.id} className="drawer flex min-w-0 flex-col justify-between gap-3">
                {f.handle ? (
                  <Link href={`/u/${f.handle}`} aria-label={f.name}>
                    <ReaderMoth moth={f.moth} />
                  </Link>
                ) : (
                  <ReaderMoth moth={f.moth} />
                )}
                <p className="tag">
                  <b>{f.name}</b>
                  Friends since {formatDate(f.since)}
                </p>
                {/* Without a handle there is no page to do this on. */}
                {!f.handle && <FriendButton otherId={f.id} relation="friends" name={f.name} />}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Add a friend">
        <FindReader sent={sent.map((r) => r.id)} friends={friends.map((f) => f.id)} />
      </Section>

      {sent.length > 0 && (
        <Section title="Waiting for an answer">
          <People>
            {sent.map((r) => (
              <Person key={r.id} r={r}>
                <FriendButton otherId={r.id} relation="sent" name={r.name} block={false} />
              </Person>
            ))}
          </People>
        </Section>
      )}

      {borrowing.length > 0 && (
        <Section title="Borrowed from friends">
          <ul className="drawer flex flex-col gap-1.5">
            {borrowing.map((b) => (
              <li key={`${b.owner.id}:${b.workId}`} className="flex items-center gap-4 bg-paper p-3.5">
                <ReaderMoth moth={b.owner.moth} size={40} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <Link href={`/book/${b.workId}`} className="py-1 font-semibold break-words underline-offset-4 hover:underline">
                    {b.title}
                  </Link>
                  <span className="text-[15px] break-words text-ink-2">
                    {b.owner.name}&apos;s copy
                    {b.lentAt && `, with you since ${formatDate(b.lentAt, { year: false })}`}
                    {b.dueBackAt && `, due back ${formatDate(b.dueBackAt, { year: false })}`}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {blocked.length > 0 && (
        <Section title="Blocked">
          <People>
            {blocked.map((r) => (
              <Person key={r.id} r={r}>
                <FriendButton otherId={r.id} relation="blocked" name={r.name} />
              </Person>
            ))}
          </People>
        </Section>
      )}
    </div>
  );
}
