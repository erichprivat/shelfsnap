import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { db } from "@/db";
import { inviteCodeOf, inviteesOf, INVITES_PER_READER, invitesLeft } from "@/domain/personal-invites";
import { ReaderMoth } from "@/components/reader-moth";
import { PageHead, Section } from "@/components/ui";
import { mothOf } from "@/domain/moths";
import { readerName } from "@/domain/profile";
import { formatDate, plural } from "@/lib/labels";
import { isAdmin, requireUser } from "@/server/auth";
import { signupsAreInviteOnly } from "@/server/access";
import { ShareInvite } from "./share-invite";

export const metadata: Metadata = { title: "Invite friends" };

export default async function InvitePage() {
  const user = await requireUser();
  const [code, invitees, moth] = await Promise.all([inviteCodeOf(db, user.id), inviteesOf(db, user.id), mothOf(db, user.id)]);
  const named = readerName({ name: user.name, handle: null }) !== "A reader";
  const h = await headers();
  const origin = process.env.BETTER_AUTH_URL ?? `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const unlimited = isAdmin(user.email);
  const left = invitesLeft({ used: invitees.length }, unlimited);
  const limited = signupsAreInviteOnly() && !unlimited;
  return (
    <div className="flex flex-col gap-8">
      <PageHead title="Invite friends">Send your link to someone who&apos;d like Readmoth. It lets them make an account{signupsAreInviteOnly() && " while the beta is invite-only"}, and you become friends when they do.</PageHead>

      <section className="drawer grid items-center gap-6 p-5 sm:grid-cols-[14rem_minmax(0,1fr)] sm:gap-8 sm:p-7">
        <ReaderMoth moth={moth} className="mx-auto max-w-48 sm:max-w-none" />
        <div className="flex min-w-0 flex-col gap-4">
          {named ? (
            <p>They see your name and your moth, not your library.</p>
          ) : (
            <p>
              They see your moth, but you haven&apos;t added a name yet.{" "}
              <Link href="/profile?next=/invite" className="link">
                Add your name
              </Link>{" "}
              so they know who it&apos;s from.
            </p>
          )}
          <ShareInvite url={`${origin.replace(/\/$/, "")}/i/${code}`} disabled={limited && left === 0} />
          <p>
            {!limited
              ? "You can invite as many people as you like."
              : left === 0
                ? `All ${INVITES_PER_READER} of your invites are used. A challenge link still brings friends in.`
                : `${plural(left, "invite")} left of ${INVITES_PER_READER}.`}
          </p>
        </div>
      </section>

      <Section title="Joined through your link">
        {invitees.length === 0 ? (
          <p>Nobody yet. They show up here when they join.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {invitees.map((f, i) => (
              <li key={i} className="drawer flex flex-col justify-between gap-3">
                <ReaderMoth moth={f.moth} />
                <p className="tag">
                  <b>
                    {f.handle ? (
                      <Link href={`/u/${f.handle}`} className="underline underline-offset-2">
                        {f.name}
                      </Link>
                    ) : (
                      f.name
                    )}
                  </b>
                  Joined {formatDate(f.joinedOn)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
