import { pgTable, uuid, text, jsonb, timestamp, index, uniqueIndex } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

// Lightweight activation funnel events. No PII beyond the user id, no scores,
// no secrets. sessionKey makes once-per-session client events idempotent.
export const activationEventsTable = pgTable(
  "activation_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => usersTable.id, { onDelete: "cascade" }),
    event: text("event").notNull(),
    sessionKey: text("session_key"),
    refId: uuid("ref_id"),
    metadata: jsonb("metadata").$type<Record<string, string | number | boolean | null>>().default({}).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_activation_events_created").on(table.createdAt),
    index("idx_activation_events_user_created").on(table.userId, table.createdAt),
    uniqueIndex("idx_activation_events_session_unique").on(table.event, table.sessionKey),
  ],
);

export type ActivationEvent = typeof activationEventsTable.$inferSelect;
