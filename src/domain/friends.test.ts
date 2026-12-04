import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { copies, friendships } from "@/db/schema";
import { addBook, makeUser, testDb, type TestDb } from "@/test/db";
import { deleteAccount } from "./account";
import { addCopy, lendCopy } from "./copies";
import { friendsActivity, friendsOverview, readingOf, relationTo, removeFriendship, respondToRequest, sendFriendRequest, sendFriendRequestByHandle } from "./friends";
import { acceptInvite, inviteCodeOf, personalInvite } from "./personal-invites";
import { updateProfile } from "./profile";
import { setStatus } from "./reading";

let db: TestDb;
let ada: string;
let bo: string;
beforeEach(async () => {
  db = await testDb();
  ada = await makeUser(db, "Ada Quill");
  bo = await makeUser(db, "Bo Ferren");
});

describe("friends", () => {
  it("asks, accepts, and shows both sides", async () => {
    expect(await relationTo(db, ada, bo)).toBe("none");
    expect(await sendFriendRequest(db, ada, bo)).toBe("sent");
    expect(await sendFriendRequest(db, ada, bo)).toBe("sent");
    expect(await relationTo(db, ada, bo)).toBe("sent");
    expect(await relationTo(db, bo, ada)).toBe("received");
    expect((await friendsOverview(db, bo)).received.map((r) => r.name)).toEqual(["Ada Quill"]);
    expect((await friendsOverview(db, ada)).sent.map((r) => r.name)).toEqual(["Bo Ferren"]);

    await respondToRequest(db, bo, ada, true);
    expect(await relationTo(db, ada, bo)).toBe("friends");
    const overview = await friendsOverview(db, ada);
    expect(overview.friends.map((f) => f.name)).toEqual(["Bo Ferren"]);
    expect(overview.sent).toEqual([]);
  });

  it("makes two requests to each other a friendship, and lets either side decline or leave", async () => {
    await sendFriendRequest(db, ada, bo);
    expect(await sendFriendRequest(db, bo, ada)).toBe("friends");
    await removeFriendship(db, bo, ada);
    expect(await relationTo(db, ada, bo)).toBe("none");
    await sendFriendRequest(db, ada, bo);
    await respondToRequest(db, bo, ada, false);
    expect(await relationTo(db, ada, bo)).toBe("none");
    await expect(respondToRequest(db, bo, ada, true)).rejects.toThrow(/not found/i);
    await expect(sendFriendRequest(db, ada, ada)).rejects.toThrow(/That's you/);
  });

  it("finds a reader by handle", async () => {
    await updateProfile(db, bo, { name: "Bo Ferren", handle: "bo_f", emblem: "key", colour: "navy" });
    expect(await sendFriendRequestByHandle(db, ada, "@BO_F")).toEqual({ id: bo, relation: "sent" });
    await expect(sendFriendRequestByHandle(db, ada, "@nobody")).rejects.toThrow(/not found/i);
  });

  it("makes an inviter and the reader they brought in friends", async () => {
    const cy = await makeUser(db, "Cy");
    await acceptInvite(db, cy, (await personalInvite(db, await inviteCodeOf(db, ada)))!);
    expect(await relationTo(db, ada, cy)).toBe("friends");
  });

  it("shares what a friend is reading and just finished", async () => {
    const now = new Date("2026-12-04T12:00:00Z");
    const a = await addBook(db, "Mothwing", "Ada Quill");
    const b = await addBook(db, "Lantern Harbour", "Bo Ferren");
    await setStatus(db, ada, a.workId, "reading", { date: "2026-12-01", now });
    await setStatus(db, ada, b.workId, "read", { date: "2026-11-20", now });
    expect(await readingOf(db, ada)).toEqual({
      now: [{ workId: a.workId, title: "Mothwing", author: "Ada Quill" }],
      finished: [{ workId: b.workId, title: "Lantern Harbour", author: "Bo Ferren", finishedAt: "2026-11-20" }],
    });
  });

  it("keeps a friend's loan when the borrower deletes their account", async () => {
    await sendFriendRequest(db, ada, bo);
    await respondToRequest(db, bo, ada, true);
    const c = await addCopy(db, ada, { editionId: (await addBook(db, "Mothwing", "X")).editionId });
    await lendCopy(db, ada, c.id, { to: "", friendId: bo }, new Date("2026-12-04T12:00:00Z"));
    await deleteAccount(db, bo);
    expect(await db.query.copies.findFirst({ where: eq(copies.id, c.id) })).toMatchObject({ lentTo: "Bo Ferren", lentToUser: null });
  });

  it("goes when an account is deleted", async () => {
    await sendFriendRequest(db, ada, bo);
    await respondToRequest(db, bo, ada, true);
    await deleteAccount(db, ada);
    expect(await db.select().from(friendships).where(eq(friendships.addresseeId, bo))).toEqual([]);
  });
});

describe("friends' activity", () => {
  const today = "2026-12-04";
  const now = new Date(`${today}T12:00:00Z`);
  const befriended = async () => {
    await sendFriendRequest(db, ada, bo);
    await respondToRequest(db, bo, ada, true);
  };

  it("lists what friends started and finished lately, newest first, one line per book", async () => {
    await befriended();
    const a = await addBook(db, "Mothwing", "Ada Quill");
    const b = await addBook(db, "Lantern Harbour", "Bo Ferren");
    const old = await addBook(db, "Long Ago", "X");
    await setStatus(db, bo, a.workId, "reading", { date: "2026-11-28", now });
    await setStatus(db, bo, a.workId, "read", { date: "2026-12-02", now });
    await setStatus(db, bo, b.workId, "reading", { date: "2026-12-03", now });
    await setStatus(db, bo, old.workId, "read", { date: "2026-09-01", now });
    const feed = await friendsActivity(db, ada, today);
    expect(feed.map((f) => [f.reader.name, f.kind, f.title, f.on])).toEqual([
      ["Bo Ferren", "started", "Lantern Harbour", "2026-12-03"],
      ["Bo Ferren", "finished", "Mothwing", "2026-12-02"],
    ]);
  });

  it("shows nothing from people who aren't friends", async () => {
    const a = await addBook(db, "Mothwing", "Ada Quill");
    await setStatus(db, bo, a.workId, "read", { date: "2026-12-02", now });
    expect(await friendsActivity(db, ada, today)).toEqual([]);
    await sendFriendRequest(db, ada, bo);
    expect(await friendsActivity(db, ada, today)).toEqual([]);
  });
});
