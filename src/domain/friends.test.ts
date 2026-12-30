import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { copies, friendships, user } from "@/db/schema";
import { addBook, makeUser, testDb, type TestDb } from "@/test/db";
import { deleteAccount } from "./account";
import { addCopy, lendCopy } from "./copies";
import { befriend, blockedBy, blockReader, friendsActivity, friendsOverview, readingOf, relationTo, removeFriendship, respondToRequest, sendFriendRequest, sendFriendRequestByHandle, unblockReader } from "./friends";
import { acceptInvite, inviteCodeOf, personalInvite } from "./personal-invites";
import { addToList, createList } from "./lists";
import { listsSharedWith, shareListWith, shareListWithFriend, sharesOf, visibleList } from "./list-shares";
import { profileByHandle, updateProfile } from "./profile";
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
    await updateProfile(db, bo, { name: "Bo Ferren", handle: "bo_f" });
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

describe("requests that cross", () => {
  it("make one friendship, not two rows", async () => {
    await Promise.all([sendFriendRequest(db, ada, bo), sendFriendRequest(db, bo, ada)]);
    expect(await db.select().from(friendships)).toHaveLength(1);
    expect(await relationTo(db, ada, bo)).toBe("friends");
  });

  it("need a name, so nobody gets a request from no one", async () => {
    await db.update(user).set({ name: "" }).where(eq(user.id, ada));
    await expect(sendFriendRequest(db, ada, bo)).rejects.toThrow(/Add your name/);
  });

  it("reach a reader by a handle they've since changed", async () => {
    await updateProfile(db, bo, { name: "Bo Ferren", handle: "bo_old" });
    await updateProfile(db, bo, { name: "Bo Ferren", handle: "bo_new" });
    expect(await sendFriendRequestByHandle(db, ada, "bo_old")).toEqual({ id: bo, relation: "sent" });
  });
});

describe("ending a friendship", () => {
  const share = async (from: string, to: string) => {
    const l = await createList(db, from, { name: "Winter" });
    await addToList(db, from, l.id, (await addBook(db, "Mothwing", "X")).workId);
    await shareListWithFriend(db, from, l.id, to);
    return l.id;
  };

  it("stops shared lists both ways, and never turns a friend into their address", async () => {
    await befriend(db, ada, bo);
    const [hers, his] = [await share(ada, bo), await share(bo, ada)];
    await removeFriendship(db, bo, ada);
    expect(await sharesOf(db, ada, hers)).toEqual([]);
    expect(await sharesOf(db, bo, his)).toEqual([]);
    expect(await listsSharedWith(db, bo)).toEqual([]);
    await expect(visibleList(db, ada, his)).rejects.toThrow(/not found/i);
  });

  it("leaves lists shared with other people alone", async () => {
    const cy = await makeUser(db, "Cy");
    await befriend(db, ada, bo);
    await befriend(db, ada, cy);
    const l = await share(ada, bo);
    await shareListWithFriend(db, ada, l, cy);
    await removeFriendship(db, ada, bo);
    expect((await sharesOf(db, ada, l)).map((s) => s.friend?.name)).toEqual(["Cy"]);
  });
});

describe("blocking", () => {
  const emailOf = async (id: string) => (await db.query.user.findFirst({ where: eq(user.id, id) }))!.email;
  beforeEach(async () => {
    await updateProfile(db, ada, { name: "Ada Quill", handle: "ada_q" });
    await updateProfile(db, bo, { name: "Bo Ferren", handle: "bo_f" });
  });

  it("ends the friendship and hides each from the other, without saying so", async () => {
    await befriend(db, ada, bo);
    await blockReader(db, ada, bo);
    await blockReader(db, ada, bo);
    expect(await relationTo(db, ada, bo)).toBe("blocked");
    expect(await relationTo(db, bo, ada)).toBe("none");
    expect((await friendsOverview(db, bo)).friends).toEqual([]);
    expect((await blockedBy(db, ada)).map((r) => r.name)).toEqual(["Bo Ferren"]);
    expect(await blockedBy(db, bo)).toEqual([]);
    await expect(profileByHandle(db, "ada_q", bo)).rejects.toThrow(/not found/i);
    // The one who blocked still finds them, to lift it.
    expect((await profileByHandle(db, "bo_f", ada)).name).toBe("Bo Ferren");
  });

  it("stops requests either way, with the same answer as for a handle nobody has", async () => {
    await blockReader(db, ada, bo);
    await expect(sendFriendRequestByHandle(db, bo, "ada_q")).rejects.toThrow("@ada_q not found");
    await expect(sendFriendRequest(db, bo, ada)).rejects.toThrow(/not found/i);
    await expect(sendFriendRequest(db, ada, bo)).rejects.toThrow(/Unblock them first/);
    await befriend(db, ada, bo);
    expect(await db.select().from(friendships)).toEqual([]);
  });

  it("hides lists shared by address, before or after", async () => {
    const l = await createList(db, bo, { name: "Winter" });
    await shareListWith(db, bo, l.id, await emailOf(ada));
    expect(await listsSharedWith(db, ada)).toHaveLength(1);
    await blockReader(db, ada, bo);
    await shareListWith(db, bo, l.id, await emailOf(ada));
    expect(await listsSharedWith(db, ada)).toEqual([]);
    await expect(visibleList(db, ada, l.id)).rejects.toThrow(/not found/i);
  });

  it("keeps a loan on the books but unlinks the account", async () => {
    await befriend(db, ada, bo);
    const c = await addCopy(db, ada, { editionId: (await addBook(db, "Mothwing", "X")).editionId });
    await lendCopy(db, ada, c.id, { to: "", friendId: bo });
    await blockReader(db, bo, ada);
    expect(await db.query.copies.findFirst({ where: eq(copies.id, c.id) })).toMatchObject({ lentTo: "Bo Ferren", lentToUser: null });
  });

  it("can be lifted, which makes them strangers again", async () => {
    await blockReader(db, ada, bo);
    await unblockReader(db, bo, ada);
    expect(await relationTo(db, ada, bo)).toBe("blocked");
    await unblockReader(db, ada, bo);
    expect(await relationTo(db, ada, bo)).toBe("none");
    expect(await sendFriendRequest(db, bo, ada)).toBe("sent");
  });
});
