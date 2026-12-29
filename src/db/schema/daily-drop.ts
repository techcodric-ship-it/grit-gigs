import { pgTable, text, boolean, timestamp, uuid, uniqueIndex, index } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { barterMatchesTable, barterRequestsTable } from "./barter";
import { conversationsTable } from "./messages";

export const dailyDropEntriesTable = pgTable("daily_drop_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  dropDate: text("drop_date").notNull(),
  offer: text("offer").notNull(),
  need: text("need").notNull(),
  description: text("description"),
  status: text("status").default("QUEUED").notNull(),
  isPriority: boolean("is_priority").default(false).notNull(),
  barterRequestId: uuid("barter_request_id").references(() => barterRequestsTable.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  uniqueIndex("daily_drop_entries_user_date_unique").on(t.userId, t.dropDate),
  index("idx_daily_drop_entries_date_status").on(t.dropDate, t.status),
]);

export const dailyDropMatchesTable = pgTable("daily_drop_matches", {
  id: uuid("id").primaryKey().defaultRandom(),
  dropDate: text("drop_date").notNull(),
  entry1Id: uuid("entry1_id").notNull().references(() => dailyDropEntriesTable.id, { onDelete: "cascade" }),
  entry2Id: uuid("entry2_id").notNull().references(() => dailyDropEntriesTable.id, { onDelete: "cascade" }),
  user1Id: uuid("user1_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  user2Id: uuid("user2_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  status: text("status").default("REVEALED").notNull(),
  acceptedByUser1: boolean("accepted_by_user1").default(false).notNull(),
  acceptedByUser2: boolean("accepted_by_user2").default(false).notNull(),
  revealedAt: timestamp("revealed_at", { withTimezone: true }).defaultNow().notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  deadlineAt: timestamp("deadline_at", { withTimezone: true }),
  barterMatchId: uuid("barter_match_id").references(() => barterMatchesTable.id, { onDelete: "set null" }),
  conversationId: uuid("conversation_id").references(() => conversationsTable.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
}, (t) => [
  index("idx_daily_drop_matches_entry1").on(t.entry1Id),
  index("idx_daily_drop_matches_entry2").on(t.entry2Id),
  index("idx_daily_drop_matches_users").on(t.user1Id, t.user2Id),
]);
