import { beforeEach, describe, expect, it } from "vitest";
import { book, makeUser, testDb, type TestDb } from "@/test/db";
import { upsertBook } from "./catalogue";
import { handleIsFree, MAX_PAST_HANDLES, profileByHandle, readerName, suggestHandle, updateProfile } from "./profile";
import { setStatus } from "./reading";

let db: TestDb;
let me: string;
beforeEach(async () => {
  db = await testDb();
  me = await makeUser(db, "");
});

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
      badges: [{ id: "noir", tier: 1, genre: "Crime & mystery" }],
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

  it("suggests a free handle from the name, and never from the email", async () => {
    const other = await makeUser(db, "Bo Ferren");
    await updateProfile(db, other, { ...profile, handle: "lena_moor" });
    expect(await suggestHandle(db, { id: me, name: "Lena Moor" })).toBe("lena_moor2");
    const nameless = await suggestHandle(db, { id: "abcd-1234", name: "lena.moor@readmoth.test" });
    expect(nameless).toBe("reader_1234");
  });

  it("keeps a handle someone gave up for them, and sends old links to their new one", async () => {
    const other = await makeUser(db, "Bo Ferren");
    await updateProfile(db, me, { ...profile, handle: "first_one" });
    await updateProfile(db, me, { ...profile, handle: "second_one" });
    expect((await profileByHandle(db, "@First_One")).handle).toBe("second_one");
    expect(await handleIsFree(db, "first_one", other)).toBe(false);
    await expect(updateProfile(db, other, { ...profile, handle: "first_one" })).rejects.toThrow(/taken/);
    // Its owner can go back to it, and then the other one is kept instead.
    expect(await handleIsFree(db, "first_one", me)).toBe(true);
    await updateProfile(db, me, { ...profile, handle: "first_one" });
    expect((await profileByHandle(db, "second_one")).handle).toBe("first_one");
  });

  it("stops one reader from reserving handle after handle", async () => {
    for (let i = 0; i <= MAX_PAST_HANDLES; i++) await updateProfile(db, me, { ...profile, handle: `name_${i}` });
    await expect(updateProfile(db, me, { ...profile, handle: "one_more" })).rejects.toThrow(/Go back to one/);
    await expect(updateProfile(db, me, { ...profile, handle: "name_3" })).resolves.toMatchObject({ handle: "name_3" });
  });

  it("names readers who haven't set a profile, without their email", async () => {
    expect(readerName({ name: "ada@example.com", handle: null })).toBe("A reader");
    expect(readerName({ name: "", handle: "ada_q" })).toBe("@ada_q");
    await expect(profileByHandle(db, "nobody")).rejects.toThrow(/not found/i);
  });
});
