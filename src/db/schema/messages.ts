import { sql } from "drizzle-orm";
import {
  pgTable,
  text,
  timestamp,
  uuid,
  jsonb,
  boolean,
  unique,
  uniqueIndex,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { ordersTable } from "./orders";
import { barterMatchesTable } from "./barter";
import { projectBidsTable } from "./projects";
import { squadsTable } from "./squads";
import { squadOrdersTable } from "./squads";

export const conversationsTable = pgTable("conversations", {
  id: uuid("id").primaryKey().defaultRandom(),
  user1Id: uuid("user1_id")
    .notNull()
    .references(() => usersTable.id),
  user2Id: uuid("user2_id")
    .notNull()
    .references(() => usersTable.id),
  isGroup: boolean("is_group").default(false).notNull(),
  groupName: text("group_name"),
  groupPhotoUrl: text("group_photo_url"),
  groupBannerUrl: text("group_banner_url"),
  groupId: uuid("group_id").references(() => squadsTable.id, { onDelete: "cascade" }),
  orderId: uuid("order_id").unique().references(() => ordersTable.id),
  squadOrderId: uuid("squad_order_id").unique().references(() => squadOrdersTable.id, { onDelete: "cascade" }),
  matchId: uuid("match_id").unique().references(() => barterMatchesTable.id),
  projectBidId: uuid("project_bid_id").references(() => projectBidsTable.id),
  lastMessageAt: timestamp("last_message_at"),
  // Message requests (Reddit-style): direct chats start 'pending' until the
  // recipient accepts. Existing/system (order/match/group) chats are
  // 'accepted' — the column default grandfathers every pre-existing row.
  requestStatus: text("request_status").default("accepted").notNull(),
  requesterId: uuid("requester_id").references(() => usersTable.id, { onDelete: "set null" }),
  requestedAt: timestamp("requested_at"),
  requestRespondedAt: timestamp("request_responded_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const conversationParticipantsTable = pgTable("conversation_participants", {
  id: uuid("id").primaryKey().defaultRandom(),
  conversationId: uuid("conversation_id")
    .notNull()
    .references(() => conversationsTable.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  joinedAt: timestamp("joined_at").defaultNow().notNull(),
});

export const messagesTable = pgTable("messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  conversationId: uuid("conversation_id")
    .notNull()
    .references(() => conversationsTable.id, { onDelete: "cascade" }),
  senderId: uuid("sender_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  messageText: text("message_text").notNull(),
  // Swipe-to-reply: the quoted message in the same conversation (validated
  // in the send routes). SET NULL so deleting the original keeps the reply.
  replyToId: uuid("reply_to_id").references((): AnyPgColumn => messagesTable.id, { onDelete: "set null" }),
  attachments: jsonb("attachments").default([]).notNull(),
  readAt: timestamp("read_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Custom SVG message reactions: one row per user per message (tapping the
// same reaction removes it, a different one swaps it). `reaction` stores a
// key from src/lib/message-reactions.ts, never an emoji.
export const messageReactionsTable = pgTable(
  "message_reactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    messageId: uuid("message_id")
      .notNull()
      .references(() => messagesTable.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    reaction: text("reaction").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => [unique("message_reactions_message_user_unique").on(t.messageId, t.userId)],
);

export type Conversation = typeof conversationsTable.$inferSelect;
export type Message = typeof messagesTable.$inferSelect;
export type MessageReaction = typeof messageReactionsTable.$inferSelect;
export type ConversationParticipant = typeof conversationParticipantsTable.$inferSelect;

export const communityGroupsTable = pgTable("community_groups", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  description: text("description"),
  photoUrl: text("photo_url"),
  bannerUrl: text("banner_url"),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  conversationId: uuid("conversation_id")
    .notNull()
    .unique()
    .references(() => conversationsTable.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type CommunityGroup = typeof communityGroupsTable.$inferSelect;

// Pending group invites: the group admin (owner) direct-adds people who are
// follow-connected to them; anyone else gets an invite row here and joins
// only after accepting. One pending invite per conversation+invitee.
export const groupInvitesTable = pgTable(
  "group_invites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversationsTable.id, { onDelete: "cascade" }),
    groupName: text("group_name"),
    inviterId: uuid("inviter_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    inviteeId: uuid("invitee_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    status: text("status").default("PENDING").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    respondedAt: timestamp("responded_at"),
  },
  (t) => [
    uniqueIndex("group_invites_pending_unique")
      .on(t.conversationId, t.inviteeId)
      .where(sql`${t.status} = 'PENDING'`),
  ],
);

export type GroupInvite = typeof groupInvitesTable.$inferSelect;
