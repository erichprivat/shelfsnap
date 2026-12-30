import { inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { user } from "@/db/schema";
import type { ClaudeLimits } from "@/domain/usage";
import { adminEmails, isAdmin } from "./access";

/** What admins use doesn't come out of the budget the other readers share. */
export async function adminIds() {
  const emails = adminEmails();
  if (emails.length === 0) return [];
  return (await db.select({ id: user.id }).from(user).where(inArray(sql`lower(${user.email})`, emails))).map((u) => u.id);
}

/** Admins can have Claude read photos and work out challenges as often as they like. */
export async function claudeLimits(reader: { email: string }): Promise<ClaudeLimits> {
  return { unlimited: isAdmin(reader.email), except: await adminIds() };
}
