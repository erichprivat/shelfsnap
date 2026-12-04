import { timingSafeEqual } from "node:crypto";
import { runLoanReminders } from "@/server/reminders";

export const dynamic = "force-dynamic";

const matches = (given: string, secret: string) => {
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
};

/**
 * Called once a day by a scheduled job, which also wakes the machine if it has stopped.
 * Needs `Authorization: Bearer <CRON_SECRET>`.
 */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "Not configured" }, { status: 503 });
  const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!matches(given, secret)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  return Response.json(await runLoanReminders());
}
