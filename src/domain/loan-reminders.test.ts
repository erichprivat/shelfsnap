import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { user } from "@/db/schema";
import { addBook, makeUser, testDb, type TestDb } from "@/test/db";
import { addCopy, changeDueDate, lendCopy, returnCopy } from "./copies";
import { dueReminders, markReminded, reminderEmail } from "./loan-reminders";

let db: TestDb;
let me: string;
beforeEach(async () => {
  db = await testDb();
  me = await makeUser(db, "Ada Quill");
});

const today = "2026-12-10";
const now = new Date(`${today}T12:00:00Z`);
const lend = async (title: string, to: string, dueBack: string, owner = me) => {
  const c = await addCopy(db, owner, { editionId: (await addBook(db, title, "X")).editionId });
  await lendCopy(db, owner, c.id, { to, on: "2026-09-01", dueBack }, now);
  return c;
};

describe("loan reminders", () => {
  it("picks loans due tomorrow, today or recently overdue, once per due date", async () => {
    await lend("Tomorrow", "Ola", "2026-12-11");
    await lend("Today", "Kari", today);
    const late = await lend("Late", "Per", "2026-12-01");
    await lend("Next week", "Ida", "2026-12-17");
    await lend("Long gone", "Siv", "2026-10-01");
    const [batch, ...rest] = await dueReminders(db, today);
    expect(rest).toEqual([]);
    expect(batch!.loans.map((l) => l.title)).toEqual(["Late", "Today", "Tomorrow"]);

    await markReminded(db, batch!.loans);
    expect(await dueReminders(db, today)).toEqual([]);
    // A new due date earns a new reminder when it comes round.
    await changeDueDate(db, me, late.id, "2026-12-11");
    expect((await dueReminders(db, today))[0]!.loans.map((l) => l.title)).toEqual(["Late"]);
  });

  it("starts fresh when a book comes back and goes out again", async () => {
    const c = await lend("Mothwing", "Ola", today);
    await markReminded(db, (await dueReminders(db, today))[0]!.loans);
    await returnCopy(db, me, c.id);
    await lendCopy(db, me, c.id, { to: "Kari", on: "2026-12-01", dueBack: today }, now);
    expect((await dueReminders(db, today))[0]!.loans).toEqual([expect.objectContaining({ lentTo: "Kari" })]);
  });

  it("leaves out readers who turned reminders off, and keeps each reader's loans apart", async () => {
    const bo = await makeUser(db, "Bo Ferren");
    await lend("Mine", "Ola", today);
    await lend("Bo's", "Kari", today, bo);
    expect((await dueReminders(db, today)).map((b) => b.loans.map((l) => l.title))).toEqual(expect.arrayContaining([["Mine"], ["Bo's"]]));
    await db.update(user).set({ loanReminders: false }).where(eq(user.id, bo));
    expect((await dueReminders(db, today)).map((b) => b.userId)).toEqual([me]);
  });

  it("writes one clear email", () => {
    const one = reminderEmail({ userId: me, email: "ada@example.com", loans: [{ copyId: "1", title: "Dune", lentTo: "Ola", dueBackAt: "2026-12-11" }] }, today, "https://readmoth.app");
    expect(one.subject).toBe("Dune is due back tomorrow");
    expect(one.text).toContain("Dune is with Ola and due back tomorrow.");
    expect(one.text).toContain("https://readmoth.app/account");
    const two = reminderEmail(
      { userId: me, email: "ada@example.com", loans: [{ copyId: "1", title: "Dune", lentTo: "Ola", dueBackAt: "2026-12-05" }, { copyId: "2", title: "Stoner", lentTo: "Kari", dueBackAt: today }] },
      today,
      "https://readmoth.app",
    );
    expect(two.subject).toBe("2 books you lent are due back");
    expect(two.text).toContain("• Dune: with Ola, was due back 5 Dec");
    expect(two.text).toContain("• Stoner: with Kari, due back today");
  });
});
