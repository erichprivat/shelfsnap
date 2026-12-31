import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { and, eq, inArray } from "drizzle-orm";
import { signOutAction } from "@/app/actions/account";
import { BadgeArt } from "@/components/badge-art";
import { ReaderMoth } from "@/components/reader-moth";
import { Button, buttonClass, LinkButton } from "@/components/ui";
import { db } from "@/db";
import { account, user as userTable } from "@/db/schema";
import { badgesFor } from "@/domain/badges";
import { libraryItems } from "@/domain/library";
import { mothCaption, mothOf } from "@/domain/moths";
import { readerName } from "@/domain/profile";
import { plural } from "@/lib/labels";
import { enabledSocialProviders, getSession, requireUser } from "@/server/auth";
import { passwordState } from "@/server/passwords";
import { DeleteAccount } from "./delete-account";
import { LoanReminders } from "./loan-reminders";
import { PasswordForm } from "./password-form";
import { SignInMethods } from "./sign-in-methods";

export const metadata: Metadata = { title: "You" };

function Row({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="drawer grid gap-3 p-5 sm:grid-cols-[13rem_1fr_auto] sm:items-start sm:gap-8">
      <h2 className="display text-xl">{title}</h2>
      <div className="flex max-w-xl flex-col gap-2">{children}</div>
      {aside && <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">{aside}</div>}
    </section>
  );
}

/** Everything about the reader in one place: who they are to others, then their settings. */
export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  const user = await requireUser();
  const [items, moth, badges, prefs, linked] = await Promise.all([
    libraryItems(db, user.id),
    mothOf(db, user.id),
    badgesFor(db, user.id),
    db.query.user.findFirst({ where: eq(userTable.id, user.id) }),
    enabledSocialProviders.length
      ? db.select({ id: account.id, providerId: account.providerId }).from(account).where(and(eq(account.userId, user.id), inArray(account.providerId, enabledSocialProviders)))
      : [],
  ]);
  const connected = enabledSocialProviders.flatMap((provider) => linked.filter((a) => a.providerId === provider).map((a) => ({ provider, id: a.id })));
  const session = await getSession();
  const password = session ? await passwordState(session) : { has: false, askCurrent: false };
  const connectFailed = (await searchParams).connect === "failed";
  const earned = badges.filter((b) => b.tier > 0).sort((a, b) => b.tier - a.tier || b.count - a.count);
  return (
    <div className="flex flex-col gap-3">
      <section className="grid items-center gap-6 pb-5 sm:grid-cols-[18rem_1fr]">
        <div className="drawer flex flex-col items-center gap-3 p-5">
          <ReaderMoth moth={moth} className="max-w-60" />
          <p className="tag">
            <b>Your moth</b>
            {mothCaption(moth)}
          </p>
        </div>
        <div className="flex flex-col items-start gap-3">
          <h1 className="display text-[2.4rem] sm:text-[3.25rem]">{prefs?.handle ? readerName(prefs) : "You"}</h1>
          <div className="flex flex-wrap gap-2 pt-1">
            <LinkButton href="/profile">{prefs?.handle ? "Edit profile" : "Add your name"}</LinkButton>
            {prefs?.handle && (
              <LinkButton href={`/u/${prefs.handle}`} variant="line">
                See what others see
              </LinkButton>
            )}
          </div>
        </div>
      </section>

      <Row
        title="Badges"
        aside={
          <LinkButton href="/badges" variant="line">
            All badges
          </LinkButton>
        }
      >
        {earned.length ? (
          <ul className="flex flex-wrap gap-2">
            {earned.slice(0, 8).map((b) => (
              <li key={b.id}>
                <BadgeArt id={b.id} tier={b.tier} size={68} />
              </li>
            ))}
          </ul>
        ) : (
          <p>Your first finished book of a genre earns its badge.</p>
        )}
      </Row>
      <Row
        title="Friends"
        aside={
          <>
            <LinkButton href="/friends" variant="line">
              Friends
            </LinkButton>
            <LinkButton href="/invite" variant="line">
              Invite someone
            </LinkButton>
          </>
        }
      >
        <p>Friends see what you&apos;re reading and have just finished. Your invite link lets new people join.</p>
      </Row>
      <Row
        title="Signed in"
        aside={
          <form action={signOutAction}>
            <Button variant="line">Sign out</Button>
          </form>
        }
      >
        <p className="font-semibold break-all">{user.email}</p>
        <p>Sign-in links go to this address.</p>
      </Row>
      <Row title="Password">
        <p>{password.has ? "You can sign in with your email and password. An email link still works too." : "Set one if you'd rather not wait for an email each time. The email link keeps working."}</p>
        <PasswordForm email={user.email} has={password.has} askCurrent={password.askCurrent} />
      </Row>
      {enabledSocialProviders.length > 0 && (
        <Row title="Google">
          <p>Connect your Google account to sign in with one tap. It works even if it uses a different address.</p>
          <SignInMethods providers={enabledSocialProviders} connected={connected} failed={connectFailed} />
        </Row>
      )}
      <Row title="Loan reminders" aside={<LoanReminders on={prefs?.loanReminders ?? true} />}>
        <p>When a book you lent has a due date, we email you the day before, and once if it&apos;s late. The person who has it hears nothing.</p>
      </Row>
      <Row
        title="Export"
        aside={
          <>
            <a href="/api/export" download className={buttonClass({ variant: "line" })}>
              Download CSV
            </a>
            <a href="/api/export?format=json" download className={buttonClass({ variant: "line" })}>
              Download backup
            </a>
          </>
        }
      >
        <p>The CSV has {items.length ? plural(items.length, "book") : "your books"} in the format Goodreads, The StoryGraph and Hardcover read. Stars are rounded to whole ones there.</p>
        <p>The backup is a JSON file with everything: rooms and shelves, loans, every read with half stars, notes, lists, genre tags and challenges.</p>
      </Row>
      <Row
        title="Feedback"
        aside={
          <LinkButton href="/feedback?from=/account" variant="line">
            Send feedback
          </LinkButton>
        }
      >
        <p>A spine it misread, a confusing screen, something you miss. Every message is read.</p>
      </Row>
      <Row title="Privacy">
        <p>
          <Link href="/privacy" className="link">
            What Readmoth stores about you
          </Link>
          , where it lives and who helps run it.
        </p>
      </Row>
      <DeleteAccount books={items.length} />
    </div>
  );
}
