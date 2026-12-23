import { pgTable, text, boolean, integer, timestamp, uuid, unique } from "drizzle-orm/pg-core";
import { usersTable } from "./users";
import { barterRequestsTable } from "./barter";
import { conversationsTable } from "./messages";

// Chain Barter: 3–4 freelancers in a cycle when no direct 1:1 match exists.
// No credits — every member delivers inside the platform and the receiver
// accepts + reviews, exactly like a normal barter.
export const chainBartersTable = pgTable("chain_barters", {
  id: uuid("id").primaryKey().defaultRandom(),
  // PROPOSED | ACTIVE | COMPLETED | CANCELLED
  status: text("status").default("PROPOSED").notNull(),
  createdById: uuid("created_by_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  completedAt: timestamp("completed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const chainMembersTable = pgTable(
  "chain_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    chainId: uuid("chain_id").notNull().references(() => chainBartersTable.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
    requestId: uuid("request_id").notNull().references(() => barterRequestsTable.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    givesSkill: text("gives_skill").notNull(),
    receivesSkill: text("receives_skill").notNull(),
    // PENDING | ACCEPTED | DECLINED
    inviteStatus: text("invite_status").default("PENDING").notNull(),
    delivered: boolean("delivered").default(false).notNull(),
    deliveryNote: text("delivery_note"),
    deliveryLink: text("delivery_link"),
    deliveredAt: timestamp("delivered_at"),
    // The member who receives from this member accepts the delivery.
    deliveryAccepted: boolean("delivery_accepted").default(false).notNull(),
    revisionRequested: boolean("revision_requested").default(false).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => ({ chainUserUnique: unique("chain_members_chain_user_unique").on(t.chainId, t.userId) }),
);

export const chainReviewsTable = pgTable(
  "chain_reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    chainId: uuid("chain_id").notNull().references(() => chainBartersTable.id, { onDelete: "cascade" }),
    reviewerId: uuid("reviewer_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
    revieweeId: uuid("reviewee_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
    rating: integer("rating").notNull(),
    review: text("review"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => ({ chainReviewerUnique: unique("chain_reviews_chain_reviewer_unique").on(t.chainId, t.reviewerId) }),
);

// Client work posted by clients; only Level 3 freelancers with a similar
// completed-barter skill can see / unlock an intro to it.
export const clientWorkTable = pgTable("client_work", {
  id: uuid("id").primaryKey().defaultRandom(),
  clientId: uuid("client_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  skill: text("skill").notNull(),
  description: text("description").notNull(),
  budgetInr: integer("budget_inr").notNull(),
  // OPEN | FILLED | CLOSED
  status: text("status").default("OPEN").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// One intro = one freelancer unlocked to one client job. Chat, escrow
// funding, delivery and release all stay inside the platform.
export const clientIntrosTable = pgTable(
  "client_intros",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workId: uuid("work_id").notNull().references(() => clientWorkTable.id, { onDelete: "cascade" }),
    freelancerId: uuid("freelancer_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
    conversationId: uuid("conversation_id").references(() => conversationsTable.id, { onDelete: "set null" }),
    amountInr: integer("amount_inr").notNull(),
    // INTRO | FUNDED | DELIVERED | RELEASED | REFUNDED | CANCELLED
    status: text("status").default("INTRO").notNull(),
    deliveryNote: text("delivery_note"),
    deliveryLink: text("delivery_link"),
    deliveredAt: timestamp("delivered_at"),
    releasedAt: timestamp("released_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => ({ workFreelancerUnique: unique("client_intros_work_freelancer_unique").on(t.workId, t.freelancerId) }),
);

export type ChainBarter = typeof chainBartersTable.$inferSelect;
export type ChainMember = typeof chainMembersTable.$inferSelect;
export type ClientWork = typeof clientWorkTable.$inferSelect;
export type ClientIntro = typeof clientIntrosTable.$inferSelect;
