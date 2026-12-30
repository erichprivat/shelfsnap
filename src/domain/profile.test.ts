import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { user } from "@/db/schema";
import { book, makeUser, testDb, type TestDb } from "@/test/db";
import { upsertBook } from "./catalogue";
import { handleIsFree, profileByHandle, readerName, suggestHandle, updateProfile } from "./profile";
import { setStatus } from "./reading";

let db: TestDb;
let me: string;
beforeEach(async () => {
  db = await testDb();
  me = await makeUser(db, "");
});

const row = async (id = me) => (await db.query.user.findFirst({ where: eq(user.id, id) }))!;
const profile = { name: "Ada Quill", handle: "@Ada_Q", bio: "  Reads   in the bath. ", genres: ["noir", "nouveau", "nope"] };

describe("profiles", () => {
  it("saves a profile and shows it under a handle", async () => {
    const saved = await updateProfile(db, me, profile);
    expect(saved).toMatchObject({ name: "Ada Quill", handle: "ada_q", bio: "Reads in the bath.", favoriteGenres: ["noir", "nouveau"] });
    const whodunnit = await upsertBook(db, book("The Lamp Murders", "Bo Ferren", undefined, { subjects: ["Detective and mystery stories"] }));
    await setStatus(db, me, whodunnit.workId, "read", { date: "2026-11-01" });
    const p = await profileByHandle(db, "@ADA_Q");
    expect(p).toMatchObject({
      name: "Ada Quill",
      handle: "ada_q",
      moth: expect.objectContaining({ read: 1, lead: "cri" }),
      genres: [{ id: "noir", genre: "Crime & mystery" }, { id: "nouveau", genre: "Fantasy" }],
      badges: [{ id: "noir", tier: 1, tierName: "Sketch", art: "Noir", genre: "Crime & mystery" }],
    });
  });

  it("refuses taken, reserved and odd handles, and email-like names", async () => {
    const other = await makeUser(db, "Bo Ferren");
    await updateProfile(db, other, { ...profile, handle: "bo" + "_f" });
    await expect(updateProfile(db, me, { ...profile, handle: "bo_f" })).rejects.toThrow(/taken/);
    await expect(updateProfile(db, me, { ...profile, handle: "admin" })).rejects.toThrow(/reserved/);
    await expect(updateProfile(db, me, { ...profile, handle: "a b" })).rejects.toThrow(/3–20/);
    await expect(updateProfile(db, me, { ...profile, name: "ada@example.com" })).rejects.toThrow(/rather than an email/);
    expect(await handleIsFree(db, "bo_f")).toBe(false);
    expect(await handleIsFree(db, "bo_f", other)).toBe(true);
  });

  it("suggests a free handle from the name or the email", async () => {
    const u = await row();
    await db.update(user).set({ email: "jo.ann-lie@example.com" }).where(eq(user.id, me));
    expect(await suggestHandle(db, { ...u, email: "jo.ann-lie@example.com" })).toBe("jo_ann_lie");
    const other = await makeUser(db, "Bo Ferren");
    await updateProfile(db, other, { ...profile, handle: "jose_luis" });
    expect(await suggestHandle(db, { id: me, name: "José Luis", email: "x@example.com" })).toBe("jose_luis2");
  });

  it("names readers who haven't set a profile, without their email", async () => {
    expect(readerName({ name: "ada@example.com", handle: null })).toBe("A reader");
    expect(readerName({ name: "", handle: "ada_q" })).toBe("@ada_q");
    await expect(profileByHandle(db, "nobody")).rejects.toThrow(/not found/i);
  });
});
