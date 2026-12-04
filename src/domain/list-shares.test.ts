import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { user } from "@/db/schema";
import { addBook, makeUser, testDb, type TestDb } from "@/test/db";
import { copySharedList, leaveSharedList, listsSharedWith, markShareSeen, shareListWith, shareListWithFriend, sharesOf, unshareListWith, unshareListWithFriend, visibleList } from "./list-shares";
import { respondToRequest, sendFriendRequest } from "./friends";
import { addToList, createList, listWithItems } from "./lists";

let db: TestDb;
let ada: string;
let bo: string;
const emailOf = async (id: string) => (await db.query.user.findFirst({ where: eq(user.id, id) }))!.email;

beforeEach(async () => {
  db = await testDb();
  ada = await makeUser(db, "Ada Quill");
  bo = await makeUser(db, "Bo Ferren");
});

async function adasList() {
  const l = await createList(db, ada, { name: "Winter", description: "Short days, long books." });
  for (const t of ["Mothwing", "Lantern Harbour"]) await addToList(db, ada, l.id, (await addBook(db, t, "X")).workId);
  return l;
}

describe("sharing a list with a friend", () => {
  it("shows the list in the friend's Lists, read with their own eyes", async () => {
    const l = await adasList();
    const boEmail = await emailOf(bo);
    await shareListWith(db, ada, l.id, `  ${boEmail.toUpperCase()} `);
    await shareListWith(db, ada, l.id, boEmail);
    expect(await sharesOf(db, ada, l.id)).toEqual([{ email: boEmail.toLowerCase(), friend: null }]);

    const shared = await listsSharedWith(db, bo);
    expect(shared).toEqual([expect.objectContaining({ id: l.id, name: "Winter", from: "Ada", seen: false })]);
    expect(shared[0]!.items).toHaveLength(2);
    expect((await visibleList(db, bo, l.id)).from).toBe("Ada");
    expect((await visibleList(db, ada, l.id)).from).toBeNull();

    await markShareSeen(db, bo, l.id);
    expect((await listsSharedWith(db, bo))[0]!.seen).toBe(true);
  });

  it("names an unnamed sharer by their address", async () => {
    const l = await adasList();
    await db.update(user).set({ name: "" }).where(eq(user.id, ada));
    await shareListWith(db, ada, l.id, await emailOf(bo));
    expect((await listsSharedWith(db, bo))[0]!.from).toBe(await emailOf(ada));
  });

  it("waits for an address that isn't on Readmoth yet", async () => {
    const l = await adasList();
    await shareListWith(db, ada, l.id, "newcomer@example.com");
    const later = await makeUser(db, "Cy Newcomer");
    await db.update(user).set({ email: "newcomer@example.com" }).where(eq(user.id, later));
    expect((await listsSharedWith(db, later)).map((s) => s.name)).toEqual(["Winter"]);
  });

  it("keeps lists private to the people they're shared with", async () => {
    const l = await adasList();
    await expect(visibleList(db, bo, l.id)).rejects.toThrow(/not found/i);
    await expect(shareListWith(db, bo, l.id, "x@example.com")).rejects.toThrow(/not found/i);
    await expect(shareListWith(db, ada, l.id, "not an email")).rejects.toThrow(/email address/);
    await expect(shareListWith(db, ada, l.id, await emailOf(ada))).rejects.toThrow(/your own/);
    await shareListWith(db, ada, l.id, await emailOf(bo));
    await unshareListWith(db, ada, l.id, await emailOf(bo));
    expect(await listsSharedWith(db, bo)).toEqual([]);
  });

  it("lets the friend copy it or remove it", async () => {
    const l = await adasList();
    await shareListWith(db, ada, l.id, await emailOf(bo));
    const copy = await copySharedList(db, bo, l.id);
    const mine = await listWithItems(db, { userId: bo, id: copy.id });
    expect(mine).toMatchObject({ name: "Winter", description: "Short days, long books.\n\nFrom Ada." });
    expect(mine.items.map((i) => i.work.title)).toEqual(["Mothwing", "Lantern Harbour"]);
    await expect(copySharedList(db, ada, l.id)).rejects.toThrow(/already your list/);

    await leaveSharedList(db, bo, l.id);
    expect(await listsSharedWith(db, bo)).toEqual([]);
    // Ada's list is untouched.
    expect((await listWithItems(db, { userId: ada, id: l.id })).items).toHaveLength(2);
  });
});

describe("sharing with a friend", () => {
  it("shares by friendship, and shows the friend rather than their address", async () => {
    const l = await adasList();
    await expect(shareListWithFriend(db, ada, l.id, bo)).rejects.toThrow(/share with friends/);
    await sendFriendRequest(db, ada, bo);
    await respondToRequest(db, bo, ada, true);
    await shareListWithFriend(db, ada, l.id, bo);
    expect(await sharesOf(db, ada, l.id)).toEqual([{ email: null, friend: expect.objectContaining({ id: bo, name: "Bo Ferren" }) }]);
    expect((await listsSharedWith(db, bo)).map((s) => s.name)).toEqual(["Winter"]);
    await unshareListWithFriend(db, ada, l.id, bo);
    expect(await sharesOf(db, ada, l.id)).toEqual([]);
  });
});
