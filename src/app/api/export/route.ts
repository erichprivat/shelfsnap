import type { NextRequest } from "next/server";
import { db } from "@/db";
import { exportLibraryCsv } from "@/domain/account";
import { exportBackup } from "@/domain/account-backup";
import { getSession } from "@/server/auth";

const file = (body: string, type: string, name: string) =>
  new Response(body, {
    headers: { "Content-Type": `${type}; charset=utf-8`, "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });

/** The library as a CSV other book apps read, or with ?format=json everything Readmoth keeps. */
export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return new Response("Sign in to export your library", { status: 401 });
  const date = new Date().toISOString().slice(0, 10);
  if (request.nextUrl.searchParams.get("format") === "json") {
    return file(JSON.stringify(await exportBackup(db, session.user.id), null, 2), "application/json", `readmoth-backup-${date}.json`);
  }
  // The byte order mark tells Excel it's UTF-8.
  return file(`\uFEFF${await exportLibraryCsv(db, session.user.id)}`, "text/csv", `readmoth-library-${date}.csv`);
}
