import { and, eq, ne } from "drizzle-orm";
import type { DbLike } from "@/db";
import { user } from "@/db/schema";
import { BADGE_BY_ID, badgesFor, TIERS } from "./badges";
import { conflict, invalid, notFound } from "./errors";

/**
 * A reader's profile is a bookplate: the ex-libris stamp pasted inside a book's cover. It carries an
 * emblem, a colour and their initials, so friends recognise each other without photos.
 */
import { EMBLEMS, PLATE_COLOURS, type Emblem, type PlateColour } from "@/lib/plates";

export { EMBLEMS, PLATE_COLOURS, type Emblem, type PlateColour };

export const MAX_NAME = 40;
export const MAX_BIO = 160;
export const MAX_GENRES = 5;
const HANDLE = /^[a-z0-9_]{3,20}$/;
// Paths and words that would read as Readmoth speaking.
const RESERVED = new Set(["admin", "readmoth", "support", "help", "me", "you", "settings", "account", "profile", "official", "moderator", "staff", "null", "undefined"]);

export type { Plate } from "@/lib/plates";
import type { Plate } from "@/lib/plates";
export type ProfileInput = { name: string; handle: string; emblem: string; colour: string; bio?: string | null; genres?: string[] };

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

export function initialsOf(name: string) {
  const words = name.replace(/^@/, "").split(/[\s_.-]+/).filter(Boolean);
  const letters = words.length > 1 ? words[0]![0]! + words.at(-1)![0]! : (words[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

/** Every reader has a plate, even before they choose one: picked from their id, so it never changes on its own. */
export function plateOf(u: Pick<UserRow, "id" | "name" | "handle" | "plateEmblem" | "plateColour">): Plate {
  let h = 0;
  for (const ch of u.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const colours = Object.keys(PLATE_COLOURS) as PlateColour[];
  const emblem = (EMBLEMS as readonly string[]).includes(u.plateEmblem ?? "") ? (u.plateEmblem as Emblem) : EMBLEMS[h % EMBLEMS.length]!;
  const colour = u.plateColour && u.plateColour in PLATE_COLOURS ? (u.plateColour as PlateColour) : colours[(h >>> 3) % colours.length]!;
  const name = readerName(u);
  // No name or handle yet: the emblem alone.
  return { initials: name === "A reader" ? "" : initialsOf(name), emblem, colour };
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
  return !taken;
}

/** A free handle based on the reader's name (or email), for the profile form to start from. */
export async function suggestHandle(db: DbLike, u: Pick<UserRow, "id" | "name" | "email">) {
  const base =
    (u.name && !u.name.includes("@") ? u.name : u.email.split("@")[0]!)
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

export async function updateProfile(db: DbLike, userId: string, input: ProfileInput) {
  const name = input.name.replace(/\s+/g, " ").trim();
  if (!name) throw invalid("Add the name friends know you by");
  if (name.length > MAX_NAME) throw invalid(`Keep your name under ${MAX_NAME} characters`);
  if (name.includes("@")) throw invalid("Use a name rather than an email address");
  const handle = validHandle(input.handle);
  if (!(await handleIsFree(db, handle, userId))) throw conflict(`@${handle} is taken. Try another`);
  if (!(EMBLEMS as readonly string[]).includes(input.emblem)) throw invalid("Pick an emblem");
  if (!(input.colour in PLATE_COLOURS)) throw invalid("Pick a colour");
  const bio = input.bio?.replace(/\s+/g, " ").trim() || null;
  if (bio && bio.length > MAX_BIO) throw invalid(`Keep the line under ${MAX_BIO} characters`);
  const genres = [...new Set((input.genres ?? []).filter((g) => BADGE_BY_ID.has(g)))].slice(0, MAX_GENRES);
  const [row] = await db
    .update(user)
    .set({ name, handle, plateEmblem: input.emblem, plateColour: input.colour, bio, favoriteGenres: genres })
    .where(eq(user.id, userId))
    .returning();
  if (!row) throw notFound("Account");
  return row;
}

export type PublicProfile = {
  userId: string;
  name: string;
  handle: string;
  plate: Plate;
  bio: string | null;
  genres: { id: string; genre: string }[];
  badges: { id: string; tier: number; tierName: string; art: string; genre: string }[];
  since: string;
};

/**
 * What any signed-in reader may see of someone: what they chose to put on their bookplate and the
 * badges they've earned. Their library, reading and lists stay private.
 */
export async function profileByHandle(db: DbLike, raw: string): Promise<PublicProfile> {
  const u = await db.query.user.findFirst({ where: eq(user.handle, normaliseHandle(raw)) });
  if (!u || !u.handle) throw notFound("Reader");
  const badges = (await badgesFor(db, u.id))
    .filter((b) => b.tier > 0)
    .sort((a, b) => b.tier - a.tier || b.count - a.count)
    .map((b) => {
      const def = BADGE_BY_ID.get(b.id)!;
      return { id: b.id, tier: b.tier, tierName: TIERS[b.tier - 1]!.name, art: def.art, genre: def.genre };
    });
  return {
    userId: u.id,
    name: readerName(u),
    handle: u.handle,
    plate: plateOf(u),
    bio: u.bio,
    genres: u.favoriteGenres.filter((g) => BADGE_BY_ID.has(g)).map((g) => ({ id: g, genre: BADGE_BY_ID.get(g)!.genre })),
    badges,
    since: u.createdAt.toISOString().slice(0, 7),
  };
}
