import { and, eq, ne } from "drizzle-orm";
import type { DbLike } from "@/db";
import { blocks, pastHandles, user } from "@/db/schema";
import { BADGE_BY_ID, badgesFor } from "./badges";
import { conflict, invalid, notFound } from "./errors";

import { mothOf } from "./moths";
import type { MothSpec } from "@/lib/moth";

export const MAX_NAME = 40;
export const MAX_BIO = 160;
export const MAX_GENRES = 5;
const HANDLE = /^[a-z0-9_]{3,20}$/;
// Paths and words that would read as Readmoth speaking.
const RESERVED = new Set(["admin", "readmoth", "support", "help", "me", "you", "settings", "account", "profile", "official", "moderator", "staff", "null", "undefined"]);

export type ProfileInput = { name: string; handle: string; bio?: string | null; genres?: string[] };

type UserRow = typeof user.$inferSelect;

/** The name to show for a reader: their own, else their handle. Never their email. */
export function readerName(u: Pick<UserRow, "name" | "handle">) {
  const name = u.name?.trim();
  if (name && !name.includes("@")) return name;
  return u.handle ? `@${u.handle}` : "A reader";
}

/** A first name for lists and leaderboards: "Ada", or "@ada_q" for a reader with only a handle. */
export function shortName(u: Pick<UserRow, "name" | "handle">) {
  const full = readerName(u);
  return full.startsWith("@") || full === "A reader" ? full : full.split(/\s+/)[0]!;
}

export const profileIsSet = (u: Pick<UserRow, "handle">) => Boolean(u.handle);

export function normaliseHandle(raw: string) {
  return raw.trim().replace(/^@/, "").toLowerCase();
}

function validHandle(raw: string) {
  const handle = normaliseHandle(raw);
  if (!HANDLE.test(handle)) throw invalid("A handle is 3–20 letters, numbers or underscores");
  if (RESERVED.has(handle)) throw invalid("That handle is reserved. Try another");
  return handle;
}

export async function handleIsFree(db: DbLike, raw: string, exceptUserId?: string) {
  const handle = normaliseHandle(raw);
  if (!HANDLE.test(handle) || RESERVED.has(handle)) return false;
  const taken = await db.query.user.findFirst({
    where: exceptUserId ? and(eq(user.handle, handle), ne(user.id, exceptUserId)) : eq(user.handle, handle),
    columns: { id: true },
  });
  if (taken) return false;
  // A handle someone gave up stays theirs, so an old link never leads to somebody else.
  const past = await db.query.pastHandles.findFirst({ where: eq(pastHandles.handle, handle) });
  return !past || (exceptUserId !== undefined && past.userId === exceptUserId);
}

/** The reader a handle belongs to, or belonged to before they changed it. */
export async function userByHandle(db: DbLike, raw: string) {
  const handle = normaliseHandle(raw);
  if (!handle) return null;
  const now = await db.query.user.findFirst({ where: eq(user.handle, handle) });
  if (now) return now;
  const past = await db.query.pastHandles.findFirst({ where: eq(pastHandles.handle, handle) });
  if (!past?.userId) return null;
  return (await db.query.user.findFirst({ where: eq(user.id, past.userId) })) ?? null;
}

/** A few characters that differ between nameless readers. */
const userTail = (id: string) => id.replace(/[^a-z0-9]/gi, "").slice(-4).toLowerCase();

/** A free handle based on the reader's name, for the profile form to start from. Never on their email: handles are public. */
export async function suggestHandle(db: DbLike, u: Pick<UserRow, "id" | "name">) {
  const base =
    (u.name && !u.name.includes("@") ? u.name : `reader ${userTail(u.id)}`)
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 16) || "reader";
  const padded = base.length < 3 ? `${base}_reads` : base;
  for (let i = 0; i < 50; i++) {
    const candidate = i === 0 ? padded : `${padded.slice(0, 16)}${i + 1}`;
    if (await handleIsFree(db, candidate, u.id)) return candidate;
  }
  return null;
}

/** Handles one reader can have given up; past that they pick one of their old ones. */
export const MAX_PAST_HANDLES = 10;

export async function updateProfile(db: DbLike, userId: string, input: ProfileInput) {
  const name = input.name.replace(/\s+/g, " ").trim();
  if (!name) throw invalid("Add the name friends know you by");
  if (name.length > MAX_NAME) throw invalid(`Keep your name under ${MAX_NAME} characters`);
  if (name.includes("@")) throw invalid("Use a name rather than an email address");
  const handle = validHandle(input.handle);
  const bio = input.bio?.replace(/\s+/g, " ").trim() || null;
  if (bio && bio.length > MAX_BIO) throw invalid(`Keep the line under ${MAX_BIO} characters`);
  const genres = [...new Set((input.genres ?? []).filter((g) => BADGE_BY_ID.has(g)))].slice(0, MAX_GENRES);
  return db.transaction(async (tx) => {
    const me = await tx.query.user.findFirst({ where: eq(user.id, userId), columns: { handle: true } });
    if (!me) throw notFound("Account");
    if (!(await handleIsFree(tx, handle, userId))) throw conflict(`@${handle} is taken. Try another`);
    if (me.handle !== handle) {
      await tx.delete(pastHandles).where(eq(pastHandles.handle, handle));
      if (me.handle) {
        if ((await tx.$count(pastHandles, eq(pastHandles.userId, userId))) >= MAX_PAST_HANDLES) throw invalid("You've changed your handle many times. Go back to one you had before");
        await tx.insert(pastHandles).values({ handle: me.handle, userId }).onConflictDoUpdate({ target: pastHandles.handle, set: { userId } });
      }
    }
    const [row] = await tx.update(user).set({ name, handle, bio, favoriteGenres: genres }).where(eq(user.id, userId)).returning();
    return row!;
  });
}

export type PublicProfile = {
  userId: string;
  name: string;
  handle: string;
  moth: MothSpec;
  bio: string | null;
  genres: { id: string; genre: string }[];
  badges: { id: string; tier: number; genre: string }[];
  since: string;
};

/**
 * What any signed-in reader may see of someone: what they wrote about themselves, their moth
 * (drawn from how many books of each genre they've read) and the badges they've earned. Their library, reading and lists stay private.
 * An old handle finds them under their current one. A viewer they blocked finds nobody.
 */
export async function profileByHandle(db: DbLike, raw: string, viewerId?: string): Promise<PublicProfile> {
  const u = await userByHandle(db, raw);
  if (!u || !u.handle) throw notFound("Reader");
  if (viewerId && (await db.query.blocks.findFirst({ where: and(eq(blocks.userId, u.id), eq(blocks.blockedId, viewerId)) }))) throw notFound("Reader");
  const badges = (await badgesFor(db, u.id))
    .filter((b) => b.tier > 0)
    .sort((a, b) => b.tier - a.tier || b.count - a.count)
    .map((b) => {
      const def = BADGE_BY_ID.get(b.id)!;
      return { id: b.id, tier: b.tier, genre: def.genre };
    });
  return {
    userId: u.id,
    name: readerName(u),
    handle: u.handle,
    moth: await mothOf(db, u.id),
    bio: u.bio,
    genres: u.favoriteGenres.filter((g) => BADGE_BY_ID.has(g)).map((g) => ({ id: g, genre: BADGE_BY_ID.get(g)!.genre })),
    badges,
    since: u.createdAt.toISOString().slice(0, 7),
  };
}
