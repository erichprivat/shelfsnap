import { and, eq, gte, isNotNull, isNull, lte, ne, or } from "drizzle-orm";
import type { DbLike } from "@/db";
import { copies, editions, user, works } from "@/db/schema";

/** A loan worth a nudge: due tomorrow or today, or overdue and not yet reminded about. */
export type DueLoan = { copyId: string; title: string; lentTo: string; dueBackAt: string };
export type ReminderBatch = { userId: string; email: string; loans: DueLoan[] };

/** Overdue loans older than this aren't reminded about. */
export const OVERDUE_DAYS = 14;

const addDays = (iso: string, days: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * Who should get a reminder today, one email per reader. A loan is reminded about once per due date:
 * moving the date makes it due a fresh reminder, and readers who turned reminders off are left out.
 */
export async function dueReminders(db: DbLike, today: string): Promise<ReminderBatch[]> {
  const rows = await db
    .select({
      copyId: copies.id,
      userId: copies.userId,
      email: user.email,
      title: works.title,
      lentTo: copies.lentTo,
      dueBackAt: copies.dueBackAt,
    })
    .from(copies)
    .innerJoin(user, eq(copies.userId, user.id))
    .innerJoin(editions, eq(copies.editionId, editions.id))
    .innerJoin(works, eq(editions.workId, works.id))
    .where(
      and(
        isNotNull(copies.lentTo),
        isNotNull(copies.dueBackAt),
        lte(copies.dueBackAt, addDays(today, 1)),
        // Long-overdue loans from before reminders existed don't all arrive at once.
        gte(copies.dueBackAt, addDays(today, -OVERDUE_DAYS)),
        or(isNull(copies.remindedFor), ne(copies.remindedFor, copies.dueBackAt)),
        eq(user.loanReminders, true),
      ),
    );
  const byUser = new Map<string, ReminderBatch>();
  for (const r of rows) {
    const batch = byUser.get(r.userId) ?? { userId: r.userId, email: r.email, loans: [] };
    batch.loans.push({ copyId: r.copyId, title: r.title, lentTo: r.lentTo!, dueBackAt: r.dueBackAt! });
    byUser.set(r.userId, batch);
  }
  for (const b of byUser.values()) b.loans.sort((a, c) => a.dueBackAt.localeCompare(c.dueBackAt));
  return [...byUser.values()];
}

/** Records that these loans were reminded about, for the due date they have now. */
export async function markReminded(db: DbLike, loans: DueLoan[]) {
  for (const l of loans) await db.update(copies).set({ remindedFor: l.dueBackAt }).where(and(eq(copies.id, l.copyId), eq(copies.dueBackAt, l.dueBackAt)));
}

const shortDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function when(dueBackAt: string, today: string) {
  if (dueBackAt === today) return "due back today";
  if (dueBackAt === addDays(today, 1)) return "due back tomorrow";
  return `was due back ${shortDate(dueBackAt)}`;
}

/** The email for one reader: a subject that says it all for one loan, a short list for several. */
export function reminderEmail(batch: ReminderBatch, today: string, appUrl: string) {
  const [first] = batch.loans;
  const subject =
    batch.loans.length === 1 ? `${first!.title} is ${when(first!.dueBackAt, today)}` : `${batch.loans.length} books you lent are due back`;
  const lines = batch.loans.map((l) => `• ${l.title}: with ${l.lentTo}, ${when(l.dueBackAt, today)}`);
  const text = [
    batch.loans.length === 1 ? `${first!.title} is with ${first!.lentTo} and ${when(first!.dueBackAt, today)}.` : "A few books you lent are due back:",
    ...(batch.loans.length === 1 ? [] : ["", ...lines]),
    "",
    `Mark one returned, or move its date: ${appUrl}/library?show=lent`,
    "",
    `You get this because you set a due date when lending. Turn these emails off on your account page: ${appUrl}/account`,
  ].join("\n");
  return { subject, text };
}
