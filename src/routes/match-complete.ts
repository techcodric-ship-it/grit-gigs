import { Router, Request, Response } from "express";
import { db } from "../db";
import {
  barterMatchesTable,
  barterDeliveriesTable,
  barterRequestsTable,
} from "../db/schema/barter";
import { conversationsTable, messagesTable } from "../db/schema/messages";
import { notificationsTable, usersTable } from "../db/schema/users";
import { authenticate } from "../middlewares/authenticate";
import { applyBarterCompletionToGritScore } from "../gritscore/router";
import { sendNotificationEmail } from "../lib/email";
import { eq, desc, and, sql, inArray } from "drizzle-orm";

const router = Router();

// Fire-and-forget email; never breaks the flow.
function emailUser(userId: string, title: string, message: string): void {
  db.select({ email: usersTable.email }).from(usersTable).where(eq(usersTable.id, userId)).limit(1)
    .then(([u]) => { if (u?.email) return sendNotificationEmail(u.email, title, message, "/dashboard#my-exchanges"); })
    .catch(() => {});
}
async function setRequestStatuses(match: { request1Id: string; request2Id: string }, status: "ACTIVE" | "MATCHED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED"): Promise<void> {
  await db.update(barterRequestsTable).set({ status, updatedAt: new Date() })
    .where(inArray(barterRequestsTable.id, [match.request1Id, match.request2Id])).catch(() => {});
}

// PUT /barter/matches/:id/complete
// Either party marks their side done.
router.put("/barter/matches/:id/complete", authenticate, async (req: Request, res: Response): Promise<void> => {
  const userId = req.user!.id;
  const matchId = String(req.params.id);

  const [match] = await db
    .select()
    .from(barterMatchesTable)
    .where(eq(barterMatchesTable.id, matchId))
    .limit(1);

  if (!match) {
    res.status(404).json({ success: false, message: "Match not found" });
    return;
  }

  const isUser1 = match.user1Id === userId;
  if (!isUser1 && match.user2Id !== userId) {
    res.status(403).json({ success: false, message: "Forbidden" });
    return;
  }

  if (!["ACCEPTED", "IN_PROGRESS"].includes(match.status)) {
    res.status(400).json({ success: false, message: "Match cannot be completed in current state" });
    return;
  }

  // Atomically claim this user's confirmation — only succeeds if not already confirmed
  const colName = isUser1 ? 'confirmed_by_user1' : 'confirmed_by_user2';
  const claimResult = await db.execute(
    sql`UPDATE ${sql.identifier("barter_matches")} SET ${sql.identifier(colName)} = TRUE, updated_at = NOW() WHERE id = ${matchId} AND ${sql.identifier(colName)} = FALSE AND status IN ('ACCEPTED', 'IN_PROGRESS')`
  );
  if (claimResult.rowCount === 0) {
    res.status(409).json({ success: false, message: "Already confirmed completion" });
    return;
  }

  // Check if both parties have now confirmed → promote to IN_PROGRESS
  const [updatedMatch] = await db
    .select()
    .from(barterMatchesTable)
    .where(eq(barterMatchesTable.id, matchId))
    .limit(1);

  const bothConfirmed = updatedMatch.confirmedByUser1 && updatedMatch.confirmedByUser2;
  if (bothConfirmed && updatedMatch.status !== "IN_PROGRESS") {
    await db.execute(
      sql`UPDATE ${sql.identifier("barter_matches")} SET status = 'IN_PROGRESS', updated_at = NOW() WHERE id = ${matchId} AND status = 'ACCEPTED'`
    );
    await setRequestStatuses(match, "IN_PROGRESS");
  }

  const waiting = !updatedMatch.confirmedByUser1 || !updatedMatch.confirmedByUser2;
  if (waiting) emailUser(isUser1 ? match.user2Id : match.user1Id, "Partner completed their part!", `${req.user!.firstName} has completed their part of the exchange. Please confirm from your side.`);
  else { emailUser(match.user1Id, "Both sides ready!", "Both parties have completed their exchange. Please deliver the project now."); emailUser(match.user2Id, "Both sides ready!", "Both parties have completed their exchange. Please deliver the project now."); }

  // Send a message to the conversation
  const [conv] = await db
    .select()
    .from(conversationsTable)
    .where(eq(conversationsTable.matchId, matchId))
    .limit(1);

  const partnerId = isUser1 ? match.user2Id : match.user1Id;

  const app = req.app;
  const io = app.get("io");

  if (conv) {
    if (waiting) {
      await db.insert(messagesTable).values({
        conversationId: conv.id,
        senderId: userId,
        messageText: "I've completed my part of the exchange!",
      });
      await db.insert(notificationsTable).values({
        userId: partnerId,
        type: "EXCHANGE_DELIVERABLE",
        title: "Partner completed their part!",
        message: `${req.user!.firstName} has completed their part of the exchange. Please confirm from your side.`,
        linkUrl: "/dashboard#my-exchanges",
      });
      if (io) {
        io.to(`user:${partnerId}`).emit("exchange:updated", { matchId, status: "IN_PROGRESS" });
        io.to(`user:${partnerId}`).emit("notification:new", {
          type: "EXCHANGE_DELIVERABLE",
          title: "Partner completed their part!",
          message: `${req.user!.firstName} has completed their part. Please confirm.`,
          linkUrl: "/dashboard#my-exchanges",
        });
      }
    } else {
      await db.insert(messagesTable).values([
        {
          conversationId: conv.id,
          senderId: userId,
          messageText: "I've completed my part of the exchange!",
        },
        {
          conversationId: conv.id,
          senderId: userId,
          messageText: "\u2060\u2060\u2060Both sides have completed their part! Please deliver the project.",
        },
      ]);
    }
    await db
      .update(conversationsTable)
      .set({ lastMessageAt: new Date() })
      .where(eq(conversationsTable.id, conv.id));
  }

  if (!waiting) {
    for (const uid of [match.user1Id, match.user2Id]) {
      await db.insert(notificationsTable).values({
        userId: uid,
        type: "EXCHANGE_DELIVERABLE",
        title: "Both sides ready!",
        message: "Both parties have completed their exchange. Please deliver the project now.",
        linkUrl: "/dashboard#my-exchanges",
      });
    }
    if (io) {
      io.to(`user:${match.user1Id}`).emit("exchange:updated", { matchId, status: "IN_PROGRESS" });
      io.to(`user:${match.user2Id}`).emit("exchange:updated", { matchId, status: "IN_PROGRESS" });
    }
  }

  res.json({
    success: true,
    message: waiting
      ? "Marked as done. Waiting for your partner to confirm."
      : "Both sides confirmed! Time to deliver the project.",
    data: { match: updatedMatch, bothDone: !waiting },
  });
});

// POST /barter/matches/:id/deliver
// Submit a deliverable. Tracks per-user. When both have delivered, status becomes DELIVERED.
router.post("/barter/matches/:id/deliver", authenticate, async (req: Request, res: Response): Promise<void> => {
  const userId = req.user!.id;
  const matchId = String(req.params.id);
  const deliveryNote = typeof req.body?.deliveryNote === "string" ? req.body.deliveryNote.trim() : "";
  // No file column on barter_deliveries: a fileUrl is stored as the link.
  const link = (typeof req.body?.link === "string" && req.body.link.trim()) || (typeof req.body?.fileUrl === "string" && req.body.fileUrl.trim()) || (typeof req.body?.file === "string" && req.body.file.trim()) || "";
  if (!deliveryNote && !link) {
    res.status(400).json({ success: false, message: "Add a delivery note or a link/file before delivering" });
    return;
  }

  const [match] = await db
    .select()
    .from(barterMatchesTable)
    .where(eq(barterMatchesTable.id, matchId))
    .limit(1);

  if (!match) {
    res.status(404).json({ success: false, message: "Match not found" });
    return;
  }

  if (match.user1Id !== userId && match.user2Id !== userId) {
    res.status(403).json({ success: false, message: "Forbidden" });
    return;
  }

  if (match.status !== "IN_PROGRESS" && match.status !== "DELIVERED") {
    res.status(400).json({ success: false, message: "Exchange is not ready for delivery" });
    return;
  }

  const isUser1 = match.user1Id === userId;
  const flagColName = isUser1 ? 'delivered_by_user1' : 'delivered_by_user2';

  // Flag claim + delivery insert in ONE transaction: a failed insert rolls
  // the flag back instead of stranding the user as "already delivered".
  let delivery: typeof barterDeliveriesTable.$inferSelect;
  let revisionNumber = 0;
  try {
    delivery = await db.transaction(async (tx) => {
      const claimResult = await tx.execute(
        sql`UPDATE ${sql.identifier("barter_matches")} SET ${sql.identifier(flagColName)} = true, updated_at = NOW() WHERE id = ${matchId} AND ${sql.identifier(flagColName)} = false AND status IN ('IN_PROGRESS', 'DELIVERED')`
      );
      if (claimResult.rowCount === 0) throw new Error("ALREADY_DELIVERED");
      const userDeliveries = await tx
        .select({ id: barterDeliveriesTable.id })
        .from(barterDeliveriesTable)
        .where(and(eq(barterDeliveriesTable.matchId, matchId), eq(barterDeliveriesTable.userId, userId)));
      revisionNumber = userDeliveries.length;
      const [row] = await tx
        .insert(barterDeliveriesTable)
        .values({ matchId, userId, deliveryNote: deliveryNote || null, link: link || null, revisionNumber })
        .returning();
      return row;
    });
  } catch (e) {
    if (e instanceof Error && e.message === "ALREADY_DELIVERED") {
      res.status(400).json({ success: false, message: "You have already submitted your deliverable" });
      return;
    }
    throw e;
  }

  // Re-read match to get updated state after our atomic claim
  const [updatedMatch] = await db
    .select()
    .from(barterMatchesTable)
    .where(eq(barterMatchesTable.id, matchId))
    .limit(1);

  const bothDelivered = updatedMatch.deliveredByUser1 && updatedMatch.deliveredByUser2;

  if (bothDelivered) {
    // Status-guarded: a concurrent cancel must not be resurrected.
    await db.update(barterMatchesTable)
      .set({ status: "DELIVERED", updatedAt: new Date() })
      .where(and(eq(barterMatchesTable.id, matchId), inArray(barterMatchesTable.status, ["IN_PROGRESS", "DELIVERED"])));
  }

  // Clear revision flags against this user if applicable
  if (isUser1) {
    await db.update(barterMatchesTable)
      .set({ revisedByUser2: false, updatedAt: new Date() })
      .where(and(eq(barterMatchesTable.id, matchId), eq(barterMatchesTable.revisedByUser2, true)));
  } else {
    await db.update(barterMatchesTable)
      .set({ revisedByUser1: false, updatedAt: new Date() })
      .where(and(eq(barterMatchesTable.id, matchId), eq(barterMatchesTable.revisedByUser1, true)));
  }

  // Notifications
  const partnerId = isUser1 ? match.user2Id : match.user1Id;
  const newStatus = bothDelivered ? "DELIVERED" : "IN_PROGRESS";

  if (bothDelivered) {
    for (const uid of [match.user1Id, match.user2Id]) {
      await db.insert(notificationsTable).values({
        userId: uid,
        type: "EXCHANGE_DELIVERABLE",
        title: "Both delivered!",
        message: "Both parties have submitted their deliverables. Please review each other's work.",
        linkUrl: "/dashboard#my-exchanges",
      });
    }
  } else {
    await db.insert(notificationsTable).values({
      userId: partnerId,
      type: "EXCHANGE_DELIVERABLE",
      title: "Project delivered!",
      message: "Your exchange partner has submitted their deliverable. Please review and submit yours too.",
      linkUrl: "/dashboard#my-exchanges",
    });
  }

  emailUser(partnerId, bothDelivered ? "Both delivered!" : "Project delivered!",
    bothDelivered ? "Both parties have submitted their deliverables. Please review each other's work." : "Your exchange partner has submitted their deliverable. Please review and submit yours too.");

  // Send delivery details as inbox message
  const [conv] = await db
    .select()
    .from(conversationsTable)
    .where(eq(conversationsTable.matchId, matchId))
    .limit(1);
  if (conv) {
    const msgStart = revisionNumber > 0 ? "🔄 *Project Re-delivered!*" : "📦 *Project Delivered!*";
    const inboxMsg = `${msgStart}\n\n${deliveryNote || "No description provided."}${link ? `\n\n🔗 Deliverable: ${link}` : ""}\n\n_Please review the delivery and respond._`;
    await db.insert(messagesTable).values({
      conversationId: conv.id,
      senderId: userId,
      messageText: inboxMsg,
      attachments: [],
    });
    await db
      .update(conversationsTable)
      .set({ lastMessageAt: new Date() })
      .where(eq(conversationsTable.id, conv.id));
  }

  const app = req.app;
  const io = app.get("io");
  if (io) {
    io.to(`user:${match.user1Id}`).emit("exchange:updated", { matchId, status: newStatus });
    io.to(`user:${match.user2Id}`).emit("exchange:updated", { matchId, status: newStatus });
    if (bothDelivered) {
      io.to(`user:${match.user1Id}`).emit("notification:new", {
        type: "EXCHANGE_DELIVERABLE",
        title: "Both delivered!",
        message: "Both parties have submitted. Review each other's deliverables now.",
        linkUrl: "/dashboard#my-exchanges",
      });
      io.to(`user:${match.user2Id}`).emit("notification:new", {
        type: "EXCHANGE_DELIVERABLE",
        title: "Both delivered!",
        message: "Both parties have submitted. Review each other's deliverables now.",
        linkUrl: "/dashboard#my-exchanges",
      });
    }
  }

  res.json({
    success: true,
    message: bothDelivered
      ? "Both deliverables submitted! Review each other's work."
      : "Deliverable submitted! Waiting for your partner to submit theirs.",
    data: { delivery, bothDelivered },
  });
});

// PUT /barter/matches/:id/accept-delivery
// Accept the OTHER user's delivery. Each user's delivery is tracked independently.
// Only moves to COMPLETED when both have accepted each other's delivery.
router.put("/barter/matches/:id/accept-delivery", authenticate, async (req: Request, res: Response): Promise<void> => {
  const userId = req.user!.id;
  const matchId = String(req.params.id);

  // Party-only: a non-party must never default to user2's acceptance slot.
  const [party] = await db.select({ u1: barterMatchesTable.user1Id, u2: barterMatchesTable.user2Id })
    .from(barterMatchesTable).where(eq(barterMatchesTable.id, matchId)).limit(1);
  if (!party) { res.status(404).json({ success: false, message: "Match not found" }); return; }
  if (party.u1 !== userId && party.u2 !== userId) { res.status(403).json({ success: false, message: "Forbidden" }); return; }
  const isUser1 = party.u1 === userId;

  const acceptColName = isUser1 ? 'accepted_by_user1' : 'accepted_by_user2';
  const deliveredOtherColName = isUser1 ? 'delivered_by_user2' : 'delivered_by_user1';

  const claimResult = await db.execute(
    sql`UPDATE ${sql.identifier("barter_matches")} SET ${sql.identifier(acceptColName)} = true, updated_at = NOW() WHERE id = ${matchId} AND status IN ('IN_PROGRESS', 'DELIVERED') AND ${sql.identifier(deliveredOtherColName)} = true AND ${sql.identifier(acceptColName)} = false`
  );
  if (claimResult.rowCount === 0) {
    res.status(400).json({ success: false, message: "Cannot accept: your partner hasn't delivered yet or you already accepted." });
    return;
  }

  // Re-read match to get updated state after our atomic claim
  const [match] = await db
    .select()
    .from(barterMatchesTable)
    .where(eq(barterMatchesTable.id, matchId))
    .limit(1);

  if (!match) {
    res.status(404).json({ success: false, message: "Match not found" });
    return;
  }

  const bothAccepted = match.acceptedByUser1 && match.acceptedByUser2;
  const partnerId = isUser1 ? match.user2Id : match.user1Id;

  if (bothAccepted) {
    // Claim the completion transition: if a cancel landed first, do not
    // resurrect the match, credit GritScore, or notify as completed.
    const [completed] = await db.update(barterMatchesTable)
      .set({ status: "COMPLETED", completedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(barterMatchesTable.id, matchId), inArray(barterMatchesTable.status, ["IN_PROGRESS", "DELIVERED"])))
      .returning({ id: barterMatchesTable.id });
    if (!completed) {
      res.status(409).json({ success: false, message: "Exchange state changed — it can no longer be completed" });
      return;
    }
    await setRequestStatuses(match, "COMPLETED");
    void applyBarterCompletionToGritScore([match.user1Id, match.user2Id]);
    emailUser(match.user1Id, "Exchange completed!", "Both parties have accepted. Please leave a review for your exchange partner.");
    emailUser(match.user2Id, "Exchange completed!", "Both parties have accepted. Please leave a review for your exchange partner.");
  } else {
    emailUser(partnerId, "Your deliverable was accepted!", `${req.user!.firstName} has accepted your deliverable. Waiting for you to accept theirs.`);
  }

  // Clear revision flag for the deliverer (their delivery is now accepted)
  if (isUser1) {
    await db.update(barterMatchesTable)
      .set({ revisedByUser1: false, updatedAt: new Date() })
      .where(and(eq(barterMatchesTable.id, matchId), eq(barterMatchesTable.revisedByUser1, true)));
  } else {
    await db.update(barterMatchesTable)
      .set({ revisedByUser2: false, updatedAt: new Date() })
      .where(and(eq(barterMatchesTable.id, matchId), eq(barterMatchesTable.revisedByUser2, true)));
  }

  const newStatus = bothAccepted ? "COMPLETED" : match.status;

  if (bothAccepted) {
    // Both accepted — notifications + system message
    for (const uid of [match.user1Id, match.user2Id]) {
      await db.insert(notificationsTable).values({
        userId: uid,
        type: "EXCHANGE_COMPLETED",
        title: "Exchange completed!",
        message: "Both parties have accepted. Please leave a review for your exchange partner.",
        linkUrl: "/dashboard#my-exchanges",
      });
    }

    const [aConv] = await db
      .select()
      .from(conversationsTable)
      .where(eq(conversationsTable.matchId, matchId))
      .limit(1);
    if (aConv) {
      await db.insert(messagesTable).values({
        conversationId: aConv.id,
        senderId: userId,
        messageText: "\u2060\u2060\u2060Exchange completed! Leave a review for your partner.",
      });
      await db
        .update(conversationsTable)
        .set({ lastMessageAt: new Date() })
        .where(eq(conversationsTable.id, aConv.id));
    }
  } else {
    // Only one accepted — notify partner
    await db.insert(notificationsTable).values({
      userId: partnerId,
      type: "EXCHANGE_DELIVERABLE",
      title: "Your deliverable was accepted!",
      message: `${req.user!.firstName} has accepted your deliverable. Waiting for you to accept theirs.`,
      linkUrl: "/dashboard#my-exchanges",
    });

    const [aConv] = await db
      .select()
      .from(conversationsTable)
      .where(eq(conversationsTable.matchId, matchId))
      .limit(1);
    if (aConv) {
      await db.insert(messagesTable).values({
        conversationId: aConv.id,
        senderId: userId,
        messageText: "\u2060\u2060\u2060I've accepted your deliverable! Waiting for you to accept mine.",
      });
      await db
        .update(conversationsTable)
        .set({ lastMessageAt: new Date() })
        .where(eq(conversationsTable.id, aConv.id));
    }
  }

  const app = req.app;
  const io = app.get("io");
  if (io) {
    io.to(`user:${match.user1Id}`).emit("exchange:updated", { matchId, status: newStatus });
    io.to(`user:${match.user2Id}`).emit("exchange:updated", { matchId, status: newStatus });
    if (bothAccepted) {
      io.to(`user:${match.user1Id}`).emit("notification:new", {
        type: "EXCHANGE_COMPLETED",
        title: "Exchange completed!",
        message: "Both parties accepted. Leave a review!",
        linkUrl: "/dashboard#my-exchanges",
      });
      io.to(`user:${match.user2Id}`).emit("notification:new", {
        type: "EXCHANGE_COMPLETED",
        title: "Exchange completed!",
        message: "Both parties accepted. Leave a review!",
        linkUrl: "/dashboard#my-exchanges",
      });
    }
  }

  res.json({
    success: true,
    message: bothAccepted
      ? "Exchange completed!"
      : "You accepted their deliverable. Waiting for them to accept yours.",
    data: { match, bothAccepted },
  });
});

// PUT /barter/matches/:id/request-revision
// Request revision on the OTHER user's delivery. Tracks independently per-user.
// Sets revisedByUser flags so the frontend can show correct context.
router.put("/barter/matches/:id/request-revision", authenticate, async (req: Request, res: Response): Promise<void> => {
  const userId = req.user!.id;
  const matchId = String(req.params.id);
  const { revisionNote } = req.body;

  const [match] = await db
    .select()
    .from(barterMatchesTable)
    .where(eq(barterMatchesTable.id, matchId))
    .limit(1);

  if (!match) {
    res.status(404).json({ success: false, message: "Match not found" });
    return;
  }

  if (match.user1Id !== userId && match.user2Id !== userId) {
    res.status(403).json({ success: false, message: "Forbidden" });
    return;
  }

  if (!["IN_PROGRESS", "DELIVERED"].includes(match.status)) {
    res.status(400).json({ success: false, message: "Revision can only be requested on a delivered exchange in progress." });
    return;
  }

  const isUser1 = match.user1Id === userId;
  const otherDelivered = isUser1 ? match.deliveredByUser2 : match.deliveredByUser1;
  if (!otherDelivered) {
    res.status(400).json({ success: false, message: "Nothing to revise — the other party hasn't submitted yet." });
    return;
  }

  // The other user is the one who needs to re-deliver — reset their delivery flag
  // and set the revision flag so the frontend can show "Re-deliver" vs "Deliver" context.
  const delivererId = isUser1 ? match.user2Id : match.user1Id;
  // Cap: 2 revision rounds per side. Deliveries by the deliverer beyond the
  // first are re-deliveries granted by earlier revision requests.
  const delivererDeliveries = await db.select({ id: barterDeliveriesTable.id }).from(barterDeliveriesTable)
    .where(and(eq(barterDeliveriesTable.matchId, matchId), eq(barterDeliveriesTable.userId, delivererId)));
  if (delivererDeliveries.length - 1 >= 2) {
    res.status(400).json({ success: false, message: "Revision limit reached (2 per side). Please accept the delivery or raise a dispute." });
    return;
  }
  const resetFlags: Record<string, unknown> = {};
  if (delivererId === match.user1Id) {
    resetFlags.deliveredByUser1 = false;
    resetFlags.revisedByUser2 = true;  // User 2 revised User 1's delivery
  } else {
    resetFlags.deliveredByUser2 = false;
    resetFlags.revisedByUser1 = true;  // User 1 revised User 2's delivery
  }

  // If the requester had already accepted, reset that acceptance too (they're now requesting changes)
  if (match.user1Id === userId && match.acceptedByUser1) {
    resetFlags.acceptedByUser1 = false;
  }
  if (match.user2Id === userId && match.acceptedByUser2) {
    resetFlags.acceptedByUser2 = false;
  }

  // No REVISION value in match_status: revision maps back to IN_PROGRESS
  // with revisedByUser1/2 flags telling the frontend who must re-deliver.
  // Status-guarded: a revision racing the partner's accept/cancel must not
  // resurrect a COMPLETED/CANCELLED match back to IN_PROGRESS.
  const [updated] = await db
    .update(barterMatchesTable)
    .set({ status: "IN_PROGRESS", ...resetFlags, updatedAt: new Date() })
    .where(and(eq(barterMatchesTable.id, matchId), inArray(barterMatchesTable.status, ["IN_PROGRESS", "DELIVERED"])))
    .returning();
  if (!updated) {
    res.status(409).json({ success: false, message: "Exchange state changed — revision can no longer be requested" });
    return;
  }

  // Send a revision request message
  const [conv] = await db
    .select()
    .from(conversationsTable)
    .where(eq(conversationsTable.matchId, matchId))
    .limit(1);

  if (conv) {
    const msgText = `\u2060\u2060\u2060🔄 Revision requested${revisionNote ? `: ${revisionNote}` : ""}`;
    await db.insert(messagesTable).values({
      conversationId: conv.id,
      senderId: userId,
      messageText: msgText,
    });
    await db
      .update(conversationsTable)
      .set({ lastMessageAt: new Date() })
      .where(eq(conversationsTable.id, conv.id));
  }

  // Notify deliverer
  await db.insert(notificationsTable).values({
    userId: delivererId,
    type: "EXCHANGE_DELIVERABLE",
    title: "Revision requested",
    message: revisionNote ? `"${revisionNote}"` : "Your partner has requested a revision on your deliverable.",
    linkUrl: "/dashboard#my-exchanges",
  });

  const [deliverer] = await db.select({ email: usersTable.email }).from(usersTable).where(eq(usersTable.id, delivererId)).limit(1);
  if (deliverer?.email) {
    sendNotificationEmail(deliverer.email, "Revision requested", revisionNote ? `Your partner requested a revision: "${revisionNote}"` : "Your partner has requested a revision on your deliverable.", "/dashboard#my-exchanges").catch(() => {});
  }

  const app = req.app;
  const io = app.get("io");
  if (io) {
    io.to(`user:${match.user1Id}`).emit("exchange:updated", { matchId, status: "IN_PROGRESS" });
    io.to(`user:${match.user2Id}`).emit("exchange:updated", { matchId, status: "IN_PROGRESS" });
    io.to(`user:${delivererId}`).emit("notification:new", {
      type: "EXCHANGE_DELIVERABLE",
      title: "Revision requested",
      message: revisionNote ? `"${revisionNote}"` : "Your partner has requested a revision.",
      linkUrl: "/dashboard#my-exchanges",
    });
  }

  res.json({
    success: true,
    message: "Revision requested. They will need to re-deliver.",
    data: { match: updated },
  });
});

// PUT /barter/matches/:id/cancel
// Either party cancels while ACCEPTED or IN_PROGRESS (not once DELIVERED).
// Both requests return to ACTIVE so they can be matched again.
router.put("/barter/matches/:id/cancel", authenticate, async (req: Request, res: Response): Promise<void> => {
  const userId = req.user!.id;
  const matchId = String(req.params.id);

  const [match] = await db
    .select()
    .from(barterMatchesTable)
    .where(eq(barterMatchesTable.id, matchId))
    .limit(1);

  if (!match) {
    res.status(404).json({ success: false, message: "Match not found" });
    return;
  }

  if (match.user1Id !== userId && match.user2Id !== userId) {
    res.status(403).json({ success: false, message: "Forbidden" });
    return;
  }

  if (!["ACCEPTED", "IN_PROGRESS"].includes(match.status)) {
    res.status(400).json({ success: false, message: "Can only cancel while ACCEPTED or IN_PROGRESS (not after delivery)" });
    return;
  }

  const [cancelled] = await db
    .update(barterMatchesTable)
    .set({
      status: "CANCELLED",
      confirmedByUser1: false,
      confirmedByUser2: false,
      deliveredByUser1: false,
      deliveredByUser2: false,
      acceptedByUser1: false,
      acceptedByUser2: false,
      revisedByUser1: false,
      revisedByUser2: false,
      updatedAt: new Date(),
    })
    .where(and(eq(barterMatchesTable.id, matchId), inArray(barterMatchesTable.status, ["ACCEPTED", "IN_PROGRESS"])))
    .returning();
  if (!cancelled) { res.status(409).json({ success: false, message: "Exchange state changed — cannot cancel now" }); return; }
  await setRequestStatuses(match, "ACTIVE");

  const partnerId = match.user1Id === userId ? match.user2Id : match.user1Id;

  await db.insert(notificationsTable).values({
    userId: partnerId,
    type: "EXCHANGE_CANCELLED",
    title: "Exchange cancelled",
    message: `${req.user!.firstName} has cancelled the exchange.`,
    linkUrl: "/dashboard#my-exchanges",
  });

  const [conv] = await db
    .select()
    .from(conversationsTable)
    .where(eq(conversationsTable.matchId, matchId))
    .limit(1);
  if (conv) {
    await db.insert(messagesTable).values({
      conversationId: conv.id,
      senderId: userId,
      messageText: "🚫 Exchange cancelled.",
    });
    await db
      .update(conversationsTable)
      .set({ lastMessageAt: new Date() })
      .where(eq(conversationsTable.id, conv.id));
  }

  const app = req.app;
  const io = app.get("io");
  if (io) {
    io.to(`user:${match.user1Id}`).emit("exchange:updated", { matchId, status: "CANCELLED" });
    io.to(`user:${match.user2Id}`).emit("exchange:updated", { matchId, status: "CANCELLED" });
    io.to(`user:${partnerId}`).emit("notification:new", {
      type: "EXCHANGE_CANCELLED",
      title: "Exchange cancelled",
      message: `${req.user!.firstName} has cancelled the exchange.`,
      linkUrl: "/dashboard#my-exchanges",
    });
  }

  res.json({ success: true, message: "Exchange cancelled", data: { match } });
});

// PUT /barter/matches/:id/withdraw
// Sender (user1) withdraws a still-PENDING match request.
router.put("/barter/matches/:id/withdraw", authenticate, async (req: Request, res: Response): Promise<void> => {
  const userId = req.user!.id;
  const matchId = String(req.params.id);
  const [match] = await db.select().from(barterMatchesTable).where(eq(barterMatchesTable.id, matchId)).limit(1);
  if (!match) { res.status(404).json({ success: false, message: "Match not found" }); return; }
  if (match.user1Id !== userId) { res.status(403).json({ success: false, message: "Only the sender can withdraw a pending match request" }); return; }
  const [updated] = await db.update(barterMatchesTable)
    .set({ status: "CANCELLED", updatedAt: new Date() })
    .where(and(eq(barterMatchesTable.id, matchId), eq(barterMatchesTable.status, "PENDING")))
    .returning();
  if (!updated) { res.status(400).json({ success: false, message: "Only a pending match request can be withdrawn" }); return; }
  await db.insert(notificationsTable).values({
    userId: match.user2Id, type: "EXCHANGE_CANCELLED", title: "Match request withdrawn",
    message: `${req.user!.firstName} withdrew their exchange match request.`, linkUrl: "/dashboard#my-exchanges",
  }).catch(() => {});
  const io = req.app.get("io");
  if (io) {
    io.to(`user:${match.user1Id}`).emit("exchange:updated", { matchId, status: "CANCELLED" });
    io.to(`user:${match.user2Id}`).emit("exchange:updated", { matchId, status: "CANCELLED" });
  }
  res.json({ success: true, message: "Match request withdrawn", data: { match: updated } });
});

export default router;
