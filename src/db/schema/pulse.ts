import { pgTable, text, integer, real, boolean, timestamp, uuid, jsonb, uniqueIndex, index } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { usersTable } from "./users";

export const pulseCommunitiesTable = pgTable("pulse_communities", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  title: text("title").notNull(),
  description: text("description").default("").notNull(),
  category: text("category").default("").notNull(),
  city: text("city"),
  creatorId: uuid("creator_id").references(() => usersTable.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const pulseCommunityMembersTable = pgTable("pulse_community_members", {
  id: uuid("id").primaryKey().defaultRandom(),
  communitySlug: text("community_slug").notNull(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("pulse_members_slug_user_uidx").on(t.communitySlug, t.userId)]);

export const pulseCommunityJoinRequestsTable = pgTable("pulse_community_join_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  communitySlug: text("community_slug").notNull(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  status: text("status").default("PENDING").notNull(),
  requestedAt: timestamp("requested_at").defaultNow().notNull(),
  respondedAt: timestamp("responded_at"),
  respondedBy: uuid("responded_by").references(() => usersTable.id, { onDelete: "set null" }),
}, (t) => [uniqueIndex("pulse_hub_join_requests_slug_user_uidx").on(t.communitySlug, t.userId),
  index("pulse_hub_join_requests_slug_status_idx").on(t.communitySlug, t.status),
  index("pulse_hub_join_requests_user_status_idx").on(t.userId, t.status)]);

export const pulsePostsTable = pgTable("pulse_posts", {
  id: uuid("id").primaryKey().defaultRandom(),
  communitySlug: text("community_slug").notNull(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  kind: text("kind").default("POST").notNull(),
  title: text("title").notNull(),
  body: text("body").default("").notNull(),
  flair: text("flair"),
  media: jsonb("media").default([]).notNull(),
  poll: jsonb("poll"),
  likeCount: integer("like_count").default(0).notNull(),
  voteScore: integer("vote_score").default(0).notNull(),
  status: text("status").default("ACTIVE").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const pulsePostVotesTable = pgTable("pulse_post_votes", {
  id: uuid("id").primaryKey().defaultRandom(),
  postId: uuid("post_id").notNull().references(() => pulsePostsTable.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  value: integer("value").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("pulse_post_votes_post_user_uidx").on(t.postId, t.userId)]);

export const pulsePostLikesTable = pgTable("pulse_post_likes", {
  id: uuid("id").primaryKey().defaultRandom(),
  postId: uuid("post_id").notNull().references(() => pulsePostsTable.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("pulse_post_likes_post_user_uidx").on(t.postId, t.userId)]);

export const pulseCommentsTable = pgTable("pulse_comments", {
  id: uuid("id").primaryKey().defaultRandom(),
  postId: uuid("post_id").notNull().references(() => pulsePostsTable.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  parentId: uuid("parent_id"),
  content: text("content").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const pulseMissionsTable = pgTable("pulse_missions", {
  id: uuid("id").primaryKey().defaultRandom(),
  businessUserId: uuid("business_user_id").references(() => usersTable.id, { onDelete: "set null" }),
  businessName: text("business_name").notNull(),
  title: text("title").notNull(),
  description: text("description").default("").notNull(),
  category: text("category").default("research").notNull(),
  rewardInr: integer("reward_inr").notNull(),
  slots: integer("slots").default(1).notNull(),
  slotsFilled: integer("slots_filled").default(0).notNull(),
  location: text("location").default("Online").notNull(),
  deadline: timestamp("deadline"),
  status: text("status").default("OPEN").notNull(),
  escrowInr: real("escrow_inr").default(0).notNull(),
  minGritScore: integer("min_grit_score").default(0).notNull(),
  campaignType: text("campaign_type").default("Online").notNull(),
  typeConfig: jsonb("type_config").default({}).notNull(),
  paymentStatus: text("payment_status").default("UNPAID").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const pulseSubmissionsTable = pgTable("pulse_submissions", {
  id: uuid("id").primaryKey().defaultRandom(),
  missionId: uuid("mission_id").notNull().references(() => pulseMissionsTable.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  status: text("status").default("ACCEPTED").notNull(),
  evidence: jsonb("evidence").default({}).notNull(),
  reviewNote: text("review_note"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("pulse_submissions_mission_user_uidx").on(t.missionId, t.userId)]);

export const pulseCampaignsTable = pgTable("pulse_campaigns", {
  id: uuid("id").primaryKey().defaultRandom(),
  businessUserId: uuid("business_user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  missionId: uuid("mission_id").references(() => pulseMissionsTable.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  budgetInr: real("budget_inr").default(0).notNull(),
  status: text("status").default("ACTIVE").notNull(),
  paymentStatus: text("payment_status").default("UNPAID").notNull(),
  walletReservedInr: real("wallet_reserved_inr").default(0).notNull(),
  businessProfileId: uuid("business_profile_id"),
  closedAt: timestamp("closed_at"),
  refundedInr: real("refunded_inr").default(0).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const pulseMessagesTable = pgTable("pulse_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  senderId: uuid("sender_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  recipientId: uuid("recipient_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  replyToId: uuid("reply_to_id"),
  attachment: jsonb("attachment"),
  forwarded: boolean("forwarded").default(false).notNull(),
  readAt: timestamp("read_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const pulseMessageReactionsTable = pgTable("pulse_message_reactions", {
  id: uuid("id").primaryKey().defaultRandom(),
  messageId: uuid("message_id").notNull().references(() => pulseMessagesTable.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  reaction: text("reaction").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const pulseSettingsTable = pgTable("pulse_settings", {
  userId: uuid("user_id").primaryKey().references(() => usersTable.id, { onDelete: "cascade" }),
  prefs: jsonb("prefs").default({}).notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export const pulsePaymentsTable = pgTable("pulse_payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  campaignId: uuid("campaign_id").references(() => pulseCampaignsTable.id, { onDelete: "cascade" }),
  missionId: uuid("mission_id").references(() => pulseMissionsTable.id, { onDelete: "cascade" }),
  businessUserId: uuid("business_user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  amountInr: real("amount_inr").notNull(),
  method: text("method").notNull(),
  gatewayOrderId: text("gateway_order_id"),
  gatewayPaymentId: text("gateway_payment_id"),
  status: text("status").default("PENDING").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// ---- PULSE expansion: ledger, social, business, moderation, polls, uploads ----
export const pulseLedgerTable = pgTable("pulse_ledger", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => usersTable.id, { onDelete: "set null" }),
  campaignId: uuid("campaign_id"),
  missionId: uuid("mission_id"),
  submissionId: uuid("submission_id"),
  kind: text("kind").notNull(),
  amountInr: real("amount_inr").notNull(),
  method: text("method"),
  reference: text("reference"),
  note: text("note"),
  metadata: jsonb("metadata").default({}).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [index("pulse_ledger_user_idx").on(t.userId, t.createdAt), index("pulse_ledger_campaign_idx").on(t.campaignId, t.createdAt)]);

export const pulseFollowsTable = pgTable("pulse_follows", {
  id: uuid("id").primaryKey().defaultRandom(),
  followerId: uuid("follower_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  followeeId: uuid("followee_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("ACCEPTED"),
  requestedAt: timestamp("requested_at").defaultNow().notNull(),
  respondedAt: timestamp("responded_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("pulse_follows_pair_uidx").on(t.followerId, t.followeeId)]);

export const pulseSavesTable = pgTable("pulse_saves", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  postId: uuid("post_id").notNull().references(() => pulsePostsTable.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("pulse_saves_user_post_uidx").on(t.userId, t.postId)]);

export const pulseReportsTable = pgTable("pulse_reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  reporterId: uuid("reporter_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  targetType: text("target_type").notNull(),
  targetId: text("target_id").notNull(),
  reason: text("reason").notNull(),
  status: text("status").default("OPEN").notNull(),
  resolution: text("resolution"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  resolvedAt: timestamp("resolved_at"),
});

export const pulseDisputesTable = pgTable("pulse_disputes", {
  id: uuid("id").primaryKey().defaultRandom(),
  submissionId: uuid("submission_id").notNull().references(() => pulseSubmissionsTable.id, { onDelete: "cascade" }),
  raisedBy: uuid("raised_by").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  status: text("status").default("OPEN").notNull(),
  resolution: text("resolution"),
  refundInr: real("refund_inr").default(0).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  resolvedAt: timestamp("resolved_at"),
});

export const pulseBusinessProfilesTable = pgTable("pulse_business_profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerUserId: uuid("owner_user_id").notNull().unique().references(() => usersTable.id, { onDelete: "cascade" }),
  brandName: text("brand_name").notNull(),
  brandNameLower: text("brand_name_lower").notNull().unique(),
  description: text("description").default("").notNull(),
  website: text("website"),
  city: text("city"),
  logoUrl: text("logo_url"),
  verificationStatus: text("verification_status").default("PENDING").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const pulseBusinessTeamTable = pgTable("pulse_business_team", {
  id: uuid("id").primaryKey().defaultRandom(),
  businessProfileId: uuid("business_profile_id").notNull().references(() => pulseBusinessProfilesTable.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  role: text("role").default("MEMBER").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("pulse_business_team_pair_uidx").on(t.businessProfileId, t.userId)]);

export const pulseBusinessTeamInvitesTable = pgTable("pulse_business_team_invites", {
  id: uuid("id").primaryKey().defaultRandom(),
  businessProfileId: uuid("business_profile_id").notNull().references(() => pulseBusinessProfilesTable.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  role: text("role").default("MEMBER").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  status: text("status").default("PENDING").notNull(),
  invitedBy: uuid("invited_by").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  acceptedUserId: uuid("accepted_user_id").references(() => usersTable.id, { onDelete: "set null" }),
  expiresAt: timestamp("expires_at").notNull(),
  lastSentAt: timestamp("last_sent_at"),
  respondedAt: timestamp("responded_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("pulse_team_invites_pending_uidx").on(t.businessProfileId, sql`lower(${t.email})`).where(sql`${t.status} = 'PENDING'`),
  index("pulse_team_invites_business_status_idx").on(t.businessProfileId, t.status, t.expiresAt),
]);

export const pulseSubscriptionsTable = pgTable("pulse_subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  businessProfileId: uuid("business_profile_id").references(() => pulseBusinessProfilesTable.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  plan: text("plan").notNull(),
  amountInr: real("amount_inr").notNull(),
  status: text("status").default("ACTIVE").notNull(),
  startsAt: timestamp("starts_at").defaultNow().notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const pulseAuditLogsTable = pgTable("pulse_audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  actorUserId: uuid("actor_user_id").references(() => usersTable.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  targetType: text("target_type"),
  targetId: text("target_id"),
  detail: jsonb("detail").default({}).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [index("pulse_audit_created_idx").on(t.createdAt)]);

export const pulsePollVotesTable = pgTable("pulse_poll_votes", {
  id: uuid("id").primaryKey().defaultRandom(),
  postId: uuid("post_id").notNull().references(() => pulsePostsTable.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  optionIndex: integer("option_index").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("pulse_poll_votes_post_user_uidx").on(t.postId, t.userId)]);

export const pulseUploadsTable = pgTable("pulse_uploads", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  originalName: text("original_name").notNull(),
  storedName: text("stored_name").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").default(0).notNull(),
  purpose: text("purpose").default("media").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Saved screen tabs: saved missions / communities (saved posts = pulse_saves)
export const pulseSavedMissionsTable = pgTable("pulse_saved_missions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  missionId: uuid("mission_id").notNull().references(() => pulseMissionsTable.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("pulse_saved_missions_user_mission_uidx").on(t.userId, t.missionId)]);

export const pulseSavedCommunitiesTable = pgTable("pulse_saved_communities", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  communitySlug: text("community_slug").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("pulse_saved_communities_user_slug_uidx").on(t.userId, t.communitySlug)]);

// One-time fresh-start marker: its presence stops the 2026-12-31 reset from
// ever running again and erasing real post-launch activity or earnings.
export const pulsePlatformResetsTable = pgTable("pulse_platform_resets", {
  id: text("id").primaryKey(),
  summary: jsonb("summary").default({}).notNull(),
  appliedAt: timestamp("applied_at").defaultNow().notNull(),
});
