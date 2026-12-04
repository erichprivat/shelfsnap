import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { db } from "@/db";
import { inviteCodeOf, inviteesOf, INVITES_PER_READER, invitesLeft } from "@/domain/personal-invites";
import { ReaderPlate } from "@/components/reader-plate";
import { PageHead } from "@/components/ui";
import { formatDate, plural } from "@/lib/labels";
import { isAdmin, requireUser } from "@/server/auth";
import { signupsAreInviteOnly } from "@/server/access";
import { ShareInvite } from "./share-invite";

export const metadata: Metadata = { title: "Invite friends" };

export default async function InvitePage() {
  const user = await requireUser();
  const [code, invitees] = await Promise.all([inviteCodeOf(db, user.id), inviteesOf(db, user.id)]);
  const h = await headers();
  const origin = process.env.BETTER_AUTH_URL ?? `${h.get("x-forwarded-proto") ?? "http"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const unlimited = isAdmin(user.email);
  const left = invitesLeft({ used: invitees.length }, unlimited);
  const limited = signupsAreInviteOnly() && !unlimited;
  return (
    <div className="flex flex-col gap-10">
      <PageHead eyebrow="Friends" title="Invite friends">
        Send your link to someone who&apos;d like Readmoth. It shows them your bookplate and lets them make an account{signupsAreInviteOnly() ? " while the beta is invite-only" : ""}. Once they join, you&apos;re friends.
      </PageHead>

      <section className="flex max-w-xl flex-col gap-4">
        <ShareInvite url={`${origin.replace(/\/$/, "")}/i/${code}`} disabled={limited && left === 0} />
        <p className="text-sm text-ink-2">
          {!limited
            ? "Your link has no limit."
            : left === 0
              ? `All ${INVITES_PER_READER} of your invites are used. Thank you for spreading the word! A challenge link still brings friends in.`
              : `${plural(left, "invite")} left of ${INVITES_PER_READER}.`}
        </p>
      </section>

      <section className="flex flex-col gap-4">
        <h2 className="flex items-baseline justify-between border-b border-rule pb-2">
          <span className="font-serif text-2xl">Joined through your link</span>
          <span className="label num">{invitees.length}</span>
        </h2>
        {invitees.length === 0 ? (
          <p className="text-[15px] text-ink-2">Nobody yet. When someone joins with your link, they show up here.</p>
        ) : (
          <ul className="flex flex-col">
            {invitees.map((f, i) => (
              <li key={i} className="flex items-center gap-3 border-b border-rule py-3">
                <ReaderPlate plate={f.plate} size={32} />
                <span className="flex min-w-0 flex-1 flex-col">
                  {f.handle ? (
                    <Link href={`/u/${f.handle}`} className="truncate text-[15px] hover:underline">
                      {f.name}
                    </Link>
                  ) : (
                    <span className="truncate text-[15px]">{f.name}</span>
                  )}
                  <span className="text-xs text-ink-3">Joined {formatDate(f.joinedOn)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
