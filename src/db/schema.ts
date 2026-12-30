import { relations, sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";
import type { Rule } from "@/domain/bingo-categories";
import type { BookCheck } from "@/domain/book-check";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`);
const updatedAt = () =>
  integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`)
    .$onUpdate(() => new Date());

// ─── Auth (shape required by better-auth) ────────────────────────────────────

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  // Badge ids of the genres the reader loves; shown on their profile.
  favoriteGenres: text("favorite_genres", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
  // The reader's profile: an @handle friends can find, and the bookplate that stands for them.
  handle: text("handle").unique(),
  plateEmblem: text("plate_emblem"),
  plateColour: text("plate_colour"),
  bio: text("bio"),
  // The reader's personal invite link is /i/<inviteCode>; invitedBy is who brought them in.
  inviteCode: text("invite_code").unique(),
  invitedBy: text("invited_by").references((): AnySQLiteColumn => user.id, { onDelete: "set null" }),
  onboardedAt: integer("onboarded_at", { mode: "timestamp_ms" }),
  // Email the reader when a book they lent is due back.
  loanReminders: integer("loan_reminders", { mode: "boolean" }).notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("account_user_idx").on(t.userId)],
);

export const verification = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

// ─── Shared catalogue ────────────────────────────────────────────────────────

export const works = sqliteTable(
  "works",
  {
    id: id(),
    title: text("title").notNull(),
    subtitle: text("subtitle"),
    authors: text("authors", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    firstPublishYear: integer("first_publish_year"),
    subjects: text("subjects", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    openLibraryKey: text("open_library_key").unique(),
    // Lowercased, diacritic-free "title|first author" used to dedupe works without a source key.
    matchKey: text("match_key").notNull(),
    description: text("description"),
    descriptionSource: text("description_source", { enum: ["openlibrary", "googlebooks"] }),
    // Last time details were fetched from the catalogues, found or not.
    enrichedAt: integer("enriched_at", { mode: "timestamp_ms" }),
    // Typed in by a reader rather than found in a catalogue: only they come across it when searching.
    addedBy: text("added_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("works_match_key_idx").on(t.matchKey)],
);

export const editions = sqliteTable(
  "editions",
  {
    id: id(),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    isbn13: text("isbn13").unique(),
    title: text("title").notNull(),
    publisher: text("publisher"),
    publishYear: integer("publish_year"),
    pageCount: integer("page_count"),
    language: text("language"),
    binding: text("binding", { enum: ["hardcover", "paperback", "ebook", "audio", "unknown"] })
      .notNull()
      .default("unknown"),
    coverUrl: text("cover_url"),
    openLibraryKey: text("open_library_key").unique(),
    addedBy: text("added_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("editions_work_idx").on(t.workId)],
);

// ─── Per-user library ────────────────────────────────────────────────────────

export const locations = sqliteTable(
  "locations",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    parentId: text("parent_id").references((): AnySQLiteColumn => locations.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    sortOrder: real("sort_order").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("locations_user_idx").on(t.userId, t.parentId)],
);

export const copyFormats = ["physical", "ebook", "audio"] as const;
export type CopyFormat = (typeof copyFormats)[number];

export const copies = sqliteTable(
  "copies",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    editionId: text("edition_id")
      .notNull()
      .references(() => editions.id, { onDelete: "restrict" }),
    format: text("format", { enum: copyFormats }).notNull().default("physical"),
    locationId: text("location_id").references(() => locations.id, { onDelete: "set null" }),
    position: real("position").notNull().default(0),
    condition: text("condition", { enum: ["new", "fine", "good", "worn", "poor"] }),
    acquiredAt: text("acquired_at"),
    notes: text("notes"),
    lentTo: text("lent_to"),
    // When the borrower is a Readmoth friend: their account, so they can see what they borrowed.
    lentToUser: text("lent_to_user").references(() => user.id, { onDelete: "set null" }),
    lentAt: text("lent_at"),
    dueBackAt: text("due_back_at"),
    // The due date a reminder email went out for; a new due date gets a new reminder.
    remindedFor: text("reminded_for"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("copies_user_idx").on(t.userId), index("copies_location_idx").on(t.locationId, t.position)],
);

export const readingStatuses = ["want_to_read", "reading", "paused", "read", "dnf"] as const;
export type ReadingStatus = (typeof readingStatuses)[number];

export const readingStatus = sqliteTable(
  "reading_status",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    status: text("status", { enum: readingStatuses }).notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.workId] })],
);

export const readThroughs = sqliteTable(
  "read_throughs",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    editionId: text("edition_id").references(() => editions.id, { onDelete: "set null" }),
    outcome: text("outcome", { enum: ["in_progress", "finished", "dnf"] }).notNull(),
    startedAt: text("started_at"),
    finishedAt: text("finished_at"),
    // Half-star units: 1 = ½★ … 10 = 5★.
    rating: integer("rating"),
    review: text("review"),
    createdAt: createdAt(),
  },
  (t) => [index("read_throughs_user_work_idx").on(t.userId, t.workId)],
);

/** Notes on a book that aren't tied to one read: thoughts, quotes, pages to come back to. */
export const bookNotes = sqliteTable(
  "book_notes",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    page: integer("page"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("book_notes_user_work_idx").on(t.userId, t.workId)],
);

/**
 * Reading friends: a request from one reader to another, a friendship once accepted. Mutual, so one
 * row per pair; joining through someone's invite link makes the pair friends straight away.
 */
export const friendships = sqliteTable(
  "friendships",
  {
    requesterId: text("requester_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    addresseeId: text("addressee_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["pending", "accepted"] }).notNull(),
    createdAt: createdAt(),
    acceptedAt: integer("accepted_at", { mode: "timestamp_ms" }),
  },
  (t) => [primaryKey({ columns: [t.requesterId, t.addresseeId] }), index("friendships_addressee_idx").on(t.addresseeId)],
);

/** A reader who doesn't want to hear from another: no requests, no profile, no friendship, either way. */
export const blocks = sqliteTable(
  "blocks",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    blockedId: text("blocked_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.blockedId] }), index("blocks_blocked_idx").on(t.blockedId)],
);

/** Handles readers have given up. They stay theirs, so an old link never leads to somebody else. */
export const pastHandles = sqliteTable("past_handles", {
  handle: text("handle").primaryKey(),
  userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

/**
 * Books a reader says are the same one, e.g. a German copy of an English title they want to read. Both ids
 * point at each other through one row, smaller id first; only that reader's library changes.
 */
export const sameBooks = sqliteTable(
  "same_books",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    workA: text("work_a")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    workB: text("work_b")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.workA, t.workB] })],
);

/**
 * A reader's own say on a book's genre, for badges: "fits" adds a genre its details miss,
 * "doesn't fit" removes one they got wrong. Only that reader's badges change.
 */
export const genreTags = sqliteTable(
  "genre_tags",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    badgeId: text("badge_id").notNull(),
    fits: integer("fits", { mode: "boolean" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.workId, t.badgeId] })],
);

export const lists = sqliteTable(
  "lists",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    shareSlug: text("share_slug").unique(),
    // An optional goal: read this many of the list's books (null: all of them), by this day (null: no deadline).
    goalTarget: integer("goal_target"),
    dueOn: text("due_on"),
    hasGoal: integer("has_goal", { mode: "boolean" }).notNull().default(false),
    // For a list an import made from a shelf over there: where it came from, and that shelf's name (the list can be renamed).
    importedFrom: text("imported_from", { enum: ["goodreads", "storygraph", "kindle"] }),
    importedShelf: text("imported_shelf"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("lists_user_idx").on(t.userId)],
);

/**
 * A list shared with a friend, by email address: it shows under their Lists when they sign in with it,
 * now or after they join. Nothing is sent, and nothing reveals whether the address has an account.
 */
export const listShares = sqliteTable(
  "list_shares",
  {
    listId: text("list_id")
      .notNull()
      .references(() => lists.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    createdAt: createdAt(),
    // When the friend first opened it; until then Home mentions it.
    seenAt: integer("seen_at", { mode: "timestamp_ms" }),
  },
  (t) => [primaryKey({ columns: [t.listId, t.email] }), index("list_shares_email_idx").on(t.email)],
);

export const listItems = sqliteTable(
  "list_items",
  {
    listId: text("list_id")
      .notNull()
      .references(() => lists.id, { onDelete: "cascade" }),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    position: real("position").notNull(),
    note: text("note"),
    addedAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.listId, t.workId] })],
);

// ─── Shelf snap ──────────────────────────────────────────────────────────────

export const snapSessions = sqliteTable(
  "snap_sessions",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    locationId: text("location_id").references(() => locations.id, { onDelete: "set null" }),
    imagePath: text("image_path").notNull(),
    status: text("status", { enum: ["processing", "ready", "failed", "committed"] }).notNull(),
    error: text("error"),
    // Photos are only kept while there is something left to review; the file is gone once this is set.
    photoDeletedAt: integer("photo_deleted_at", { mode: "timestamp_ms" }),
    // The book catalogue couldn't be reached while matching, so "unmatched" means "not looked up".
    catalogueError: integer("catalogue_error", { mode: "boolean" }).notNull().default(false),
    // When spines were last matched against the catalogue; null for snaps from before this was recorded.
    matchedAt: integer("matched_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [index("snap_sessions_user_idx").on(t.userId)],
);

export type SpineCandidate = { editionId: string; score: number };
export type BoundingBox = { x: number; y: number; w: number; h: number };

export const snapSpines = sqliteTable(
  "snap_spines",
  {
    id: id(),
    sessionId: text("session_id")
      .notNull()
      .references(() => snapSessions.id, { onDelete: "cascade" }),
    // Left-to-right order on the shelf.
    ordinal: integer("ordinal").notNull(),
    rawText: text("raw_text").notNull(),
    // What the reader made of the spine, kept so matching can run again without the photo.
    title: text("title"),
    author: text("author"),
    box: text("box", { mode: "json" }).$type<BoundingBox | null>(),
    state: text("state", {
      enum: ["matched", "ambiguous", "unmatched", "duplicate", "confirmed", "rejected"],
    }).notNull(),
    candidates: text("candidates", { mode: "json" }).$type<SpineCandidate[]>().notNull().default(sql`'[]'`),
    chosenEditionId: text("chosen_edition_id").references(() => editions.id, { onDelete: "set null" }),
  },
  (t) => [uniqueIndex("snap_spines_order_idx").on(t.sessionId, t.ordinal)],
);

// ─── Goals & challenges ──────────────────────────────────────────────────────

// "list": books from a reading list, fixed when it starts (challengeBooks).
// "custom": N books of a kind the reader described; `theme` holds their words and `rule` what they mean.
// "theme": Readmoth's monthly challenge, N books of one genre; `theme` holds the badge id.
export const challengeKinds = ["books", "bingo", "shelf", "theme", "list", "custom"] as const;
export type ChallengeKind = (typeof challengeKinds)[number];

export const challenges = sqliteTable("challenges", {
  id: id(),
  kind: text("kind", { enum: challengeKinds }).notNull(),
  title: text("title").notNull(),
  // Null for featured challenges Readmoth runs itself.
  ownerId: text("owner_id").references(() => user.id, { onDelete: "cascade" }),
  // Inclusive ISO dates; reads finished in this window count.
  startsOn: text("starts_on").notNull(),
  endsOn: text("ends_on").notNull(),
  // Books to read, for "books" and "shelf".
  target: integer("target"),
  // Bingo: 25 category ids, row by row; the centre is "free".
  card: text("card", { mode: "json" }).$type<string[]>(),
  theme: text("theme"),
  rule: text("rule", { mode: "json" }).$type<Rule>(),
  joinCode: text("join_code").notNull().unique(),
  featuredSlug: text("featured_slug").unique(),
  createdAt: createdAt(),
});

export const challengeMembers = sqliteTable(
  "challenge_members",
  {
    challengeId: text("challenge_id")
      .notNull()
      .references(() => challenges.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    joinedAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.challengeId, t.userId] }), index("challenge_members_user_idx").on(t.userId)],
);

export const bingoSquares = sqliteTable(
  "bingo_squares",
  {
    challengeId: text("challenge_id")
      .notNull()
      .references(() => challenges.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    square: integer("square").notNull(),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    // Put there by Readmoth when the book was finished, not chosen by the reader.
    auto: integer("auto", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.challengeId, t.userId, t.square] }),
    // One book fills one square per card.
    uniqueIndex("bingo_squares_book_idx").on(t.challengeId, t.userId, t.workId),
  ],
);

/** A finished book the reader took off their card: Readmoth doesn't put it back by itself. */
export const bingoSkips = sqliteTable(
  "bingo_skips",
  {
    challengeId: text("challenge_id")
      .notNull()
      .references(() => challenges.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.challengeId, t.userId, t.workId] })],
);

/** The books of a reading list challenge, copied when it starts: changing the list later doesn't change the challenge. */
export const challengeBooks = sqliteTable(
  "challenge_books",
  {
    challengeId: text("challenge_id")
      .notNull()
      .references(() => challenges.id, { onDelete: "cascade" }),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
  },
  (t) => [primaryKey({ columns: [t.challengeId, t.workId] })],
);

/** A reader's own say on whether a book counts toward a challenge with a theme they or a friend described. */
export const challengeCounts = sqliteTable(
  "challenge_counts",
  {
    challengeId: text("challenge_id")
      .notNull()
      .references(() => challenges.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    counts: integer("counts", { mode: "boolean" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.challengeId, t.userId, t.workId] })],
);

// ─── What Claude knows about books, asked once per book ──────────────────────

export const bookChecks = sqliteTable("book_checks", {
  workId: text("work_id")
    .primaryKey()
    .references(() => works.id, { onDelete: "cascade" }),
  facts: text("facts", { mode: "json" }).$type<BookCheck>().notNull(),
  version: integer("version").notNull(),
  checkedAt: createdAt(),
});

/** Every paid question about books or challenges, for the daily ceiling. Shelf photos are counted apart, in modelUsage. */
export const librarianRuns = sqliteTable(
  "librarian_runs",
  {
    id: id(),
    // Null for book checks, which are for everyone.
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    purpose: text("purpose", { enum: ["check", "understand", "draft"] }).notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    costMicros: integer("cost_micros").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("librarian_runs_time_idx").on(t.createdAt)],
);

// ─── Import provenance (makes re-imports idempotent) ─────────────────────────

export const importRecords = sqliteTable(
  "import_records",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    source: text("source", { enum: ["goodreads", "storygraph", "kindle"] }).notNull(),
    externalId: text("external_id").notNull(),
    workId: text("work_id")
      .notNull()
      .references(() => works.id, { onDelete: "cascade" }),
    importedAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.source, t.externalId] })],
);

// ─── Model usage (what each user's snaps cost; drives the monthly limit) ─────

export const modelUsage = sqliteTable(
  "model_usage",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => snapSessions.id, { onDelete: "set null" }),
    purpose: text("purpose", { enum: ["spine_read"] }).notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    // Millionths of a US dollar, so sums stay exact.
    costMicros: integer("cost_micros").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("model_usage_user_time_idx").on(t.userId, t.createdAt)],
);

// ─── Feedback (kept even if forwarding by email fails) ───────────────────────

export const feedback = sqliteTable(
  "feedback",
  {
    id: id(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    message: text("message").notNull(),
    page: text("page"),
    createdAt: createdAt(),
  },
  (t) => [index("feedback_user_time_idx").on(t.userId, t.createdAt)],
);

// ─── Relations ───────────────────────────────────────────────────────────────

export const worksRelations = relations(works, ({ many }) => ({
  editions: many(editions),
  readThroughs: many(readThroughs),
}));

export const editionsRelations = relations(editions, ({ one, many }) => ({
  work: one(works, { fields: [editions.workId], references: [works.id] }),
  copies: many(copies),
}));

export const copiesRelations = relations(copies, ({ one }) => ({
  edition: one(editions, { fields: [copies.editionId], references: [editions.id] }),
  location: one(locations, { fields: [copies.locationId], references: [locations.id] }),
}));

export const locationsRelations = relations(locations, ({ one, many }) => ({
  parent: one(locations, { fields: [locations.parentId], references: [locations.id], relationName: "parent" }),
  children: many(locations, { relationName: "parent" }),
  copies: many(copies),
}));

export const readThroughsRelations = relations(readThroughs, ({ one }) => ({
  work: one(works, { fields: [readThroughs.workId], references: [works.id] }),
  edition: one(editions, { fields: [readThroughs.editionId], references: [editions.id] }),
}));

export const listsRelations = relations(lists, ({ many }) => ({
  items: many(listItems),
}));

export const listItemsRelations = relations(listItems, ({ one }) => ({
  list: one(lists, { fields: [listItems.listId], references: [lists.id] }),
  work: one(works, { fields: [listItems.workId], references: [works.id] }),
}));

export const snapSessionsRelations = relations(snapSessions, ({ one, many }) => ({
  spines: many(snapSpines),
  location: one(locations, { fields: [snapSessions.locationId], references: [locations.id] }),
}));

export const snapSpinesRelations = relations(snapSpines, ({ one }) => ({
  session: one(snapSessions, { fields: [snapSpines.sessionId], references: [snapSessions.id] }),
  chosenEdition: one(editions, { fields: [snapSpines.chosenEditionId], references: [editions.id] }),
}));

