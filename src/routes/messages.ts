import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { uploadToSupabase, deleteFromSupabase } from "../lib/storage";
import { PROJECT_ROOT } from "../lib/root";
import multer from "multer";
import path from "path";
import fs from "fs";
import {
  db,
  pool,
  conversationsTable,
  conversationParticipantsTable,
  messagesTable,
  messageReactionsTable,
  usersTable,
  notificationsTable,
  communityGroupsTable,
  groupInvitesTable,
  barterMatchesTable,
  ordersTable,
  communityOrdersTable,
  projectBidsTable,
  projectsTable,
  squadsTable,
  squadMembersTable,
  communityPostsTable,
  communityFollowsTable,
} from "../db";
import { eq, or, and, desc, ne, inArray, ilike, sql } from "drizzle-orm";
import { authenticate } from "../middlewares/authenticate";
import { attachPlanBadge, attachPlanBadges } from "../lib/planBadge";
import { cleanNotificationText } from "../lib/notification-text";
import {
  buildReplySnapshot,
  isReplyTargetInConversation,
  parseReplyToId,
  type ReplySnapshot,
  type ReplyTargetRow,
} from "../lib/message-reply";
import {
  parseReaction,
  reactionAction,
  summarizeReactions,
  type MessageReactionSummary,
} from "../lib/message-reactions";

const uploadsDir = path.join(PROJECT_ROOT, "uploads", "messages");
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, Date.now() + "-" + Math.random().toString(36).slice(2) + ext);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 },
  // Files are served from this origin; scriptable types would be stored XSS
  // against localStorage session tokens.
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(String(file.originalname || "")).toLowerCase();
    if ([".html", ".htm", ".svg", ".js", ".mjs", ".php", ".xml", ".xhtml"].includes(ext)) {
      cb(new Error("That file type cannot be shared here"));
      return;
    }
    cb(null, true);
  },
});

// Group photo: same image-only 5 MB pattern as the profile banner in users.ts.
// Local fallback lands in uploads/messages (this router's upload dir);
// Supabase uploads go to the "groups" folder.
const groupPhotoUpload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(String(file.originalname || "")).toLowerCase();
    const okExt = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"].includes(ext);
    const okMime = String(file.mimetype || "").startsWith("image/");
    if (!okExt || !okMime) {
      cb(new Error("Only image files (JPG, PNG, WebP, GIF or AVIF) are allowed for the group photo"));
      return;
    }
    cb(null, true);
  },
});

function runGroupPhotoUpload(req: Request, res: Response, next: NextFunction): void {
  groupPhotoUpload.single(req.path.endsWith("/banner") ? "banner" : "photo")(req, res, (err: unknown) => {
    if (err) {
      const msg = err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE"
        ? "Group photo is larger than 5 MB"
        : err instanceof Error ? err.message : "Group photo upload rejected";
      res.status(400).json({ success: false, message: msg });
      return;
    }
    next();
  });
}

async function removeStoredGroupPhoto(url: string | null | undefined): Promise<void> {
  if (!url) return;
  try {
    if (url.startsWith("/uploads/messages/")) {
      await fs.promises.unlink(path.join(uploadsDir, path.basename(url)));
    } else {
      await deleteFromSupabase(url);
    }
  } catch { /* best-effort cleanup only */ }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fullName(u: { firstName?: string | null; lastName?: string | null }): string {
  return `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim();
}

// ── Swipe-to-reply snapshots ─────────────────────────────────────────────
// Built server-side from the stored original; the conversation filter is a
// second line of defence so a quote can never leak another chat's message.
async function replySnapshotFor(target: ReplyTargetRow): Promise<ReplySnapshot> {
  const [sender] = await db
    .select({ firstName: usersTable.firstName, lastName: usersTable.lastName, role: usersTable.role })
    .from(usersTable)
    .where(eq(usersTable.id, target.senderId))
    .limit(1);
  const senderName = sender?.role === "ADMIN" ? "Grit&Gigs Admin" : sender ? fullName(sender) : "Member";
  return buildReplySnapshot(target, senderName);
}

async function replySnapshotsFor(
  messages: { replyToId: string | null }[],
  conversationId: string,
): Promise<Map<string, ReplySnapshot>> {
  const ids = [...new Set(messages.map((m) => m.replyToId).filter((id): id is string => !!id))];
  const snapshots = new Map<string, ReplySnapshot>();
  if (!ids.length) return snapshots;
  const targets = await db
    .select({
      id: messagesTable.id,
      conversationId: messagesTable.conversationId,
      senderId: messagesTable.senderId,
      messageText: messagesTable.messageText,
      attachments: messagesTable.attachments,
    })
    .from(messagesTable)
    .where(and(inArray(messagesTable.id, ids), eq(messagesTable.conversationId, conversationId)));
  if (!targets.length) return snapshots;
  const senderIds = [...new Set(targets.map((t) => t.senderId))];
  const senders = await db
    .select({ id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, role: usersTable.role })
    .from(usersTable)
    .where(inArray(usersTable.id, senderIds));
  const nameById = new Map(
    senders.map((s) => [s.id, s.role === "ADMIN" ? "Grit&Gigs Admin" : fullName(s)]),
  );
  for (const target of targets) {
    snapshots.set(target.id, buildReplySnapshot(target, nameById.get(target.senderId) ?? "Member"));
  }
  return snapshots;
}

// ── Custom message reactions ─────────────────────────────────────────────
// Summaries keyed by message id for a page of messages (chip + who list).
async function reactionsFor(
  messageIds: string[],
  viewerId: string,
): Promise<Map<string, MessageReactionSummary>> {
  const summaries = new Map<string, MessageReactionSummary>();
  const ids = [...new Set(messageIds.filter((id) => UUID_RE.test(id)))];
  if (!ids.length) return summaries;
  const rows = await db
    .select({
      messageId: messageReactionsTable.messageId,
      reaction: messageReactionsTable.reaction,
      userId: messageReactionsTable.userId,
      firstName: usersTable.firstName,
      lastName: usersTable.lastName,
      profilePhoto: usersTable.profilePhoto,
      role: usersTable.role,
    })
    .from(messageReactionsTable)
    .innerJoin(usersTable, eq(usersTable.id, messageReactionsTable.userId))
    .where(inArray(messageReactionsTable.messageId, ids))
    .orderBy(messageReactionsTable.createdAt);
  const byMessage = new Map<string, { reaction: string; userId: string; name: string; profilePhoto: string | null }[]>();
  for (const row of rows) {
    const list = byMessage.get(row.messageId) ?? [];
    list.push({
      reaction: row.reaction,
      userId: row.userId,
      name: row.role === "ADMIN" ? "Grit&Gigs Admin" : fullName(row),
      profilePhoto: row.role === "ADMIN" ? "/logo.svg?v=4" : row.profilePhoto,
    });
    byMessage.set(row.messageId, list);
  }
  for (const [messageId, list] of byMessage) {
    summaries.set(messageId, summarizeReactions(list, viewerId));
  }
  return summaries;
}

const EMPTY_REACTIONS: MessageReactionSummary = { types: [], count: 0, mine: null, entries: [] };

/**
 * Ids (from `candidateIds`, or everyone when omitted) who follow `meId`
 * OR whom `meId` follows — either direction counts as a connection.
 */
async function followConnectedIds(meId: string, candidateIds?: string[]): Promise<Set<string>> {
  const valid = candidateIds?.filter((id) => UUID_RE.test(id));
  if (candidateIds && !valid?.length) return new Set();
  const rows = await db
    .select({ followerId: communityFollowsTable.followerId, followingId: communityFollowsTable.followingId })
    .from(communityFollowsTable)
    .where(
      valid?.length
        ? or(
            and(eq(communityFollowsTable.followerId, meId), inArray(communityFollowsTable.followingId, valid)),
            and(eq(communityFollowsTable.followingId, meId), inArray(communityFollowsTable.followerId, valid)),
          )
        : or(eq(communityFollowsTable.followerId, meId), eq(communityFollowsTable.followingId, meId)),
    );
  const connected = new Set<string>();
  for (const r of rows) {
    const other = r.followerId === meId ? r.followingId : r.followerId;
    if (other !== meId) connected.add(other);
  }
  return connected;
}

/**
 * Message-request rule (amu): a sender who is NOT followed by the recipient
 * must send a request first. Auto-accept only when the recipient follows
 * the sender (recipient is sender's follower). Sender merely following the
 * recipient is NOT enough. Mutual follow is covered by this same check.
 */
async function recipientFollowsSender(recipientId: string, senderId: string): Promise<boolean> {
  const [row] = await db
    .select({ followerId: communityFollowsTable.followerId })
    .from(communityFollowsTable)
    .where(and(
      eq(communityFollowsTable.followerId, recipientId),
      eq(communityFollowsTable.followingId, senderId),
    ))
    .limit(1);
  return !!row;
}

type ConvRow = typeof conversationsTable.$inferSelect;

/** Request state from the caller's point of view. */
function requestState(conv: ConvRow, meId: string): "accepted" | "pending_incoming" | "pending_outgoing" | "declined" {
  if (conv.isGroup || !conv.requestStatus || conv.requestStatus === "accepted") return "accepted";
  if (conv.requestStatus === "declined") return "declined";
  return conv.requesterId === meId ? "pending_outgoing" : "pending_incoming";
}

async function notifyMessageRequest(req: Request, recipientId: string, convId: string): Promise<void> {
  const name = req.user!.firstName;
  await db.insert(notificationsTable).values({
    userId: recipientId,
    type: "MESSAGE_REQUEST",
    title: `Message request from ${name}`,
    message: `${name} wants to message you. Accept to start chatting.`,
    linkUrl: `/messages.html?conversation=${convId}&tab=requests`,
  }).catch(() => {});
  const io = req.app.get("io");
  if (io) io.to(`user:${recipientId}`).emit("message:request", { conversationId: convId, requestStatus: "pending", fromUserId: req.user!.id });
}


/** Loads the group and rejects non-owners before any upload is accepted. */
async function requireGroupOwner(req: Request, res: Response, next: NextFunction): Promise<void> {
  const group = await resolveGroup(String(req.params.groupId || ""), req.user!.id);
  if (!group) {
    res.status(404).json({ success: false, message: "Group not found" });
    return;
  }
  if (group.ownerId !== req.user!.id) {
    res.status(403).json({ success: false, message: "Only the group owner can change the group photo" });
    return;
  }
  (req as Request & { resolvedGroup?: ResolvedGroup }).resolvedGroup = group;
  next();
}

const router: IRouter = Router();

function runMessageUpload(req: Request, res: Response, next: NextFunction): void {
  upload.array("files", 10)(req, res, (err: unknown) => {
    if (err) {
      const msg = err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE"
        ? "File too large — max 20 MB per file"
        : err instanceof multer.MulterError && err.code === "LIMIT_FILE_COUNT"
          ? "Too many files — max 10 at a time"
          : err instanceof Error ? err.message : "Upload rejected";
      res.status(400).json({ success: false, message: msg });
      return;
    }
    next();
  });
}

router.post("/messages/upload", authenticate, runMessageUpload, async (req, res): Promise<void> => {
  const files = (req.files as Express.Multer.File[]) ?? [];
  if (!files.length) {
    res.status(400).json({ success: false, message: "No files uploaded" });
    return;
  }
  const result: { name: string; url: string; size: number; mimeType: string }[] = [];
  for (const f of files) {
    const supabaseUrl = await uploadToSupabase(fs.readFileSync(f.path), f.originalname, "messages", false, f.mimetype || "application/octet-stream");
    if (!supabaseUrl) {
      result.push({ name: f.originalname, url: `/uploads/messages/${f.filename}`, size: f.size, mimeType: f.mimetype });
    } else {
      result.push({ name: f.originalname, url: supabaseUrl, size: f.size, mimeType: f.mimetype });
    }
  }
  res.json({ success: true, data: { files: result } });
});

router.get("/messages/admin-id", async (_req, res): Promise<void> => {
  const [admin] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.email, "amuthavananfl@gmail.com")).limit(1);
  res.json({ success: true, data: { adminId: admin?.id ?? null } });
});

router.get("/messages/online-users", authenticate, async (req, res): Promise<void> => {
  const io = req.app.get("io") as unknown as { onlineUsers?: Map<string, Set<string>> };
  const map = io?.onlineUsers;
  const onlineIds: string[] = [];
  if (map) {
    for (const [userId, sockets] of map) {
      if (sockets.size > 0) onlineIds.push(userId);
    }
  }
  const myRole = req.user!.role;
  const myId = req.user!.id;
  const [admin] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.email, "amuthavananfl@gmail.com")).limit(1);
  const adminId = admin?.id ?? null;
  let result: string[];
  if (myRole === "ADMIN" || myId === adminId) {
    result = onlineIds;
  } else {
    result = onlineIds.filter(id => id !== adminId);
  }
  const presence: Record<string, { online: boolean; lastSeenAt: string | null }> = {};
  if (result.length) {
    const rows = await db.select({ id: usersTable.id, lastSeenAt: usersTable.lastSeenAt }).from(usersTable).where(inArray(usersTable.id, result));
    for (const r of rows) presence[r.id] = { online: true, lastSeenAt: r.lastSeenAt ? new Date(r.lastSeenAt).toISOString() : null };
  }
  res.json({ success: true, data: { onlineUserIds: result, presence } });
});

router.get("/messages/unread-count", authenticate, async (req, res): Promise<void> => {
  const myId = req.user!.id;
  const result = await pool.query(
    `WITH visible AS (
       SELECT c.id, c.is_group, c.request_status, c.requester_id
       FROM conversations c
       WHERE (
         (c.is_group = FALSE AND (c.user1_id = $1 OR c.user2_id = $1))
         OR (
           c.is_group = TRUE
           AND EXISTS (
             SELECT 1 FROM conversation_participants cp
             WHERE cp.conversation_id = c.id AND cp.user_id = $1
           )
         )
       )
       AND NOT (
         c.is_group = TRUE
         AND (c.group_id IS NOT NULL OR c.squad_order_id IS NOT NULL OR c.project_bid_id IS NOT NULL)
       )
     )
     SELECT
       (
         SELECT COUNT(*)::int
         FROM messages m
         JOIN visible v ON v.id = m.conversation_id
         WHERE m.sender_id <> $1
           AND m.read_at IS NULL
           AND NOT (
             v.is_group = FALSE
             AND v.request_status = 'pending'
             AND v.requester_id IS DISTINCT FROM $1
           )
       ) AS unread,
       (
         SELECT COUNT(*)::int
         FROM visible v
         WHERE v.is_group = FALSE
           AND v.request_status = 'pending'
           AND v.requester_id IS DISTINCT FROM $1
       ) AS "requestCount"`,
    [myId],
  );
  const unread = Number(result.rows[0]?.unread ?? 0);
  const requestCount = Number(result.rows[0]?.requestCount ?? 0);
  res.json({ success: true, data: { unread, requestCount, total: unread + requestCount } });
});

router.get("/messages/conversations", authenticate, async (req, res): Promise<void> => {
  const directConversations = await db
    .select()
    .from(conversationsTable)
    .where(
      or(
        eq(conversationsTable.user1Id, req.user!.id),
        eq(conversationsTable.user2Id, req.user!.id),
      ),
    )
    .orderBy(desc(conversationsTable.lastMessageAt));

  const myParticipations = await db
    .select({ conversationId: conversationParticipantsTable.conversationId })
    .from(conversationParticipantsTable)
    .where(eq(conversationParticipantsTable.userId, req.user!.id));

  const participationIds = myParticipations.map(p => p.conversationId);
  const groupConversations = participationIds.length
    ? await db
        .select()
        .from(conversationsTable)
        .where(and(sql`${conversationsTable.isGroup} = TRUE`, inArray(conversationsTable.id, participationIds)))
        .orderBy(desc(conversationsTable.lastMessageAt))
    : [];

  const seen = new Set<string>();
  const ordered: typeof conversationsTable.$inferSelect[] = [];
  for (const c of directConversations.concat(groupConversations)) {
    // Squad/project group chats never show in platform Messages (data kept;
    // direct, community-group, order and match chats stay).
    if (c.isGroup && (c.groupId || c.squadOrderId || c.projectBidId)) continue;
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    ordered.push(c);
  }
  const conversations = ordered.sort((a, b) => new Date(b.lastMessageAt ?? 0).getTime() - new Date(a.lastMessageAt ?? 0).getTime());

  if (!conversations.length) { res.json({ success: true, data: { conversations: [], requestCount: 0 } }); return; }

  const myId = req.user!.id;
  const otherIds = conversations.filter(c => !c.isGroup).map(c => c.user1Id === myId ? c.user2Id : c.user1Id);
  const convIds = conversations.map(c => c.id);

  const [users, lastMsgs, unreadCounts, participantRows] = await Promise.all([
    db.select({ id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, profilePhoto: usersTable.profilePhoto, kycVerified: usersTable.kycVerified, role: usersTable.role, isActive: usersTable.isActive, city: usersTable.city, tagline: usersTable.tagline, lastSeenAt: usersTable.lastSeenAt })
      .from(usersTable).where(inArray(usersTable.id, otherIds)),
    (async () => {
      const res = await pool.query(
        `SELECT DISTINCT ON (conversation_id) conversation_id AS "conversationId", id, sender_id AS "senderId", message_text AS "messageText", created_at AS "createdAt", attachments
         FROM messages WHERE conversation_id = ANY($1::uuid[])
         ORDER BY conversation_id, created_at DESC`,
        [convIds],
      );
      return res.rows;
    })(),
    (async () => {
      const res = await pool.query(
        `SELECT conversation_id, COUNT(*)::int AS cnt
         FROM messages WHERE conversation_id = ANY($1::uuid[]) AND sender_id != $2 AND read_at IS NULL
         GROUP BY conversation_id`,
        [convIds, myId],
      );
      return res.rows;
    })(),
    convIds.length ? db.select({ conversationId: conversationParticipantsTable.conversationId, userId: conversationParticipantsTable.userId }).from(conversationParticipantsTable).where(inArray(conversationParticipantsTable.conversationId, convIds)) : [],
  ]);

  // For project team chats, resolve the client (project owner) so the squad can
  // always see who hired them.
  const projectBidIdByConv = new Map<string, string>();
  for (const c of conversations) {
    if (c.isGroup && c.projectBidId) projectBidIdByConv.set(c.id, c.projectBidId);
  }
  let projectUserByConvId = new Map<string, { userId: string; user: { id: string; firstName: string; lastName: string | null; profilePhoto: string | null; kycVerified: boolean } | null }>();
  if (projectBidIdByConv.size) {
    const projRows = await db
      .select({ projectId: projectsTable.id, userId: projectsTable.userId, title: projectsTable.title })
      .from(projectsTable);
    const clientIdByBid = new Map<string, string>();
    for (const pr of projRows) clientIdByBid.set(pr.projectId, pr.userId);
    const bidsRows = await db
      .select({ id: projectBidsTable.id, projectId: projectBidsTable.projectId })
      .from(projectBidsTable)
      .where(inArray(projectBidsTable.id, [...projectBidIdByConv.values()]));
    const clientIdByProjectBid = new Map<string, string>();
    for (const b of bidsRows) clientIdByProjectBid.set(b.id, clientIdByBid.get(b.projectId) ?? "");
    const clientIds = [...new Set(bidsRows.map(b => clientIdByBid.get(b.projectId)).filter(Boolean) as string[])];
    const clientUsers = clientIds.length
      ? await db
          .select({ id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, profilePhoto: usersTable.profilePhoto, kycVerified: usersTable.kycVerified })
          .from(usersTable)
          .where(inArray(usersTable.id, clientIds))
      : [];
    const clientUserMap = new Map(clientUsers.map(u => [u.id, u]));
    projectUserByConvId = new Map(
      [...projectBidIdByConv.entries()].map(([convId, bidId]) => {
        const clientId = clientIdByProjectBid.get(bidId) ?? "";
        return [convId, { userId: clientId, user: clientUserMap.get(clientId) ?? null }] as const;
      })
    );
  }

  const [admin] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.email, "amuthavananfl@gmail.com")).limit(1);
  const adminId2 = admin?.id ?? "";
  const userMap = new Map(users.map(u => [u.id, u]));
  const lastMsgMap = new Map((lastMsgs || []).map(m => [m.conversationId, m]));
  const unreadMap = new Map((unreadCounts || []).map(r => [r.conversation_id, r.cnt]));
  const participantsByConv = new Map<string, { userId: string }[]>();
  for (const p of participantRows) {
    const arr = participantsByConv.get(p.conversationId) ?? [];
    arr.push(p);
    participantsByConv.set(p.conversationId, arr);
  }

  const projectedParticipants = participantsByConv.size
    ? await db
        .select({ id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, profilePhoto: usersTable.profilePhoto, kycVerified: usersTable.kycVerified })
        .from(usersTable)
        .where(inArray(usersTable.id, [...new Set(participantRows.map(p => p.userId))]))
    : [];
  await attachPlanBadges(projectedParticipants);
  const participantUserMap = new Map(projectedParticipants.map(u => [u.id, u]));

  // Community groups carry their own photo; squad/project group chats have no
  // community_groups row and simply get nulls below.
  const groupConvIds = conversations.filter(c => c.isGroup).map(c => c.id);
  const communityGroupRows = groupConvIds.length
    ? await db
        .select({ id: communityGroupsTable.id, conversationId: communityGroupsTable.conversationId, photoUrl: communityGroupsTable.photoUrl, bannerUrl: communityGroupsTable.bannerUrl })
        .from(communityGroupsTable)
        .where(inArray(communityGroupsTable.conversationId, groupConvIds))
    : [];
  const communityGroupByConv = new Map(communityGroupRows.map(g => [g.conversationId, g]));

  const result = conversations.map(c => {
    if (c.isGroup) {
      const members = (participantsByConv.get(c.id) ?? []).map(p => participantUserMap.get(p.userId)).filter(Boolean);
      const teamProj = c.projectBidId ? projectUserByConvId.get(c.id) ?? null : null;
      return {
        ...c,
        otherUser: null,
        isGroup: true,
        groupName: c.groupName ?? "Circle Chat",
        groupPhoto: communityGroupByConv.get(c.id)?.photoUrl ?? c.groupPhotoUrl ?? null,
        groupBanner: communityGroupByConv.get(c.id)?.bannerUrl ?? c.groupBannerUrl ?? null,
        communityGroupId: communityGroupByConv.get(c.id)?.id ?? null,
        members,
        clientId: teamProj ? teamProj.userId : null,
        client: teamProj ? teamProj.user : null,
        isAdminConv: false,
        lastMessage: lastMsgMap.get(c.id) ?? null,
        unreadCount: unreadMap.get(c.id) ?? 0,
      };
    }
    const otherId = c.user1Id === myId ? c.user2Id : c.user1Id;
    let other = userMap.get(otherId) ?? null;
    const isAdminConv = (other && adminId2 && (other as any).id === adminId2) || (other && (other as any).role === "ADMIN") || false;
    if (isAdminConv) other = { ...(other as any), firstName: "Grit&Gigs", lastName: "Admin", profilePhoto: "/logo.svg?v=4" };
    return { ...c, otherUser: other, isAdminConv, lastMessage: lastMsgMap.get(c.id) ?? null, unreadCount: unreadMap.get(c.id) ?? 0 };
  });

  const directUsers = result.map(c => c.otherUser).filter(Boolean);
  await attachPlanBadges(directUsers);

  const ioMap = (req.app.get("io") as unknown as { onlineUsers?: Map<string, Set<string>> })?.onlineUsers;
  for (const c of result as Array<Record<string, unknown>>) {
    const other = c.otherUser as { id: string; lastSeenAt?: Date | string | null; isOnline?: boolean } | null;
    if (other) {
      other.isOnline = !!(ioMap && ioMap.get(other.id)?.size);
      if (other.lastSeenAt) other.lastSeenAt = new Date(other.lastSeenAt).toISOString();
    }
    c.requestState = requestState(c as unknown as ConvRow, myId);
  }
  const requestCount = conversations.filter(c => requestState(c, myId) === "pending_incoming").length;

  res.json({ success: true, data: { conversations: result, requestCount } });
});

router.post("/messages/conversations/with/:userId", authenticate, async (req, res): Promise<void> => {
  const otherId = String(req.params.userId);
  if (otherId === req.user!.id) {
    res.status(400).json({ success: false, message: "Cannot message yourself" });
    return;
  }

  let { orderId: reqOrderId, matchId: reqMatchId, projectBidId: reqBidId } = (req.body || {}) as { orderId?: string; matchId?: string; projectBidId?: string };

  if (reqOrderId) {
    // Caller AND the other user must be the two parties — otherwise anyone
    // with an order of their own could auto-accept a chat with a stranger,
    // bypassing the message-request gate.
    const pair = (buyer: unknown, seller: unknown) =>
      or(
        and(eq(buyer as never, req.user!.id), eq(seller as never, otherId)),
        and(eq(buyer as never, otherId), eq(seller as never, req.user!.id)),
      );
    const [ord] = await db
      .select({ id: ordersTable.id })
      .from(ordersTable)
      .where(and(eq(ordersTable.id, reqOrderId), pair(ordersTable.buyerId, ordersTable.sellerId)))
      .limit(1);
    if (!ord) {
      const [cOrd] = await db
        .select({ id: communityOrdersTable.id })
        .from(communityOrdersTable)
        .where(and(eq(communityOrdersTable.id, reqOrderId), pair(communityOrdersTable.buyerId, communityOrdersTable.sellerId)))
        .limit(1);
      if (!cOrd) { res.status(403).json({ success: false, message: "You are not involved in this order" }); return; }
      reqOrderId = undefined;
    }
  }
  if (reqMatchId) {
    const [mt] = await db
      .select({ id: barterMatchesTable.id })
      .from(barterMatchesTable)
      .where(and(eq(barterMatchesTable.id, reqMatchId), or(
        and(eq(barterMatchesTable.user1Id, req.user!.id), eq(barterMatchesTable.user2Id, otherId)),
        and(eq(barterMatchesTable.user1Id, otherId), eq(barterMatchesTable.user2Id, req.user!.id)),
      )))
      .limit(1);
    if (!mt) { res.status(403).json({ success: false, message: "You are not part of this barter match" }); return; }
  }

  // If a specific work context is provided, look for a conversation with THAT EXACT context first
  if (reqOrderId) {
    const [byOrder] = await db.select().from(conversationsTable).where(eq(conversationsTable.orderId, reqOrderId)).limit(1);
    if (byOrder) { res.json({ success: true, data: { conversation: byOrder } }); return; }
    // Has orderId context but no conversation yet — will create new one below (don't reuse old user conv)
  }
  if (reqMatchId) {
    const [byMatch] = await db.select().from(conversationsTable).where(eq(conversationsTable.matchId, reqMatchId)).limit(1);
    if (byMatch) { res.json({ success: true, data: { conversation: byMatch } }); return; }
    // Has matchId context but no conversation yet — will create new one below
  }

  // Only look for existing generic conversation if NO specific context was provided
  const [existing] = (!reqOrderId && !reqMatchId && !reqBidId) ? await db
    .select()
    .from(conversationsTable)
    .where(
      and(
        or(
          and(eq(conversationsTable.user1Id, req.user!.id), eq(conversationsTable.user2Id, otherId)),
          and(eq(conversationsTable.user1Id, otherId), eq(conversationsTable.user2Id, req.user!.id)),
        ),
        // Only match generic conversations with no context attached
        sql`${conversationsTable.orderId} IS NULL AND ${conversationsTable.matchId} IS NULL AND ${conversationsTable.projectBidId} IS NULL`,
      ),
    )
    .limit(1) : [null];

  const firstText = typeof req.body?.messageText === "string" ? req.body.messageText.trim().slice(0, 2000) : "";
  if (existing) {
    const state = requestState(existing, req.user!.id);
    if (state === "accepted" || state === "pending_incoming") {
      res.json({ success: true, data: { conversation: existing, requestStatus: existing.requestStatus, requestState: state } });
      return;
    }
    if (state === "pending_outgoing") {
      // Allow attaching the first request message if none was sent yet.
      if (firstText) {
        const [sent] = await db.select({ id: messagesTable.id }).from(messagesTable)
          .where(and(eq(messagesTable.conversationId, existing.id), eq(messagesTable.senderId, req.user!.id))).limit(1);
        if (!sent) {
          await db.insert(messagesTable).values({ conversationId: existing.id, senderId: req.user!.id, messageText: firstText, attachments: [] });
          await db.update(conversationsTable).set({ lastMessageAt: new Date() }).where(eq(conversationsTable.id, existing.id));
          await notifyMessageRequest(req, otherId, existing.id);
        }
      }
      res.json({ success: true, data: { conversation: existing, requestStatus: "pending", requestState: state } });
      return;
    }
    // Declined: starting again sends a fresh request (requester = caller),
    // unless the recipient follows the sender now — then it auto-accepts.
    const nowAuto = req.user!.role === "ADMIN" || await recipientFollowsSender(otherId, req.user!.id);
    const [reset] = await db.update(conversationsTable).set({
      requestStatus: nowAuto ? "accepted" : "pending",
      requesterId: nowAuto ? null : req.user!.id,
      requestedAt: nowAuto ? null : new Date(),
      requestRespondedAt: null, lastMessageAt: new Date(),
    }).where(eq(conversationsTable.id, existing.id)).returning();
    if (firstText) {
      await db.insert(messagesTable).values({ conversationId: existing.id, senderId: req.user!.id, messageText: firstText, attachments: [] });
      if (!nowAuto) await notifyMessageRequest(req, otherId, existing.id);
    }
    res.json({ success: true, data: { conversation: reset, requestStatus: reset.requestStatus, requestState: requestState(reset, req.user!.id) } });
    return;
  }

  // When a specific context is provided, look up or verify the relationship
  if (reqBidId) {
    const [bid] = await db
      .select()
      .from(projectBidsTable)
      .where(and(eq(projectBidsTable.id, reqBidId), eq(projectBidsTable.status, "ACCEPTED")))
      .limit(1);
    if (!bid) { res.status(403).json({ success: false, message: "Invalid or unaccepted bid" }); return; }
    const [proj] = await db
      .select({ userId: projectsTable.userId })
      .from(projectsTable)
      .where(eq(projectsTable.id, bid.projectId))
      .limit(1);
    if (!proj) { res.status(403).json({ success: false, message: "Project not found" }); return; }
    if (!((bid.userId === req.user!.id && proj.userId === otherId) || (bid.userId === otherId && proj.userId === req.user!.id))) {
      res.status(403).json({ success: false, message: "You are not involved in this bid" }); return;
    }
    const [byBid] = await db.select().from(conversationsTable).where(eq(conversationsTable.projectBidId, reqBidId)).limit(1);
    if (byBid) { res.json({ success: true, data: { conversation: byBid } }); return; }
  }

  // Message requests: a brand-new direct chat from a sender the recipient
  // does not follow starts as a request the recipient must accept (from
  // Notifications or the Requests tab) before any chatting. Auto-accepted
  // only when: work context (order/match/bid), recipient follows sender,
  // or either side is an admin.
  const matchId = reqMatchId ?? null;
  const orderId = reqOrderId ?? null;
  const projectBidId = reqBidId ?? null;
  let autoAccept = !!(matchId || orderId || projectBidId);
  if (!autoAccept) {
    const [other] = await db.select({ role: usersTable.role }).from(usersTable).where(eq(usersTable.id, otherId)).limit(1);
    if (!other) { res.status(404).json({ success: false, message: "User not found" }); return; }
    autoAccept = other.role === "ADMIN" || req.user!.role === "ADMIN" || await recipientFollowsSender(otherId, req.user!.id);
  }

  const [conv] = await db
    .insert(conversationsTable)
    .values({
      user1Id: req.user!.id,
      user2Id: otherId,
      matchId,
      orderId,
      projectBidId,
      lastMessageAt: new Date(),
      requestStatus: autoAccept ? "accepted" : "pending",
      requesterId: autoAccept ? null : req.user!.id,
      requestedAt: autoAccept ? null : new Date(),
    })
    .returning();

  if (!autoAccept && firstText) {
    await db.insert(messagesTable).values({ conversationId: conv.id, senderId: req.user!.id, messageText: firstText, attachments: [] });
    await notifyMessageRequest(req, otherId, conv.id);
  }

  res.status(201).json({ success: true, data: { conversation: conv, requestStatus: conv.requestStatus, requestState: requestState(conv, req.user!.id), created: true } });
});

// ── Accept / decline a message request (recipient only) ──
async function respondToRequest(req: Request, res: Response, accept: boolean): Promise<void> {
  const convId = String(req.params.conversationId);
  const [conv] = UUID_RE.test(convId)
    ? await db.select().from(conversationsTable).where(eq(conversationsTable.id, convId)).limit(1)
    : [];
  if (!conv || conv.isGroup) { res.status(404).json({ success: false, message: "Conversation not found" }); return; }
  if (conv.user1Id !== req.user!.id && conv.user2Id !== req.user!.id) { res.status(403).json({ success: false, message: "Forbidden" }); return; }
  if (conv.requestStatus !== "pending") { res.status(400).json({ success: false, message: "This request was already answered" }); return; }
  if (conv.requesterId === req.user!.id) { res.status(403).json({ success: false, message: "Only the recipient can answer this request" }); return; }
  const [updated] = await db.update(conversationsTable).set({
    requestStatus: accept ? "accepted" : "declined",
    requestRespondedAt: new Date(),
  }).where(eq(conversationsTable.id, convId)).returning();
  const requesterId = conv.requesterId;
  if (requesterId) {
    await db.insert(notificationsTable).values({
      userId: requesterId,
      type: accept ? "MESSAGE_REQUEST_ACCEPTED" : "MESSAGE_REQUEST_DECLINED",
      title: accept ? "Message request accepted" : "Message request declined",
      message: accept
        ? `${req.user!.firstName} accepted your message request. You can chat now.`
        : `${req.user!.firstName} declined your message request.`,
      linkUrl: `/messages.html?conversation=${convId}`,
    }).catch(() => {});
    const io = req.app.get("io");
    if (io) io.to(`user:${requesterId}`).emit(accept ? "message:request-accepted" : "message:request-declined", { conversationId: convId, requestStatus: updated.requestStatus });
  }
  res.json({ success: true, data: { conversation: updated, requestStatus: updated.requestStatus, requestState: requestState(updated, req.user!.id) } });
}
router.post("/messages/conversations/:conversationId/request/accept", authenticate, async (req, res): Promise<void> => { await respondToRequest(req, res, true); });
router.post("/messages/conversations/:conversationId/request/decline", authenticate, async (req, res): Promise<void> => { await respondToRequest(req, res, false); });

// ── Create or get admin support conversation for the current user ──
router.post("/messages/admin-conversation", authenticate, async (req, res): Promise<void> => {
  const userId = req.user!.id;
  const [admin] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.email, "amuthavananfl@gmail.com")).limit(1);
  if (!admin) { res.status(500).json({ success: false, message: "Admin user not found" }); return; }
  const [existing] = await db.select().from(conversationsTable).where(
    and(
      or(
        and(eq(conversationsTable.user1Id, admin.id), eq(conversationsTable.user2Id, userId)),
        and(eq(conversationsTable.user1Id, userId), eq(conversationsTable.user2Id, admin.id)),
      ),
      sql`${conversationsTable.orderId} IS NULL AND ${conversationsTable.matchId} IS NULL AND ${conversationsTable.projectBidId} IS NULL`,
    ),
  ).limit(1);
  if (existing) { res.json({ success: true, data: { conversation: existing, created: false } }); return; }
  const [conv] = await db.insert(conversationsTable).values({
    user1Id: admin.id, user2Id: userId, lastMessageAt: new Date(),
  }).returning();
  await db.insert(messagesTable).values({
    conversationId: conv.id, senderId: admin.id,
    messageText: "Welcome to Grit&Gigs Support! 👋 Feel free to ask any questions about the platform, your account, or how things work. We're here to help!",
    attachments: [],
  });
  res.status(201).json({ success: true, data: { conversation: conv, created: true } });
});

router.get("/messages/conversations/:conversationId/messages", authenticate, async (req, res): Promise<void> => {
  const convId = String(req.params.conversationId);
  const rawPage = parseInt(String(req.query.page ?? "1"), 10);
  const rawLimit = parseInt(String(req.query.limit ?? "50"), 10);
  const pageNum = Number.isFinite(rawPage) ? Math.max(1, rawPage) : 1;
  const limitNum = Number.isFinite(rawLimit) ? Math.min(200, Math.max(1, rawLimit)) : 50;
  const skip = (pageNum - 1) * limitNum;

  const [conv] = await db.select().from(conversationsTable).where(eq(conversationsTable.id, convId));
  if (!conv) { res.status(404).json({ success: false, message: "Conversation not found" }); return; }
  let isGroupMember = false;
  if (conv.isGroup) {
    const [part] = await db.select({ id: conversationParticipantsTable.id }).from(conversationParticipantsTable)
      .where(and(eq(conversationParticipantsTable.conversationId, convId), eq(conversationParticipantsTable.userId, req.user!.id)))
      .limit(1);
    isGroupMember = !!part;
  }
  if (!conv.isGroup && conv.user1Id !== req.user!.id && conv.user2Id !== req.user!.id) { res.status(403).json({ success: false, message: "Forbidden" }); return; }
  if (conv.isGroup && !isGroupMember) { res.status(403).json({ success: false, message: "Forbidden" }); return; }

  const messages = await db
    .select()
    .from(messagesTable)
    .where(eq(messagesTable.conversationId, convId))
    .orderBy(messagesTable.createdAt)
    .limit(limitNum)
    .offset(skip);

  const senderIds = [...new Set(messages.map(m => m.senderId))];
  const senders = senderIds.length ? await db
    .select({ id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, profilePhoto: usersTable.profilePhoto, kycVerified: usersTable.kycVerified })
    .from(usersTable)
    .where(inArray(usersTable.id, senderIds)) : [];
  const [admin] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.email, "amuthavananfl@gmail.com")).limit(1);
  const senderMap = new Map(senders.map(s => [s.id, admin && s.id === admin.id ? { ...s, firstName: "Grit&Gigs", lastName: "Admin", profilePhoto: "/logo.svg?v=4" } : s]));
  const replySnapshots = await replySnapshotsFor(messages, convId);
  const reactionSummaries = await reactionsFor(messages.map(m => m.id), req.user!.id);
  const result = messages.map(m => ({
    ...m,
    sender: senderMap.get(m.senderId) ?? null,
    replyTo: m.replyToId ? replySnapshots.get(m.replyToId) ?? null : null,
    reactions: reactionSummaries.get(m.id) ?? EMPTY_REACTIONS,
  }));

  if (!conv.requestStatus || conv.requestStatus === "accepted") {
    db.update(messagesTable)
      .set({ readAt: new Date() })
      .where(and(eq(messagesTable.conversationId, convId), ne(messagesTable.senderId, req.user!.id), sql`${messagesTable.readAt} IS NULL`))
      .then(() => {
        const io = req.app.get("io");
        if (io) io.to(`conv:${convId}`).emit("message:read", { conversationId: convId, readerId: req.user!.id, readAt: new Date().toISOString() });
      })
      .catch(() => {});
  }

  const otherUserId = !conv.isGroup ? (conv.user1Id === req.user!.id ? conv.user2Id : conv.user1Id) : null;
  res.json({ success: true, data: { messages: result, page: pageNum, otherUserId, conversation: { id: conv.id, isGroup: conv.isGroup ?? false, groupName: conv.groupName ?? null, requestStatus: conv.requestStatus, requesterId: conv.requesterId, requestState: requestState(conv, req.user!.id) } } });
});

// ── Get or create the group chat for a Grit Circle ─────────────────────────
router.get("/messages/squad/:squadId/group", authenticate, async (req, res): Promise<void> => {
  const squadId = String(req.params.squadId);
  const [inSquad] = await db
    .select({ id: squadMembersTable.id })
    .from(squadMembersTable)
    .where(and(eq(squadMembersTable.squadId, squadId), eq(squadMembersTable.userId, req.user!.id)))
    .limit(1);
  if (!inSquad) { res.status(403).json({ success: false, message: "You must be in this circle" }); return; }

  let [conv] = await db.select().from(conversationsTable).where(and(eq(conversationsTable.groupId, squadId), sql`${conversationsTable.isGroup} = TRUE`)).limit(1);
  if (!conv) {
    const [squad] = await db.select().from(squadsTable).where(eq(squadsTable.id, squadId)).limit(1);
    const [newConv] = await db.insert(conversationsTable).values({
      user1Id: req.user!.id,
      user2Id: req.user!.id,
      isGroup: true,
      groupName: squad?.name ?? "Circle Chat",
      groupId: squadId,
      lastMessageAt: new Date(),
    }).returning();
    conv = newConv;
    const memberRows = await db
      .select({ userId: squadMembersTable.userId })
      .from(squadMembersTable)
      .where(eq(squadMembersTable.squadId, squadId));
    if (memberRows.length) {
      await db.insert(conversationParticipantsTable).values(memberRows.map(m => ({ conversationId: conv!.id, userId: m.userId }))).onConflictDoNothing();
    }
  }

  const [participants, squad] = await Promise.all([
    db.select({ userId: conversationParticipantsTable.userId, joinedAt: conversationParticipantsTable.joinedAt })
      .from(conversationParticipantsTable).where(eq(conversationParticipantsTable.conversationId, conv.id)),
    db.select().from(squadsTable).where(eq(squadsTable.id, squadId)).limit(1),
  ]);
  const memberIds = participants.map(p => p.userId);
  const memberUsers = memberIds.length
    ? await db.select({ id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, profilePhoto: usersTable.profilePhoto, kycVerified: usersTable.kycVerified })
        .from(usersTable).where(inArray(usersTable.id, memberIds))
    : [];

  res.json({
    success: true,
    data: {
      conversation: { ...conv, members: await (async () => { await attachPlanBadges(memberUsers); return memberUsers; })() },
      squad: squad,
    },
  });
});

router.post("/messages/conversations/:conversationId/messages", authenticate, async (req, res): Promise<void> => {
  const convId = String(req.params.conversationId);
  const body = (req.body ?? {}) as { messageText?: unknown; attachments?: unknown; replyToId?: unknown };
  const messageText = typeof body.messageText === "string" ? body.messageText.slice(0, 5000) : "";
  const attachments = Array.isArray(body.attachments) ? body.attachments.slice(0, 10) : [];
  const parsedReply = parseReplyToId(body.replyToId);
  if (!parsedReply.ok) { res.status(400).json({ success: false, code: "REPLY_TARGET_INVALID", message: "Invalid reply target" }); return; }
  const replyToId = parsedReply.value;
  const sharedPostId = typeof req.body?.sharedPostId === "string" && req.body.sharedPostId.trim() ? req.body.sharedPostId.trim() : null;
  const sharedProfileId = typeof req.body?.sharedProfileId === "string" && req.body.sharedProfileId.trim() ? req.body.sharedProfileId.trim() : null;
  const hasAtts = Array.isArray(attachments) && attachments.length > 0;

  if (sharedPostId && sharedProfileId) { res.status(400).json({ success: false, message: "Share only one post or profile at a time" }); return; }
  // A shared post/profile is the message; the note (messageText) is optional.
  if (!messageText.trim() && !hasAtts && !sharedPostId && !sharedProfileId) { res.status(400).json({ success: false, message: "Message cannot be empty" }); return; }

  const [conv] = await db.select().from(conversationsTable).where(eq(conversationsTable.id, convId));
  if (!conv) { res.status(404).json({ success: false, message: "Conversation not found" }); return; }
  let isGroupMember = false;
  if (conv.isGroup) {
    const [part] = await db.select({ id: conversationParticipantsTable.id }).from(conversationParticipantsTable)
      .where(and(eq(conversationParticipantsTable.conversationId, convId), eq(conversationParticipantsTable.userId, req.user!.id)))
      .limit(1);
    isGroupMember = !!part;
  }
  if (!conv.isGroup && conv.user1Id !== req.user!.id && conv.user2Id !== req.user!.id) { res.status(403).json({ success: false, message: "Forbidden" }); return; }
  if (conv.isGroup && !isGroupMember) { res.status(403).json({ success: false, message: "Forbidden" }); return; }

  // Message-request gate: pending chats allow exactly one first message from
  // the requester (the request itself); the recipient must accept before
  // replying; declined chats accept nothing until a fresh request is sent.
  let isFirstRequestMessage = false;
  if (!conv.isGroup && conv.requestStatus && conv.requestStatus !== "accepted") {
    if (conv.requestStatus === "declined") {
      res.status(403).json({ success: false, code: "MESSAGE_REQUEST_DECLINED", message: "This message request was declined. Send a new request to try again." });
      return;
    }
    if (conv.requesterId !== req.user!.id) {
      res.status(403).json({ success: false, code: "MESSAGE_REQUEST_NOT_ACCEPTED", message: "Accept the message request before replying." });
      return;
    }
    const since = conv.requestedAt ? new Date(conv.requestedAt) : new Date(0);
    const [sent] = await db.select({ id: messagesTable.id, createdAt: messagesTable.createdAt }).from(messagesTable)
      .where(and(eq(messagesTable.conversationId, convId), eq(messagesTable.senderId, req.user!.id)))
      .orderBy(desc(messagesTable.createdAt)).limit(1);
    if (sent && new Date(sent.createdAt) >= since) {
      res.status(403).json({ success: false, code: "MESSAGE_REQUEST_PENDING", message: "Your message request is waiting to be accepted. You can chat once they accept." });
      return;
    }
    isFirstRequestMessage = true;
  }

  // Swipe-to-reply: the quoted message must exist in this same conversation
  // (direct or group). Checked after membership + the message-request gate
  // above, so a pending/declined chat rejects replies exactly like sends.
  let replyTarget: ReplyTargetRow | null = null;
  let replySnapshot: ReplySnapshot | null = null;
  if (replyToId) {
    const [target] = await db
      .select({
        id: messagesTable.id,
        conversationId: messagesTable.conversationId,
        senderId: messagesTable.senderId,
        messageText: messagesTable.messageText,
        attachments: messagesTable.attachments,
      })
      .from(messagesTable)
      .where(eq(messagesTable.id, replyToId))
      .limit(1);
    if (!target || !isReplyTargetInConversation(target, convId)) {
      res.status(400).json({ success: false, code: "REPLY_TARGET_NOT_FOUND", message: "You can only reply to a message in this conversation" });
      return;
    }
    replyTarget = target;
    replySnapshot = await replySnapshotFor(target);
  }

  // Rich share: the snapshot is built here from the live post/profile row —
  // a client-supplied snapshot is never trusted or stored.
  let sharedSnapshot: Record<string, unknown> | null = null;
  let sharedLabel: string | null = null;
  if (sharedPostId) {
    const [row] = UUID_RE.test(sharedPostId)
      ? await db
          .select({
            id: communityPostsTable.id,
            kind: communityPostsTable.kind,
            content: communityPostsTable.content,
            media: communityPostsTable.media,
            coverUrl: communityPostsTable.coverUrl,
            priceInr: communityPostsTable.priceInr,
            priceMaxInr: communityPostsTable.priceMaxInr,
            deliveryDays: communityPostsTable.deliveryDays,
            revisions: communityPostsTable.revisions,
            wantInr: communityPostsTable.wantInr,
            wantText: communityPostsTable.wantText,
            location: communityPostsTable.location,
            authorId: usersTable.id,
            authorFirstName: usersTable.firstName,
            authorLastName: usersTable.lastName,
            authorPhoto: usersTable.profilePhoto,
          })
          .from(communityPostsTable)
          .innerJoin(usersTable, eq(usersTable.id, communityPostsTable.userId))
          .where(eq(communityPostsTable.id, sharedPostId))
          .limit(1)
      : [];
    if (!row) { res.status(404).json({ success: false, message: "Shared post not found" }); return; }
    const mediaList = Array.isArray(row.media) ? row.media.filter((m) => m && typeof m.url === "string" && m.url) : [];
    const firstMedia = mediaList[0];
    const firstImage = mediaList.find((m) => m.type === "image");
    // Title/offer mirror the feed card: first non-empty content line, with
    // "I offer …" phrasing and hashtags stripped for the offer side.
    const firstLine = (row.content || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean)[0] || "";
    const offerText = firstLine
      .replace(/^i\s+(?:offer|can|will|do|am\s+offering)\s+/i, "")
      .replace(/^(?:offering|offers?|i'?m\s+offering)\s*[:\-]?\s*/i, "")
      .replace(/\s*#[\w-]+/g, "")
      .replace(/\s{2,}/g, " ")
      .trim()
      .slice(0, 120) || null;
    const needText = row.wantText?.trim().slice(0, 200) || null;
    sharedSnapshot = {
      type: "shared_post",
      postId: row.id,
      kind: row.kind,
      title: firstLine.slice(0, 120) || null,
      text: (row.content || "").trim().slice(0, 500),
      offerText,
      needText,
      wantText: needText,
      priceInr: row.priceInr ?? null,
      priceMaxInr: row.priceMaxInr ?? null,
      wantInr: row.wantInr ?? null,
      location: row.location?.trim().slice(0, 120) || null,
      deliveryDays: row.deliveryDays ?? null,
      revisions: row.revisions ?? null,
      author: {
        id: row.authorId,
        name: fullName({ firstName: row.authorFirstName, lastName: row.authorLastName }),
        avatar: row.authorPhoto ?? null,
      },
      media: firstMedia ? { url: firstMedia.url, type: firstMedia.type || "image" } : null,
      coverUrl: row.coverUrl || firstImage?.url || null,
      url: `/explore.html?post=${row.id}`,
    };
    const kindLabel: Record<string, string> = {
      POST: "Shared a post",
      GIG: "Shared a Gig post",
      BARTER: "Shared a Barter post",
      WIN: "Shared a Win post",
      TIPS: "Shared a Tips post",
      REEL: "Shared a clip",
      PROJECT: "Shared a Project post",
    };
    sharedLabel = kindLabel[row.kind] ?? "Shared a post";
  } else if (sharedProfileId) {
    const [profile] = UUID_RE.test(sharedProfileId)
      ? await db
          .select({ id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, profilePhoto: usersTable.profilePhoto, tagline: usersTable.tagline })
          .from(usersTable)
          .where(eq(usersTable.id, sharedProfileId))
          .limit(1)
      : [];
    if (!profile) { res.status(404).json({ success: false, message: "Shared profile not found" }); return; }
    sharedSnapshot = {
      type: "shared_profile",
      userId: profile.id,
      name: fullName(profile),
      avatar: profile.profilePhoto ?? null,
      tagline: profile.tagline ?? null,
      url: `/profile.html?id=${profile.id}`,
    };
    sharedLabel = "Shared a profile";
  }

  const isGroup = conv.isGroup ?? false;
  const recipientId = !isGroup ? (conv.user1Id === req.user!.id ? conv.user2Id : conv.user1Id) : null;

  // Contact details (email, phone) are stored exactly as written so people can
  // actually exchange them in messages. They used to be replaced with [hidden].
  const finalText = (messageText || "").trim();
  const finalAttachments = [
    ...(Array.isArray(attachments) ? attachments : []),
    ...(sharedSnapshot ? [sharedSnapshot] : []),
  ];

  const [message] = await db.insert(messagesTable).values({
    conversationId: convId,
    senderId: req.user!.id,
    messageText: finalText,
    replyToId: replyTarget?.id ?? null,
    attachments: finalAttachments,
  }).returning();
  const messagePayload = { ...message, replyTo: replySnapshot };

  await db.update(conversationsTable).set({ lastMessageAt: new Date() }).where(eq(conversationsTable.id, convId));

  const notificationTitle = isGroup
    ? (conv.groupName && conv.groupName !== "Circle" ? conv.groupName : "Circle chat")
    : `New message from ${req.user!.firstName}`;

  // Attachment-only messages store an <svg> placeholder and system messages use
  // simple markdown; scrub both so the notification shows real text, not code.
  const noteText = cleanNotificationText((finalText || "")
    .replace(/<svg[^>]*>[\s\S]*?<\/svg>\s*Attachment/gi, "[Attachment]")
    .replace(/<[^>]*>/g, ""));
  // A rich share reads as "Shared a Barter post" (+ the sender's note), never
  // as a raw link or markup.
  const notifText = sharedLabel
    ? (noteText ? `${sharedLabel}: ${noteText}` : sharedLabel).slice(0, 120)
    : noteText.slice(0, 80) || (hasAtts ? "[Attachment]" : "");
  const notificationMsg = isGroup && notifText ? `${req.user!.firstName}: ${notifText}` : notifText;

  let groupParticipants: { userId: string }[] = [];
  if (isGroup && recipientId === null) {
    groupParticipants = await db
      .select({ userId: conversationParticipantsTable.userId })
      .from(conversationParticipantsTable)
      .where(and(eq(conversationParticipantsTable.conversationId, convId), ne(conversationParticipantsTable.userId, req.user!.id)));
    if (groupParticipants.length) {
      await db.insert(notificationsTable).values(groupParticipants.map(p => ({
        userId: p.userId,
        type: "NEW_MESSAGE",
        title: notificationTitle,
        message: notificationMsg,
        linkUrl: "/dashboard#inbox",
      })));
    }
  } else if (recipientId && isFirstRequestMessage) {
    await notifyMessageRequest(req, recipientId, convId);
  } else if (recipientId) {
    await db.insert(notificationsTable).values({
      userId: recipientId,
      type: "NEW_MESSAGE",
      title: notificationTitle,
      message: notificationMsg,
      linkUrl: "/dashboard#inbox",
    });
  }

  const app = req.app;
  const io = app.get("io");
  if (io) {
    const [sender] = await db.select({ id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, profilePhoto: usersTable.profilePhoto, kycVerified: usersTable.kycVerified, role: usersTable.role }).from(usersTable).where(eq(usersTable.id, req.user!.id));
    if (sender && (sender as any).role === "ADMIN") { sender.firstName = "Grit&Gigs"; sender.lastName = "Admin"; sender.profilePhoto = "/logo.svg?v=4"; }
    await attachPlanBadge(sender);
    io.to(`conv:${convId}`).emit("message:new", { ...messagePayload, sender });
    if (isGroup) {
      groupParticipants.forEach(p => io.to(`user:${p.userId}`).emit("notification:new", {
        type: "NEW_MESSAGE",
        title: notificationTitle,
        message: notificationMsg,
        conversationId: convId,
      }));
    } else if (recipientId) {
      io.to(`user:${recipientId}`).emit("notification:new", {
        type: "NEW_MESSAGE",
        title: req.user!.firstName,
        message: notifText,
        conversationId: convId,
      });
    }
  }

  res.status(201).json({ success: true, data: { message: messagePayload } });
});

// Toggle / change / remove my custom reaction on a message. One reaction
// per user per message: same key again removes it, a different key swaps
// it, null clears it. Participants of an accepted chat only (same gate as
// replying); the fresh summary is broadcast to the conversation room.
router.post("/messages/conversations/:conversationId/messages/:messageId/reaction", authenticate, async (req, res): Promise<void> => {
  const convId = String(req.params.conversationId);
  const messageId = String(req.params.messageId);
  const parsed = parseReaction((req.body ?? {}).reaction);
  if (!parsed.ok) { res.status(400).json({ success: false, message: "Unknown reaction", code: "REACTION_INVALID" }); return; }
  if (!UUID_RE.test(convId) || !UUID_RE.test(messageId)) {
    res.status(404).json({ success: false, message: "Message not found" }); return;
  }
  const [conv] = await db.select().from(conversationsTable).where(eq(conversationsTable.id, convId)).limit(1);
  if (!conv) { res.status(404).json({ success: false, message: "Conversation not found" }); return; }
  if (conv.isGroup) {
    const [part] = await db.select({ id: conversationParticipantsTable.id }).from(conversationParticipantsTable)
      .where(and(eq(conversationParticipantsTable.conversationId, convId), eq(conversationParticipantsTable.userId, req.user!.id)))
      .limit(1);
    if (!part) { res.status(403).json({ success: false, message: "Forbidden" }); return; }
  } else if (conv.user1Id !== req.user!.id && conv.user2Id !== req.user!.id) {
    res.status(403).json({ success: false, message: "Forbidden" }); return;
  }
  if (!conv.isGroup && conv.requestStatus && conv.requestStatus !== "accepted") {
    res.status(403).json({ success: false, message: "Accept the message request before reacting", code: "MESSAGE_REQUEST_PENDING" });
    return;
  }
  const [message] = await db.select({ id: messagesTable.id, conversationId: messagesTable.conversationId })
    .from(messagesTable).where(eq(messagesTable.id, messageId)).limit(1);
  if (!message || message.conversationId !== convId) {
    res.status(404).json({ success: false, message: "Message not found" }); return;
  }

  const [existing] = await db.select().from(messageReactionsTable)
    .where(and(eq(messageReactionsTable.messageId, messageId), eq(messageReactionsTable.userId, req.user!.id)))
    .limit(1);
  const action = reactionAction(existing?.reaction, parsed.value);
  if (action === "add") {
    await db.insert(messageReactionsTable)
      .values({ messageId, userId: req.user!.id, reaction: parsed.value! })
      .onConflictDoUpdate({
        target: [messageReactionsTable.messageId, messageReactionsTable.userId],
        set: { reaction: parsed.value!, updatedAt: new Date() },
      });
  } else if (action === "change") {
    await db.update(messageReactionsTable)
      .set({ reaction: parsed.value!, updatedAt: new Date() })
      .where(eq(messageReactionsTable.id, existing!.id));
  } else if (action === "remove") {
    await db.delete(messageReactionsTable).where(eq(messageReactionsTable.id, existing!.id));
  }

  const summaries = await reactionsFor([messageId], req.user!.id);
  const reactions = summaries.get(messageId) ?? EMPTY_REACTIONS;
  const io = req.app.get("io");
  if (io) {
    io.to(`conv:${convId}`).emit("message:reaction", {
      conversationId: convId,
      messageId,
      actorId: req.user!.id,
      // Entries carry names/photos; `mine` is viewer-specific, so clients
      // recompute it from entries for themselves.
      reactions: { ...reactions, mine: null },
    });
  }
  res.json({ success: true, data: { messageId, reactions } });
});

router.put("/messages/conversations/:conversationId/read", authenticate, async (req, res): Promise<void> => {
  const convId = String(req.params.conversationId);
  const [conv] = UUID_RE.test(convId)
    ? await db.select().from(conversationsTable).where(eq(conversationsTable.id, convId)).limit(1)
    : [];
  if (!conv) { res.status(404).json({ success: false, message: "Conversation not found" }); return; }
  if (conv.isGroup) {
    const [part] = await db.select({ id: conversationParticipantsTable.id }).from(conversationParticipantsTable)
      .where(and(eq(conversationParticipantsTable.conversationId, convId), eq(conversationParticipantsTable.userId, req.user!.id)))
      .limit(1);
    if (!part) { res.status(403).json({ success: false, message: "Forbidden" }); return; }
  } else if (conv.user1Id !== req.user!.id && conv.user2Id !== req.user!.id) {
    res.status(403).json({ success: false, message: "Forbidden" }); return;
  }
  const readAt = new Date();
  await db.update(messagesTable)
    .set({ readAt })
    .where(and(eq(messagesTable.conversationId, convId), ne(messagesTable.senderId, req.user!.id), sql`${messagesTable.readAt} IS NULL`));
  const io = req.app.get("io");
  if (io) io.to(`conv:${convId}`).emit("message:read", { conversationId: convId, readerId: req.user!.id, readAt: readAt.toISOString() });
  res.json({ success: true, message: "Messages marked as read" });
});

// People the caller may add to a group: everyone who follows them OR whom
// they follow (union, self excluded), for the group member picker.
router.get("/messages/follow-connections", authenticate, async (req, res): Promise<void> => {
  const me = req.user!.id;
  const q = String(req.query.q || "").trim().toLowerCase();
  const rawLimit = parseInt(String(req.query.limit || "100"), 10);
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 200) : 100;

  const rows = await db
    .select({ followerId: communityFollowsTable.followerId, followingId: communityFollowsTable.followingId })
    .from(communityFollowsTable)
    .where(or(eq(communityFollowsTable.followerId, me), eq(communityFollowsTable.followingId, me)));

  const relationById = new Map<string, { followsMe: boolean; iFollow: boolean }>();
  for (const r of rows) {
    if (r.followerId === me && r.followingId !== me) {
      const cur = relationById.get(r.followingId) ?? { followsMe: false, iFollow: false };
      cur.iFollow = true;
      relationById.set(r.followingId, cur);
    } else if (r.followingId === me && r.followerId !== me) {
      const cur = relationById.get(r.followerId) ?? { followsMe: false, iFollow: false };
      cur.followsMe = true;
      relationById.set(r.followerId, cur);
    }
  }

  const ids = [...relationById.keys()];
  const people = ids.length
    ? await db
        .select({
          id: usersTable.id,
          firstName: usersTable.firstName,
          lastName: usersTable.lastName,
          profilePhoto: usersTable.profilePhoto,
          tagline: usersTable.tagline,
          city: usersTable.city,
          kycVerified: usersTable.kycVerified,
        })
        .from(usersTable)
        .where(inArray(usersTable.id, ids))
    : [];

  await attachPlanBadges(people);
  const relationRank = { Mutual: 0, Follower: 1, Following: 2 } as const;
  const connections = people
    .map((p) => {
      const rel = relationById.get(p.id)!;
      const relation = rel.followsMe && rel.iFollow ? "Mutual" : rel.followsMe ? "Follower" : "Following";
      return { ...p, relation } as typeof p & { relation: keyof typeof relationRank };
    })
    .filter((p) => !q || fullName(p).toLowerCase().includes(q))
    .sort((a, b) => relationRank[a.relation] - relationRank[b.relation] || fullName(a).localeCompare(fullName(b)))
    .slice(0, limit);

  res.json({ success: true, data: { connections, users: connections } });
});

// ── Community group chat ──

// People the creator can pick at group creation: search covers ALL users;
// each row is annotated Add (follower/following of creator = direct add, no
// request) or Invite (not follow-connected = pending invite, joins only
// after accepting). No search term: follow connections first.
router.get("/messages/group-create-candidates", authenticate, async (req, res): Promise<void> => {
  const me = req.user!.id;
  const q = String(req.query.q || "").trim().slice(0, 80);
  const personFields = {
    id: usersTable.id,
    firstName: usersTable.firstName,
    lastName: usersTable.lastName,
    profilePhoto: usersTable.profilePhoto,
    tagline: usersTable.tagline,
    city: usersTable.city,
    kycVerified: usersTable.kycVerified,
  };
  let people: Array<{ id: string; firstName: string; lastName: string | null; profilePhoto: string | null; tagline: string | null; city: string | null; kycVerified: boolean }>;
  if (q) {
    const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
    people = await db.select(personFields).from(usersTable)
      .where(and(
        eq(usersTable.isActive, true),
        ne(usersTable.id, me),
        or(
          ilike(usersTable.firstName, like),
          ilike(usersTable.lastName, like),
          ilike(sql<string>`(${usersTable.firstName} || ' ' || ${usersTable.lastName})`, like),
          ilike(usersTable.tagline, like),
        ),
      ))
      .limit(30);
  } else {
    const connectedIds = await followConnectedIds(me);
    const ids = [...connectedIds].filter((id) => id !== me);
    people = ids.length
      ? await db.select(personFields).from(usersTable)
          .where(and(eq(usersTable.isActive, true), inArray(usersTable.id, ids)))
      : [];
  }
  await attachPlanBadges(people);
  const ids = people.map((person) => person.id);
  const followRows = ids.length
    ? await db.select({ followerId: communityFollowsTable.followerId, followingId: communityFollowsTable.followingId })
        .from(communityFollowsTable)
        .where(or(
          and(eq(communityFollowsTable.followerId, me), inArray(communityFollowsTable.followingId, ids)),
          and(eq(communityFollowsTable.followingId, me), inArray(communityFollowsTable.followerId, ids)),
        ))
    : [];
  const relById = new Map<string, { followsMe: boolean; iFollow: boolean }>();
  for (const r of followRows) {
    const other = r.followerId === me ? r.followingId : r.followerId;
    const cur = relById.get(other) ?? { followsMe: false, iFollow: false };
    if (r.followerId === me) cur.iFollow = true; else cur.followsMe = true;
    relById.set(other, cur);
  }
  const candidates = people
    .map((person) => {
      const rel = relById.get(person.id);
      const relation = rel?.followsMe && rel?.iFollow ? "Mutual" : rel?.followsMe ? "Follower" : rel?.iFollow ? "Following" : "";
      const connected = !!(rel?.followsMe || rel?.iFollow);
      return { ...person, relation, connected, state: connected ? "add" : "invite" } as typeof person & { relation: string; connected: boolean; state: "add" | "invite" };
    })
    .sort((a, b) => Number(b.connected) - Number(a.connected) || fullName(a).localeCompare(fullName(b)));
  res.json({ success: true, data: { candidates, users: candidates } });
});

router.post("/messages/groups", authenticate, async (req, res): Promise<void> => {
  const name = String(req.body?.name || "").trim().slice(0, 60);
  if (!name) {
    res.status(400).json({ success: false, message: "Give your group a name" });
    return;
  }
  const description = String(req.body?.description || "").trim().slice(0, 200) || null;
  const me = req.user!.id;
  // Optional founding members, amu's rule: the creator is the admin.
  // Followers/following of the admin are direct-added with no request;
  // anyone else gets a pending invite and joins only after accepting.
  // Validated before anything is created so a rejected request leaves no
  // orphan group behind.
  let addedIds: string[] = [];
  let invitedIds: string[] = [];
  if (req.body?.memberIds !== undefined) {
    if (!Array.isArray(req.body.memberIds)) {
      res.status(400).json({ success: false, message: "memberIds must be an array of user ids" });
      return;
    }
    const requested: string[] = req.body.memberIds.map((id: unknown) => String(id ?? "").trim()).filter(Boolean);
    const memberIds = [...new Set(requested)].filter((id) => id !== me);
    if (memberIds.length > 100) {
      res.status(400).json({ success: false, message: "You can add at most 100 members at a time" });
      return;
    }
    if (memberIds.length) {
      if (memberIds.some((id) => !UUID_RE.test(id))) {
        res.status(400).json({ success: false, message: "One of the selected people could not be found" });
        return;
      }
      const existing = await db
        .select({ id: usersTable.id })
        .from(usersTable)
        .where(and(eq(usersTable.isActive, true), inArray(usersTable.id, memberIds)));
      if (existing.length !== memberIds.length) {
        res.status(400).json({ success: false, message: "One of the selected people could not be found" });
        return;
      }
      const connected = await followConnectedIds(me, memberIds);
      addedIds = memberIds.filter((id) => connected.has(id));
      invitedIds = memberIds.filter((id) => !connected.has(id));
    }
  }
  try {
    const [conv] = await db
      .insert(conversationsTable)
      .values({ user1Id: me, user2Id: me, isGroup: true, groupName: name, lastMessageAt: new Date() })
      .returning();
    await db.insert(conversationParticipantsTable).values(
      [me, ...addedIds].map((userId) => ({ conversationId: conv.id, userId })),
    );
    const [group] = await db
      .insert(communityGroupsTable)
      .values({ name, description, ownerId: me, conversationId: conv.id })
      .returning();
    if (addedIds.length) {
      await db.insert(notificationsTable).values(addedIds.map((userId) => ({
        userId,
        type: "NEW_MESSAGE",
        title: "You were added to a group",
        message: `${req.user!.firstName} added you to ${name}`,
        linkUrl: "/messages",
      })));
    }
    if (invitedIds.length) {
      const invites = await db.insert(groupInvitesTable).values(invitedIds.map((inviteeId) => ({
        conversationId: conv.id,
        groupName: name,
        inviterId: me,
        inviteeId,
        status: "PENDING",
      }))).returning();
      await db.insert(notificationsTable).values(invites.map((invite) => ({
        userId: invite.inviteeId,
        type: "GROUP_INVITE",
        title: `Group invite: ${name}`,
        message: `${req.user!.firstName} invited you to join ${name}. Accept to join the group.`,
        linkUrl: `/notifications.html?groupInvite=${invite.id}`,
      })));
    }
    res.status(201).json({
      success: true,
      data: {
        group: { ...group, photoUrl: group.photoUrl ?? null },
        conversationId: conv.id,
        memberIds: addedIds,
        addedIds,
        invitedIds,
        addedCount: addedIds.length,
        invitedCount: invitedIds.length,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: "Failed to create group" });
  }
});

router.get("/messages/groups", authenticate, async (req, res): Promise<void> => {
  const myConvIds = (
    await db
      .select({ conversationId: conversationParticipantsTable.conversationId })
      .from(conversationParticipantsTable)
      .where(eq(conversationParticipantsTable.userId, req.user!.id))
  ).map((r) => r.conversationId);
  const groups = await db.select().from(communityGroupsTable).orderBy(desc(communityGroupsTable.createdAt));
  const convIdSet = [...new Set(groups.map((g) => g.conversationId))];
  const memberCounts = new Map<string, number>();
  const myGroups = new Set<string>();
  if (convIdSet.length) {
    const rows = await db
      .select({ conversationId: conversationParticipantsTable.conversationId })
      .from(conversationParticipantsTable)
      .where(inArray(conversationParticipantsTable.conversationId, convIdSet));
    for (const r of rows) {
      memberCounts.set(r.conversationId, (memberCounts.get(r.conversationId) ?? 0) + 1);
      if (r.conversationId && myConvIds.includes(r.conversationId)) myGroups.add(r.conversationId);
    }
  }
  // Invite-only: never list groups the user is not a member of, so groups
  // are not open/discoverable. Joining happens only via the group admin's
  // invite (see /invite below).
  res.json({
    success: true,
    data: {
      groups: groups
        .filter((g) => myGroups.has(g.conversationId))
        .map((g) => ({
          ...g,
          photoUrl: g.photoUrl ?? null,
          bannerUrl: g.bannerUrl ?? null,
          memberCount: memberCounts.get(g.conversationId) ?? 0,
          joined: true,
        })),
    },
  });
});


// Resolve any id the client may hand us for a group chat: community group id,
// conversation id, or the linked squad / squad-order / project-bid id (squad
// chats expose groupId = squad id in the conversations list, and the header
// used to pass that straight through — the old lookup only knew group and
// conversation ids, so squad groups like "Pixel Forge" 404'd). Returns a
// community-group-shaped row; squad/project chats get one built from the
// conversation. Never throws on a non-UUID id (Postgres would 500 on the
// uuid comparison).
type ResolvedGroup = {
  id: string; name: string; description: string | null; photoUrl: string | null; bannerUrl: string | null;
  ownerId: string; conversationId: string; createdAt: Date;
  conv: typeof conversationsTable.$inferSelect | null;
  isCommunityGroup: boolean;
};
async function resolveGroup(gid: string, meId: string): Promise<ResolvedGroup | null> {
  if (!UUID_RE.test(gid)) return null;
  const [group] = await db
    .select()
    .from(communityGroupsTable)
    .where(or(eq(communityGroupsTable.id, gid), eq(communityGroupsTable.conversationId, gid)))
    .limit(1);
  if (group) {
    const [conv] = await db.select().from(conversationsTable)
      .where(eq(conversationsTable.id, group.conversationId)).limit(1);
    return { ...group, photoUrl: group.photoUrl ?? conv?.groupPhotoUrl ?? null, bannerUrl: group.bannerUrl ?? conv?.groupBannerUrl ?? null, conv: conv ?? null, isCommunityGroup: true };
  }
  const convs = await db.select().from(conversationsTable).where(and(
    eq(conversationsTable.isGroup, true),
    or(
      eq(conversationsTable.id, gid),
      eq(conversationsTable.groupId, gid),
      eq(conversationsTable.squadOrderId, gid),
      eq(conversationsTable.projectBidId, gid),
    ),
  ));
  if (!convs.length) return null;
  // Prefer the exact conversation, then one the caller belongs to, then the
  // plain squad chat over a project-team chat sharing the same squad id.
  const mine = new Set(
    (await db.select({ conversationId: conversationParticipantsTable.conversationId })
      .from(conversationParticipantsTable)
      .where(and(
        eq(conversationParticipantsTable.userId, meId),
        inArray(conversationParticipantsTable.conversationId, convs.map((c) => c.id)),
      ))).map((r) => r.conversationId),
  );
  const rank = (c: typeof convs[number]) =>
    (c.id === gid ? 0 : 4) + (mine.has(c.id) || c.user1Id === meId || c.user2Id === meId ? 0 : 2) + (c.projectBidId ? 1 : 0);
  const conv = [...convs].sort((a, b) => rank(a) - rank(b))[0];
  let ownerId = conv.user1Id;
  let description: string | null = null;
  if (conv.groupId) {
    const [squad] = await db.select().from(squadsTable).where(eq(squadsTable.id, conv.groupId)).limit(1);
    if (squad) { ownerId = squad.leaderId ?? ownerId; description = squad.description ?? null; }
  }
  return {
    id: conv.id, name: conv.groupName ?? "Group", description, photoUrl: conv.groupPhotoUrl ?? null, bannerUrl: conv.groupBannerUrl ?? null,
    ownerId, conversationId: conv.id, createdAt: conv.createdAt, conv, isCommunityGroup: false,
  };
}
async function groupMemberIds(group: ResolvedGroup): Promise<string[]> {
  const rows = await db
    .select({ userId: conversationParticipantsTable.userId })
    .from(conversationParticipantsTable)
    .where(eq(conversationParticipantsTable.conversationId, group.conversationId));
  const ids = new Set(rows.map((r) => r.userId));
  // Old squad chats can predate participant rows for some members; union in
  // the conversation pair and the squad roster so members never vanish.
  if (group.conv) { ids.add(group.conv.user1Id); ids.add(group.conv.user2Id); }
  if (group.conv?.groupId) {
    const roster = await db.select({ userId: squadMembersTable.userId })
      .from(squadMembersTable).where(eq(squadMembersTable.squadId, group.conv.groupId));
    for (const r of roster) ids.add(r.userId);
  }
  return [...ids];
}

router.get("/messages/groups/:groupId", authenticate, async (req, res): Promise<void> => {
  try {
    const group = await resolveGroup(String(req.params.groupId), req.user!.id);
    if (!group) {
      res.status(404).json({ success: false, message: "Group not found" });
      return;
    }
    const memberIds = await groupMemberIds(group);
    const members = memberIds.length
      ? await db
          .select({
            id: usersTable.id,
            firstName: usersTable.firstName,
            lastName: usersTable.lastName,
            profilePhoto: usersTable.profilePhoto,
            tagline: usersTable.tagline,
            city: usersTable.city,
            kycVerified: usersTable.kycVerified,
          })
          .from(usersTable)
          .where(inArray(usersTable.id, memberIds))
      : [];
    await attachPlanBadges(members);
    const { conv: _conv, ...groupOut } = group;
    res.json({ success: true, data: { group: { ...groupOut, photoUrl: group.photoUrl ?? null, bannerUrl: group.bannerUrl ?? null }, members } });
  } catch (err) {
    console.error("[messages] group details failed", err);
    res.status(500).json({ success: false, message: "Could not load group details" });
  }
});

// Group photo + banner: owner-only, works for community, squad and project
// group chats. Community groups store on community_groups; other group chats
// store on the conversation row.
async function setGroupImage(group: ResolvedGroup, kind: "photo" | "banner", url: string | null): Promise<void> {
  if (group.isCommunityGroup) {
    await db.update(communityGroupsTable)
      .set(kind === "photo" ? { photoUrl: url } : { bannerUrl: url })
      .where(eq(communityGroupsTable.id, group.id));
  } else {
    await db.update(conversationsTable)
      .set(kind === "photo" ? { groupPhotoUrl: url } : { groupBannerUrl: url })
      .where(eq(conversationsTable.id, group.conversationId));
  }
}
function groupImageRoutes(kind: "photo" | "banner"): void {
  router.post(
    `/messages/groups/:groupId/${kind}`,
    authenticate,
    requireGroupOwner,
    runGroupPhotoUpload,
    async (req, res): Promise<void> => {
      const group = (req as Request & { resolvedGroup?: ResolvedGroup }).resolvedGroup!;
      if (!req.file) {
        res.status(400).json({ success: false, message: `No group ${kind} uploaded` });
        return;
      }
      try {
        const supabaseUrl = await uploadToSupabase(
          fs.readFileSync(req.file.path), req.file.originalname, "groups", false, req.file.mimetype,
        );
        const url = supabaseUrl || `/uploads/messages/${req.file.filename}`;
        await setGroupImage(group, kind, url);
        if (supabaseUrl) fs.promises.unlink(req.file.path).catch(() => {});
        const old = kind === "photo" ? group.photoUrl : group.bannerUrl;
        if (old && old !== url) void removeStoredGroupPhoto(old);
        const key = kind === "photo" ? "photoUrl" : "bannerUrl";
        res.json({ success: true, data: { [key]: url }, [key]: url });
      } catch (err: unknown) {
        fs.promises.unlink(req.file.path).catch(() => {});
        console.error("group image upload failed", err);
        res.status(500).json({ success: false, message: "Upload failed. Please try again." });
      }
    },
  );
  router.delete(`/messages/groups/:groupId/${kind}`, authenticate, requireGroupOwner, async (req, res): Promise<void> => {
    const group = (req as Request & { resolvedGroup?: ResolvedGroup }).resolvedGroup!;
    await setGroupImage(group, kind, null);
    void removeStoredGroupPhoto(kind === "photo" ? group.photoUrl : group.bannerUrl);
    const key = kind === "photo" ? "photoUrl" : "bannerUrl";
    res.json({ success: true, data: { [key]: null }, [key]: null });
  });
}
groupImageRoutes("photo");
groupImageRoutes("banner");

router.post("/messages/groups/:groupId/join", authenticate, async (_req, res): Promise<void> => {
  // Invite-only groups: nobody can self-join any group (community, squad or
  // project). The group admin (owner) must invite them via /invite.
  res.status(403).json({ success: false, message: "Groups are invite-only. The group admin must invite you." });
});

router.post("/messages/groups/:groupId/invite", authenticate, async (req, res): Promise<void> => {
  const inviteeId = String(req.body?.userId || "").trim();
  if (!inviteeId) {
    res.status(400).json({ success: false, message: "Choose a person to invite" });
    return;
  }
  if (inviteeId === req.user!.id) {
    res.status(400).json({ success: false, message: "You are already in this group" });
    return;
  }
  const group = await resolveGroup(String(req.params.groupId), req.user!.id);
  if (!group) {
    res.status(404).json({ success: false, message: "Group not found" });
    return;
  }
  // Only the group admin (owner) can direct-add or invite.
  if (group.ownerId !== req.user!.id) {
    res.status(403).json({ success: false, message: "Only the group owner can send invites" });
    return;
  }
  const [u] = UUID_RE.test(inviteeId)
    ? await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.id, inviteeId)).limit(1)
    : [];
  if (!u) {
    res.status(404).json({ success: false, message: "User not found" });
    return;
  }
  const [existing] = await db
    .select({ id: conversationParticipantsTable.id })
    .from(conversationParticipantsTable)
    .where(and(eq(conversationParticipantsTable.conversationId, group.conversationId), eq(conversationParticipantsTable.userId, inviteeId)))
    .limit(1);
  if (existing) {
    res.json({ success: true, message: "Already a member", data: { conversationId: group.conversationId, status: "member" } });
    return;
  }
  const connected = await followConnectedIds(req.user!.id, [inviteeId]);
  if (connected.has(inviteeId)) {
    // Follower/following of the admin: direct add, no acceptance needed.
    await db.insert(conversationParticipantsTable).values({ conversationId: group.conversationId, userId: inviteeId });
    if (group.conv?.groupId) {
      await db.insert(squadMembersTable)
        .values({ squadId: group.conv.groupId, userId: inviteeId })
        .onConflictDoNothing();
    }
    await db.insert(notificationsTable).values({
      userId: inviteeId,
      type: "NEW_MESSAGE",
      title: "You were added to a group",
      message: `${req.user!.firstName} added you to ${group.name}`,
      linkUrl: "/messages",
    });
    res.json({ success: true, message: "Added to the group", data: { conversationId: group.conversationId, status: "added" } });
    return;
  }
  // Not follow-connected: pending invite — they join only after accepting.
  const [pending] = await db
    .select()
    .from(groupInvitesTable)
    .where(and(
      eq(groupInvitesTable.conversationId, group.conversationId),
      eq(groupInvitesTable.inviteeId, inviteeId),
      eq(groupInvitesTable.status, "PENDING"),
    ))
    .limit(1);
  if (pending) {
    res.json({ success: true, message: "Invite already sent", data: { conversationId: group.conversationId, status: "pending", inviteId: pending.id } });
    return;
  }
  const [invite] = await db.insert(groupInvitesTable).values({
    conversationId: group.conversationId,
    groupName: group.name,
    inviterId: req.user!.id,
    inviteeId,
    status: "PENDING",
  }).returning();
  await db.insert(notificationsTable).values({
    userId: inviteeId,
    type: "GROUP_INVITE",
    title: `Group invite: ${group.name}`,
    message: `${req.user!.firstName} invited you to join ${group.name}. Accept to join the group.`,
    linkUrl: `/notifications.html?groupInvite=${invite.id}`,
  });
  res.status(201).json({ success: true, message: "Invite sent", data: { conversationId: group.conversationId, status: "pending", inviteId: invite.id } });
});

// People the group admin can add/invite: search covers ALL users; each row
// is annotated Member / Invited (pending) / Add (follow-connected, direct)
// / Invite (not connected, needs acceptance). No search term: follow
// connections plus anyone with a pending invite.
router.get("/messages/groups/:groupId/invite-candidates", authenticate, async (req, res): Promise<void> => {
  const group = await resolveGroup(String(req.params.groupId), req.user!.id);
  if (!group) {
    res.status(404).json({ success: false, message: "Group not found" });
    return;
  }
  if (group.ownerId !== req.user!.id) {
    res.status(403).json({ success: false, message: "Only the group owner can send invites" });
    return;
  }
  const me = req.user!.id;
  const q = String(req.query.q || "").trim().slice(0, 80);
  const [participantRows, pendingRows] = await Promise.all([
    db.select({ userId: conversationParticipantsTable.userId })
      .from(conversationParticipantsTable)
      .where(eq(conversationParticipantsTable.conversationId, group.conversationId)),
    db.select({ inviteeId: groupInvitesTable.inviteeId })
      .from(groupInvitesTable)
      .where(and(eq(groupInvitesTable.conversationId, group.conversationId), eq(groupInvitesTable.status, "PENDING"))),
  ]);
  const memberIds = new Set(participantRows.map((r) => r.userId));
  const pendingIds = new Set(pendingRows.map((r) => r.inviteeId));

  const personFields = {
    id: usersTable.id,
    firstName: usersTable.firstName,
    lastName: usersTable.lastName,
    profilePhoto: usersTable.profilePhoto,
    tagline: usersTable.tagline,
    city: usersTable.city,
    kycVerified: usersTable.kycVerified,
  };
  let people: Array<{ id: string; firstName: string; lastName: string | null; profilePhoto: string | null; tagline: string | null; city: string | null; kycVerified: boolean }>;
  if (q) {
    const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
    people = await db.select(personFields).from(usersTable)
      .where(and(
        eq(usersTable.isActive, true),
        ne(usersTable.id, me),
        or(
          ilike(usersTable.firstName, like),
          ilike(usersTable.lastName, like),
          ilike(sql<string>`(${usersTable.firstName} || ' ' || ${usersTable.lastName})`, like),
          ilike(usersTable.tagline, like),
        ),
      ))
      .limit(30);
  } else {
    const connectedIds = await followConnectedIds(me);
    const ids = [...new Set([...connectedIds, ...pendingIds])].filter((id) => id !== me);
    people = ids.length
      ? await db.select(personFields).from(usersTable).where(inArray(usersTable.id, ids))
      : [];
  }
  await attachPlanBadges(people);
  const ids = people.map((p) => p.id);
  const connected = await followConnectedIds(me, ids);
  const followRows = ids.length
    ? await db.select({ followerId: communityFollowsTable.followerId, followingId: communityFollowsTable.followingId })
        .from(communityFollowsTable)
        .where(or(
          and(eq(communityFollowsTable.followerId, me), inArray(communityFollowsTable.followingId, ids)),
          and(eq(communityFollowsTable.followingId, me), inArray(communityFollowsTable.followerId, ids)),
        ))
    : [];
  const relById = new Map<string, { followsMe: boolean; iFollow: boolean }>();
  for (const r of followRows) {
    const other = r.followerId === me ? r.followingId : r.followerId;
    const cur = relById.get(other) ?? { followsMe: false, iFollow: false };
    if (r.followerId === me) cur.iFollow = true; else cur.followsMe = true;
    relById.set(other, cur);
  }
  const stateRank = { member: 3, invited: 2, add: 0, invite: 1 } as const;
  const candidates = people
    .map((p) => {
      const rel = relById.get(p.id);
      const relation = rel?.followsMe && rel?.iFollow ? "Mutual" : rel?.followsMe ? "Follower" : rel?.iFollow ? "Following" : "";
      const state = memberIds.has(p.id) ? "member" : pendingIds.has(p.id) ? "invited" : connected.has(p.id) ? "add" : "invite";
      return { ...p, relation, connected: connected.has(p.id), state } as typeof p & { relation: string; connected: boolean; state: keyof typeof stateRank };
    })
    .sort((a, b) => stateRank[a.state] - stateRank[b.state] || fullName(a).localeCompare(fullName(b)));
  res.json({ success: true, data: { candidates, users: candidates } });
});

// Pending group invites for the caller (invitee side).
router.get("/messages/group-invites", authenticate, async (req, res): Promise<void> => {
  const rows = await db
    .select({ invite: groupInvitesTable, inviter: { id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, profilePhoto: usersTable.profilePhoto } })
    .from(groupInvitesTable)
    .innerJoin(usersTable, eq(groupInvitesTable.inviterId, usersTable.id))
    .where(and(eq(groupInvitesTable.inviteeId, req.user!.id), eq(groupInvitesTable.status, "PENDING")))
    .orderBy(desc(groupInvitesTable.createdAt));
  res.json({
    success: true,
    data: {
      invites: rows.map((r) => ({
        id: r.invite.id,
        conversationId: r.invite.conversationId,
        groupName: r.invite.groupName,
        status: r.invite.status,
        createdAt: r.invite.createdAt,
        inviter: r.inviter,
      })),
    },
  });
});

async function respondToGroupInvite(req: Request, res: Response, accept: boolean): Promise<void> {
  const inviteId = String(req.params.inviteId || "");
  const [invite] = UUID_RE.test(inviteId)
    ? await db.select().from(groupInvitesTable).where(eq(groupInvitesTable.id, inviteId)).limit(1)
    : [];
  if (!invite) {
    res.status(404).json({ success: false, message: "Invite not found" });
    return;
  }
  // Only the invitee can accept or decline their own invite.
  if (invite.inviteeId !== req.user!.id) {
    res.status(403).json({ success: false, message: "Only the invited person can answer this invite" });
    return;
  }
  if (invite.status !== "PENDING") {
    res.status(409).json({ success: false, message: "This invite was already answered" });
    return;
  }
  if (accept) {
    const [existing] = await db
      .select({ id: conversationParticipantsTable.id })
      .from(conversationParticipantsTable)
      .where(and(eq(conversationParticipantsTable.conversationId, invite.conversationId), eq(conversationParticipantsTable.userId, req.user!.id)))
      .limit(1);
    if (!existing) {
      await db.insert(conversationParticipantsTable).values({ conversationId: invite.conversationId, userId: req.user!.id });
      const [conv] = await db.select({ groupId: conversationsTable.groupId })
        .from(conversationsTable).where(eq(conversationsTable.id, invite.conversationId)).limit(1);
      if (conv?.groupId) {
        await db.insert(squadMembersTable)
          .values({ squadId: conv.groupId, userId: req.user!.id })
          .onConflictDoNothing();
      }
    }
  }
  await db.update(groupInvitesTable)
    .set({ status: accept ? "ACCEPTED" : "DECLINED", respondedAt: new Date() })
    .where(eq(groupInvitesTable.id, invite.id));
  await db.insert(notificationsTable).values({
    userId: invite.inviterId,
    type: "GROUP_INVITE",
    title: accept ? "Group invite accepted" : "Group invite declined",
    message: accept
      ? `${req.user!.firstName} accepted your invite and joined ${invite.groupName || "the group"}.`
      : `${req.user!.firstName} declined your invite to ${invite.groupName || "the group"}.`,
    linkUrl: "/messages",
  }).catch(() => {});
  res.json({
    success: true,
    message: accept ? "You joined the group" : "Invite declined",
    data: { conversationId: invite.conversationId, status: accept ? "ACCEPTED" : "DECLINED" },
  });
}
router.post("/messages/group-invites/:inviteId/accept", authenticate, async (req, res): Promise<void> => { await respondToGroupInvite(req, res, true); });
router.post("/messages/group-invites/:inviteId/decline", authenticate, async (req, res): Promise<void> => { await respondToGroupInvite(req, res, false); });

export default router;
