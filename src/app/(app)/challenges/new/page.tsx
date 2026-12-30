import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { randomCard } from "@/domain/bingo-categories";
import { yearGoal } from "@/domain/challenges";
import { todayUtc } from "@/domain/dates";
import { PageHead } from "@/components/ui";
import { requireUser } from "@/server/auth";
import { Builder } from "./builder";

export const metadata: Metadata = { title: "New challenge" };

export default async function NewChallengePage() {
  const user = await requireUser();
  const today = todayUtc();
  const year = Number(today.slice(0, 4));
  // Late in the year, next year is the likelier pick.
  const years = Number(today.slice(5, 7)) >= 10 ? [year + 1, year] : [year, year + 1];
  const goals = (await Promise.all(years.map((y) => yearGoal(db, user.id, y)))).flatMap((g, i) => (g ? [{ year: years[i]!, id: g.id, title: g.title, target: g.target ?? 0, shared: Boolean(g.featuredSlug) }] : []));
  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-5">
        <Link href="/challenges" className="link flex min-h-11 items-center self-start text-[15px]">
          All challenges
        </Link>
        <PageHead title="New challenge">Do it alone, or share the link with friends once it&apos;s made.</PageHead>
      </div>
      <Builder years={years} initialCard={randomCard("classic")} goals={goals} />
    </div>
  );
}
