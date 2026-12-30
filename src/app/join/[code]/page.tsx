import type { Metadata } from "next";
import { cache } from "react";
import { redirect } from "next/navigation";
import { Card } from "@/components/card";
import { LinkButton } from "@/components/ui";
import { db } from "@/db";
import { challengeByCode, challengeTitles, isFull, membersWithProgress } from "@/domain/challenges";
import { todayUtc } from "@/domain/dates";
import { DomainError } from "@/domain/errors";
import { signInPath } from "@/lib/next-path";
import { getSession } from "@/server/auth";
import { JoinButton } from "./join-button";
import { joinSummary, whoIsIn } from "./summary";

const challengeFor = cache((code: string) =>
  challengeByCode(db, code).catch((e) => {
    if (e instanceof DomainError) return null;
    throw e;
  }),
);

export async function generateMetadata({ params }: PageProps<"/join/[code]">): Promise<Metadata> {
  const c = await challengeFor((await params).code);
  return { title: c ? `Join ${c.title}` : "Challenge link", robots: { index: false } };
}

export default async function JoinPage({ params }: PageProps<"/join/[code]">) {
  const { code } = await params;
  const [c, session] = await Promise.all([challengeFor(code), getSession()]);
  if (!c) {
    return (
      <Dead title="This challenge link doesn't work" signedIn={Boolean(session)}>
        It may be cut short, or the challenge was deleted. Ask whoever sent it for a new one.
      </Dead>
    );
  }
  const members = await membersWithProgress(db, c, session?.user.id);
  if (session && members.some((m) => m.userId === session.user.id)) redirect(`/challenges/${c.id}`);
  const today = todayUtc();
  if (c.endsOn < today) {
    return (
      <Dead title={`${c.title} has ended`} signedIn={Boolean(session)}>
        You can&apos;t join it any more, but you can start one of your own.
      </Dead>
    );
  }
  // Sign in first, then come straight back here.
  if (!session) redirect(signInPath(`/join/${code}`));
  if (await isFull(db, c, session.user.id)) {
    return (
      <Dead title={`${c.title} is full`} signedIn>
        Every place is taken. You can start one of your own.
      </Dead>
    );
  }

  const titles = c.kind === "list" ? await challengeTitles(db, c.id) : [];
  return (
    <Card>
      <h1 className="display text-[2rem]">{c.title}</h1>
      <p className="mt-3">{joinSummary(c, today, titles.length)}</p>
      {titles.length > 0 && (
        <ul className="mt-3 list-disc pl-5">
          {titles.slice(0, 6).map((t, i) => (
            <li key={i}>{t}</li>
          ))}
          {titles.length > 6 && <li>and {titles.length - 6} more</li>}
        </ul>
      )}
      <p className="mt-3">{whoIsIn(members.map((m) => m.name))}</p>
      <div className="mt-6 flex flex-col items-start gap-3">
        <JoinButton code={code} />
        <LinkButton href="/challenges" variant="quiet">
          Not now
        </LinkButton>
      </div>
    </Card>
  );
}

function Dead({ title, children, signedIn }: { title: string; children: React.ReactNode; signedIn: boolean }) {
  return (
    <Card>
      <h1 className="display text-[2rem]">{title}</h1>
      <p className="mt-3">{children}</p>
      <LinkButton href={signedIn ? "/challenges" : "/"} className="mt-6">
        {signedIn ? "Go to challenges" : "Go to Readmoth"}
      </LinkButton>
    </Card>
  );
}
