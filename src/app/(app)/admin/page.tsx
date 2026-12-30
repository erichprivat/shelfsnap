import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { ACTIVATION_BOOKS, readerStats, recentFeedback } from "@/domain/stats";
import { PageHead, Section } from "@/components/ui";
import { isAdmin, requireUser } from "@/server/auth";

export const metadata: Metadata = { title: "Readers" };

const day = (d: Date | null) => (d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "—");

export default async function AdminPage() {
  const user = await requireUser();
  if (!isAdmin(user.email)) notFound();
  const readers = await readerStats(db);
  const notes = await recentFeedback(db);
  const activated = readers.filter((r) => r.activated).length;
  const firstDay = readers.map((r) => r.booksFirstDay).sort((a, b) => a - b);
  const median = firstDay.length ? firstDay[Math.floor((firstDay.length - 1) / 2)] : 0;

  return (
    <div className="flex flex-col gap-10">
      <PageHead title="Readers" />
      <dl className="grid gap-3 sm:grid-cols-3">
        {[
          ["Readers", readers.length],
          [`Activated (${ACTIVATION_BOOKS}+ books on day one)`, readers.length ? `${activated} (${Math.round((activated / readers.length) * 100)}%)` : "—"],
          ["Median books on day one", median],
        ].map(([k, v]) => (
          <div key={k} className="drawer flex flex-col-reverse justify-end gap-1">
            <dd className="display num text-3xl">{v}</dd>
            <dt className="label">{k}</dt>
          </div>
        ))}
      </dl>
      <div className="drawer overflow-x-auto">
        <table className="w-full min-w-[40rem] text-left text-[15px]">
          <thead>
            <tr>
              {["Reader", "Joined", "Last seen", "Day one", "Books", "Snaps", "Imported", "Feedback"].map((h) => (
                <th key={h} className="py-2 pr-4 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="data">
            {readers.map((r) => (
              <tr key={r.email}>
                <td className="max-w-56 truncate py-2 pr-4 text-ink">{r.email}</td>
                <td className="py-2 pr-4">{day(r.joinedAt)}</td>
                <td className="py-2 pr-4">{day(r.lastSeenAt)}</td>
                <td className={`py-2 pr-4 ${r.activated ? "font-semibold" : ""}`}>{r.booksFirstDay}</td>
                <td className="py-2 pr-4">{r.books}</td>
                <td className="py-2 pr-4">{r.snaps}</td>
                <td className="py-2 pr-4">{r.imported}</td>
                <td className="py-2 pr-4">{r.feedback}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Section title="Latest feedback">
        {notes.length === 0 && <p>Nothing yet.</p>}
        <ul className="drawer flex flex-col gap-1.5 empty:hidden">
          {notes.map((n, i) => (
            <li key={i} className="flex flex-col gap-1 bg-paper p-3.5">
              <span className="data break-all">
                {[n.email, day(n.createdAt), n.page].filter(Boolean).join(", ")}
              </span>
              <p className="break-words whitespace-pre-line">{n.message}</p>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
