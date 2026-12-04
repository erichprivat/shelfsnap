import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { user } from "@/db/schema";
import { makeUser, testDb, type TestDb } from "@/test/db";
import { deleteAccount } from "./account";
import { acceptInvite, inviteCodeOf, inviteesOf, INVITES_PER_READER, invitesLeft, personalInvite } from "./personal-invites";
import { updateProfile } from "./profile";

let db: TestDb;
let ada: string;
beforeEach(async () => {
  db = await testDb();
  ada = await makeUser(db, "Ada Quill");
});

const now = new Date();

describe("personal invite links", () => {
  it("gives each reader one stable code", async () => {
    const code = await inviteCodeOf(db, ada);
    expect(code).toMatch(/^[a-z2-9]{8}$/);
    expect(await inviteCodeOf(db, ada)).toBe(code);
    const bo = await makeUser(db, "Bo Ferren");
    expect(await inviteCodeOf(db, bo)).not.toBe(code);
  });

  it("names the inviter and counts who joined through the link", async () => {
    await updateProfile(db, ada, { name: "Ada Quill", handle: "ada_q", emblem: "owl", colour: "teal" });
    const code = await inviteCodeOf(db, ada);
    let invite = (await personalInvite(db, code.toUpperCase()))!;
    expect(invite).toMatchObject({ inviterId: ada, name: "Ada Quill", handle: "ada_q", plate: { initials: "AQ", emblem: "owl", colour: "teal" }, used: 0 });
    expect(invitesLeft(invite, false)).toBe(INVITES_PER_READER);

    const bo = await makeUser(db, "Bo Ferren");
    expect(await acceptInvite(db, bo, invite, now)).toBe("accepted");
    expect(await acceptInvite(db, bo, invite, now)).toBe("accepted");
    invite = (await personalInvite(db, code))!;
    expect(invite.used).toBe(1);
    expect(invitesLeft(invite, false)).toBe(INVITES_PER_READER - 1);
    expect(invitesLeft({ used: 99 }, true)).toBe(Infinity);
    expect((await inviteesOf(db, ada)).map((i) => i.name)).toEqual(["Bo Ferren"]);
  });

  it("doesn't credit the inviter, readers already here, or someone else's friend", async () => {
    const invite = (await personalInvite(db, await inviteCodeOf(db, ada)))!;
    expect(await acceptInvite(db, ada, invite, now)).toBe("own");
    const old = await makeUser(db, "Old Hand");
    await db.update(user).set({ createdAt: new Date(now.getTime() - 3 * 86_400_000) }).where(eq(user.id, old));
    expect(await acceptInvite(db, old, invite, now)).toBe("existing");
    const cy = await makeUser(db, "Cy");
    const other = (await personalInvite(db, await inviteCodeOf(db, cy)))!;
    const di = await makeUser(db, "Di");
    await acceptInvite(db, di, other, now);
    expect(await acceptInvite(db, di, invite, now)).toBe("existing");
    expect(await inviteesOf(db, ada)).toEqual([]);
  });

  it("ignores unknown codes, and survives the inviter leaving", async () => {
    expect(await personalInvite(db, "nope")).toBeNull();
    expect(await personalInvite(db, "zzzzzzzz")).toBeNull();
    const invite = (await personalInvite(db, await inviteCodeOf(db, ada)))!;
    const bo = await makeUser(db, "Bo Ferren");
    await acceptInvite(db, bo, invite, now);
    await deleteAccount(db, ada);
    expect((await db.query.user.findFirst({ where: eq(user.id, bo) }))!.invitedBy).toBeNull();
  });
});
