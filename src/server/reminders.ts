import { db } from "@/db";
import { todayUtc } from "@/domain/dates";
import { dueReminders, markReminded, reminderEmail } from "@/domain/loan-reminders";
import { sendLoanReminderEmail } from "./email";

let running = false;

/** Emails every reader with a loan coming due, then records it so nobody hears twice. */
export async function runLoanReminders(now = new Date()) {
  // The daily sweep and the scheduled call can meet; one run at a time.
  if (running) return { sent: 0, failed: 0, skipped: true };
  running = true;
  try {
    const today = todayUtc(now);
    const appUrl = (process.env.BETTER_AUTH_URL ?? "https://readmoth.app").replace(/\/$/, "");
    let sent = 0;
    let failed = 0;
    for (const batch of await dueReminders(db, today)) {
      try {
        await sendLoanReminderEmail(batch.email, reminderEmail(batch, today, appUrl));
        await markReminded(db, batch.loans);
        sent++;
      } catch (e) {
        failed++;
        console.error("Loan reminder failed", e instanceof Error ? e.message : e);
      }
    }
    return { sent, failed, skipped: false };
  } finally {
    running = false;
  }
}
