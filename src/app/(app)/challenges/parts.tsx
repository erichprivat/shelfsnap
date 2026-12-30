import type { ChallengeCard, Progress } from "@/domain/challenges";
import { daysLeft, expectedByNow } from "@/domain/challenges";
import { plural } from "@/lib/labels";

export const KIND_LABEL = { books: "Reading goal", bingo: "Book bingo", shelf: "Read your shelf", theme: "Monthly challenge", list: "Reading list", custom: "Themed challenge" } as const;

const unitOf = (kind: ChallengeCard["kind"]) => (kind === "bingo" ? "square" : "book");
const dayMonth = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });

/** "3 of 24 books", or squares and lines for bingo. */
export function progressText(kind: ChallengeCard["kind"], p: Progress) {
  return `${p.done} of ${plural(p.goal, unitOf(kind))}${kind === "bingo" && p.lines ? `, ${plural(p.lines, "line")}` : ""}`;
}

/** Ahead or behind schedule, for a challenge that's running. */
export function paceText(c: Pick<ChallengeCard, "startsOn" | "endsOn" | "kind"> & { joinedOn?: string | null }, p: Progress, today: string) {
  if (today < c.startsOn) return `Starts ${dayMonth(c.startsOn)}`;
  if (p.done >= p.goal) return c.kind === "bingo" ? "Full card" : "Goal reached";
  if (today > c.endsOn) return `Ended ${dayMonth(c.endsOn)}`;
  const days = daysLeft(c, today);
  const left = `${plural(days, "day")} left`;
  const toGo = p.goal - p.done;
  // "On track" would be a lie to someone who joined a year's goal in its last week.
  if (days <= 31 && toGo * 4 > days) return `${plural(toGo, unitOf(c.kind))} to go, ${left}`;
  const diff = Math.round(p.done - expectedByNow(c, p.goal, today));
  if (diff === 0) return `On track, ${left}`;
  return `${plural(Math.abs(diff), unitOf(c.kind))} ${diff > 0 ? "ahead" : "behind"}, ${left}`;
}
