import type { Request } from "express";
import { and, eq, gt, or, sql } from "drizzle-orm";
import { db, conversationsTable, messagesTable } from "../db";
import { logger } from "./logger";

export * from "./order-system-text";


// Insert a system message into the buyer↔seller conversation (the plain
// direct chat the accept flow opens). Fire-and-forget: never throws, so a
// chat hiccup can't fail the order transition that already succeeded.
// Duplicates are suppressed when the same sender posted the identical
// system text in the same conversation within the last 2 minutes (retry /
// double-fire guard; the order state transitions are atomic on top).
export async function postOrderSystemMessage(
  req: Request,
  opts: {
    buyerId: string;
    sellerId: string;
    senderId: string;
    text: string;
    // Cancel-before-accept has no chat yet; don't open one just to say so.
    createIfMissing?: boolean;
  },
): Promise<void> {
  try {
    const { buyerId, sellerId, senderId, text } = opts;
    if (!buyerId || !sellerId || buyerId === sellerId) return;
    let [conv] = await db
      .select()
      .from(conversationsTable)
      .where(
        and(
          or(
            and(eq(conversationsTable.user1Id, buyerId), eq(conversationsTable.user2Id, sellerId)),
            and(eq(conversationsTable.user1Id, sellerId), eq(conversationsTable.user2Id, buyerId)),
          ),
          sql`${conversationsTable.orderId} IS NULL AND ${conversationsTable.matchId} IS NULL AND ${conversationsTable.projectBidId} IS NULL AND ${conversationsTable.isGroup} = FALSE`,
        ),
      )
      .limit(1);
    if (!conv) {
      if (opts.createIfMissing === false) return;
      [conv] = await db
        .insert(conversationsTable)
        .values({ user1Id: buyerId, user2Id: sellerId, lastMessageAt: new Date() })
        .returning();
    }
    const [dupe] = await db
      .select({ id: messagesTable.id })
      .from(messagesTable)
      .where(and(
        eq(messagesTable.conversationId, conv.id),
        eq(messagesTable.senderId, senderId),
        eq(messagesTable.messageText, text),
        gt(messagesTable.createdAt, new Date(Date.now() - 2 * 60 * 1000)),
      ))
      .limit(1);
    if (dupe) return;
    const [message] = await db
      .insert(messagesTable)
      .values({ conversationId: conv.id, senderId, messageText: text, attachments: [] })
      .returning();
    await db.update(conversationsTable).set({ lastMessageAt: new Date() }).where(eq(conversationsTable.id, conv.id));
    try {
      const io = (req.app as any)?.get?.("io");
      if (io && message) {
        io.to(`conv:${conv.id}`).emit("message:new", message);
        io.to(`user:${buyerId}`).emit("message:new", message);
        io.to(`user:${sellerId}`).emit("message:new", message);
      }
    } catch { /* realtime is best-effort; message is persisted */ }
  } catch (err) {
    logger.error({ err }, "Failed to post order system message to chat");
  }
}
