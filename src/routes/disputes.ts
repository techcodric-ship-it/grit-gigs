import { Router, type IRouter, type Request, type Response } from "express";
import { eq, and, desc, or, inArray } from "drizzle-orm";
import { db, disputesTable, ordersTable, projectsTable, barterRequestsTable, barterMatchesTable, communityOrdersTable, servicesTable, usersTable, notificationsTable } from "../db";
import { authenticate } from "../middlewares/authenticate";
import { postOrderSystemMessage, disputeSystemText } from "../lib/order-system-message";

const router: IRouter = Router();

// Resolves a dispute target to its two parties. BARTER targetId may be a
// classic barter match id or a community BARTER order id (legacy: a barter
// request id, owner-only). ORDER targetId may be a service order id or a
// community order id. Either party may raise; otherPartyId gets notified.
async function resolveDisputeTarget(targetType: string, targetId: string, userId: string):
  Promise<{ otherPartyId: string | null; kind: "match" | "communityOrder" | "order" | "project" | "barterRequest"; buyerId?: string; sellerId?: string; orderKind?: string } | { error: number; message: string }> {
  if (targetType === "BARTER") {
    const [match] = await db.select().from(barterMatchesTable).where(eq(barterMatchesTable.id, targetId)).limit(1);
    if (match) {
      if (match.user1Id !== userId && match.user2Id !== userId) return { error: 403, message: "You are not party to this exchange" };
      return { otherPartyId: match.user1Id === userId ? match.user2Id : match.user1Id, kind: "match" };
    }
    const [cOrder] = await db.select().from(communityOrdersTable).where(eq(communityOrdersTable.id, targetId)).limit(1);
    if (cOrder) {
      if (cOrder.buyerId !== userId && cOrder.sellerId !== userId) return { error: 403, message: "You are not party to this order" };
      return { otherPartyId: cOrder.buyerId === userId ? cOrder.sellerId : cOrder.buyerId, kind: "communityOrder", buyerId: cOrder.buyerId, sellerId: cOrder.sellerId, orderKind: cOrder.kind };
    }
    const [barter] = await db.select().from(barterRequestsTable).where(eq(barterRequestsTable.id, targetId)).limit(1);
    if (!barter) return { error: 404, message: "Barter match/order not found" };
    if (barter.userId !== userId) return { error: 403, message: "You are not party to this barter" };
    return { otherPartyId: null, kind: "barterRequest" };
  }
  if (targetType === "ORDER") {
    const [order] = await db.select().from(ordersTable).where(eq(ordersTable.id, targetId)).limit(1);
    if (order) {
      if (order.buyerId !== userId && order.sellerId !== userId) return { error: 403, message: "You are not party to this order" };
      return { otherPartyId: order.buyerId === userId ? order.sellerId : order.buyerId, kind: "order" };
    }
    const [cOrder] = await db.select().from(communityOrdersTable).where(eq(communityOrdersTable.id, targetId)).limit(1);
    if (!cOrder) return { error: 404, message: "Order not found" };
    if (cOrder.buyerId !== userId && cOrder.sellerId !== userId) return { error: 403, message: "You are not party to this order" };
    return { otherPartyId: cOrder.buyerId === userId ? cOrder.sellerId : cOrder.buyerId, kind: "communityOrder", buyerId: cOrder.buyerId, sellerId: cOrder.sellerId, orderKind: cOrder.kind };
  }
  const [project] = await db.select().from(projectsTable).where(eq(projectsTable.id, targetId)).limit(1);
  if (!project) return { error: 404, message: "Project not found" };
  if (project.userId !== userId) return { error: 403, message: "Only the project owner can raise a project dispute" };
  return { otherPartyId: null, kind: "project" };
}

// POST /disputes — raise a dispute
// body: { targetType: 'ORDER'|'PROJECT'|'BARTER', targetId, reason }
// For BARTER, targetId = barter match id OR community barter order id.
router.post("/disputes", authenticate, async (req: Request, res: Response): Promise<void> => {
  const userId = req.user!.id;
  const { targetType, targetId, reason } = req.body;
  if (!["ORDER", "PROJECT", "BARTER"].includes(targetType) || !targetId || !reason?.trim()) {
    res.status(400).json({ success: false, message: "targetType, targetId and reason are required" }); return;
  }

  const target = await resolveDisputeTarget(targetType, targetId, userId);
  if ("error" in target) { res.status(target.error).json({ success: false, message: target.message }); return; }
  const otherPartyId = target.otherPartyId;

  const [existing] = await db.select().from(disputesTable).where(and(eq(disputesTable.targetId, targetId), eq(disputesTable.raisedById, userId), eq(disputesTable.status, "OPEN"))).limit(1);
  if (existing) { res.status(400).json({ success: false, message: "You already have an open dispute for this item" }); return; }

  const [dispute] = await db.insert(disputesTable).values({ targetType, targetId, raisedById: userId, reason: reason.trim() }).returning();
  if (target.kind === "communityOrder" && target.orderKind === "BARTER" && target.buyerId && target.sellerId) {
    void postOrderSystemMessage(req, {
      buyerId: target.buyerId, sellerId: target.sellerId, senderId: userId,
      text: disputeSystemText(reason),
    });
  }

  if (otherPartyId) {
    const [n] = await db.insert(notificationsTable).values({
      userId: otherPartyId, type: "DISPUTE",
      title: "A dispute has been raised",
      message: `A dispute was filed on a ${targetType.toLowerCase()} you're involved in. Our team will review it shortly.`,
      linkUrl: `/dashboard.html?tab=orders`,
    }).returning();
    try { req.app.get("io").to(`user:${otherPartyId}`).emit("notification:new", n); } catch {}
  }

  res.status(201).json({ success: true, message: "Dispute raised. Our team will review within 24–48 hours.", data: { dispute } });
});

// GET /disputes/my-items — user's items that can be disputed (type: ORDER|PROJECT|BARTER)
router.get("/disputes/my-items", authenticate, async (req: Request, res: Response): Promise<void> => {
  const userId = req.user!.id;
  const type = (req.query.type as string || "").toUpperCase();
  let items: { id: string; title: string }[] = [];
  if (type === "ORDER") {
    const orders = await db
      .select({ id: ordersTable.id, title: servicesTable.title })
      .from(ordersTable)
      .innerJoin(servicesTable, eq(ordersTable.serviceId, servicesTable.id))
      .where(or(eq(ordersTable.buyerId, userId), eq(ordersTable.sellerId, userId)))
      .orderBy(desc(ordersTable.createdAt));
    items = orders.map(o => ({ id: o.id, title: o.title }));
  } else if (type === "PROJECT") {
    const projects = await db
      .select({ id: projectsTable.id, title: projectsTable.title })
      .from(projectsTable)
      .where(eq(projectsTable.userId, userId))
      .orderBy(desc(projectsTable.createdAt));
    items = projects.map(p => ({ id: p.id, title: p.title }));
  } else if (type === "BARTER") {
    const matches = await db.select().from(barterMatchesTable)
      .where(or(eq(barterMatchesTable.user1Id, userId), eq(barterMatchesTable.user2Id, userId)))
      .orderBy(desc(barterMatchesTable.createdAt));
    const reqIds = [...new Set(matches.flatMap(m => [m.request1Id, m.request2Id]))];
    const reqs: (typeof barterRequestsTable.$inferSelect)[] = reqIds.length ? await db.select().from(barterRequestsTable).where(inArray(barterRequestsTable.id, reqIds)) : [];
    const reqById = new Map<string, typeof barterRequestsTable.$inferSelect>(reqs.map(r => [r.id, r]));
    items = matches.map(m => {
      const mine = reqById.get(m.user1Id === userId ? m.request1Id : m.request2Id);
      return { id: m.id, title: mine ? mine.skillOffered + " ↔ " + mine.skillNeeded : "Barter exchange" };
    });
    const cOrders = await db.select({ id: communityOrdersTable.id, requirements: communityOrdersTable.requirements })
      .from(communityOrdersTable)
      .where(and(eq(communityOrdersTable.kind, "BARTER"), or(eq(communityOrdersTable.buyerId, userId), eq(communityOrdersTable.sellerId, userId))))
      .orderBy(desc(communityOrdersTable.createdAt));
    items.push(...cOrders.map(o => ({ id: o.id, title: o.requirements.slice(0, 80) })));
  }
  res.json({ success: true, data: { items } });
});

// GET /disputes/mine — disputes the user raised or is involved in
router.get("/disputes/mine", authenticate, async (req: Request, res: Response): Promise<void> => {
  const disputes = await db.select().from(disputesTable).where(eq(disputesTable.raisedById, req.user!.id)).orderBy(desc(disputesTable.createdAt));
  res.json({ success: true, data: { disputes } });
});

// GET /disputes/:id — detail view
router.get("/disputes/:id", authenticate, async (req: Request, res: Response): Promise<void> => {
  const id = req.params.id as string;
  const [dispute] = await db.select().from(disputesTable).where(eq(disputesTable.id, id)).limit(1);
  if (!dispute) { res.status(404).json({ success: false, message: "Dispute not found" }); return; }
  if (dispute.raisedById !== req.user!.id && req.user!.role !== "ADMIN" && req.user!.role !== "MODERATOR") {
    const target = await resolveDisputeTarget(dispute.targetType, dispute.targetId, req.user!.id);
    if ("error" in target) { res.status(403).json({ success: false, message: "Forbidden" }); return; }
  }
  res.json({ success: true, data: { dispute } });
});

// PUT /disputes/:id/resolve — admin only: resolve in favour of buyer or seller
// body: { resolution: 'RESOLVED_BUYER'|'RESOLVED_SELLER', adminNotes, refundAmount? }
router.put("/disputes/:id/resolve", authenticate, async (req: Request, res: Response): Promise<void> => {
  if (req.user!.role !== "ADMIN" && req.user!.role !== "MODERATOR") { res.status(403).json({ success: false, message: "Admin only" }); return; }
  const { resolution, adminNotes, refundAmount } = req.body;
  if (!["RESOLVED_BUYER", "RESOLVED_SELLER", "CLOSED"].includes(resolution)) {
    res.status(400).json({ success: false, message: "Invalid resolution value" }); return;
  }
  const id = req.params.id as string;
  const [dispute] = await db.select().from(disputesTable).where(eq(disputesTable.id, id)).limit(1);
  if (!dispute) { res.status(404).json({ success: false, message: "Dispute not found" }); return; }
  if (dispute.status !== "OPEN" && dispute.status !== "UNDER_REVIEW") {
    res.status(400).json({ success: false, message: "Dispute is already resolved" }); return;
  }

  await db.update(disputesTable).set({ status: resolution, adminNotes: adminNotes || null, resolvedAt: new Date() }).where(eq(disputesTable.id, dispute.id));

  // Barter has no money to refund: RESOLVED_BUYER/RESOLVED_SELLER cancels the
  // match/order (unless already COMPLETED) and frees classic requests back
  // to ACTIVE. CLOSED = dismissed, target status unchanged.
  let otherPartyId: string | null = null;
  const target = await resolveDisputeTarget(dispute.targetType, dispute.targetId, dispute.raisedById).catch(() => null);
  if (target && !("error" in target)) {
    otherPartyId = target.otherPartyId;
    if (resolution !== "CLOSED") {
      if (target.kind === "match") {
        const [match] = await db.select().from(barterMatchesTable).where(eq(barterMatchesTable.id, dispute.targetId)).limit(1);
        if (match && match.status !== "COMPLETED") {
          await db.update(barterMatchesTable).set({ status: "CANCELLED", updatedAt: new Date() }).where(eq(barterMatchesTable.id, match.id));
          await db.update(barterRequestsTable).set({ status: "ACTIVE", updatedAt: new Date() })
            .where(inArray(barterRequestsTable.id, [match.request1Id, match.request2Id]));
        }
      } else if (target.kind === "communityOrder") {
        await db.update(communityOrdersTable).set({ status: "CANCELLED", cancelledAt: new Date(), updatedAt: new Date() })
          .where(and(eq(communityOrdersTable.id, dispute.targetId), inArray(communityOrdersTable.status, ["PENDING", "IN_PROGRESS", "DELIVERED", "REVISION"])));
      }
    }
  }

  const [n] = await db.insert(notificationsTable).values({
    userId: dispute.raisedById, type: "DISPUTE",
    title: "Your dispute has been resolved",
    message: resolution === "RESOLVED_BUYER"
      ? `Dispute resolved in your favour.`
      : resolution === "RESOLVED_SELLER"
      ? "Dispute was reviewed and resolved in the other party's favour."
      : "Your dispute has been closed.",
    linkUrl: `/dashboard.html?tab=orders`,
  }).returning();
  try { req.app.get("io").to(`user:${dispute.raisedById}`).emit("notification:new", n); } catch {}
  if (otherPartyId) {
    const [n2] = await db.insert(notificationsTable).values({
      userId: otherPartyId, type: "DISPUTE",
      title: "Dispute resolved",
      message: "A dispute on an exchange/order you're involved in has been resolved by our team.",
      linkUrl: `/dashboard.html?tab=orders`,
    }).returning();
    try { req.app.get("io").to(`user:${otherPartyId}`).emit("notification:new", n2); } catch {}
  }

  res.json({ success: true, message: "Dispute resolved" });
});

// PUT /disputes/:id/mark-reviewing — admin marks under review
router.put("/disputes/:id/mark-reviewing", authenticate, async (req: Request, res: Response): Promise<void> => {
  if (req.user!.role !== "ADMIN" && req.user!.role !== "MODERATOR") { res.status(403).json({ success: false, message: "Admin only" }); return; }
  const id = req.params.id as string;
  const [dispute] = await db.select().from(disputesTable).where(eq(disputesTable.id, id)).limit(1);
  if (!dispute) { res.status(404).json({ success: false, message: "Not found" }); return; }
  await db.update(disputesTable).set({ status: "UNDER_REVIEW" }).where(eq(disputesTable.id, dispute.id));
  const [n] = await db.insert(notificationsTable).values({
    userId: dispute.raisedById, type: "DISPUTE",
    title: "Your dispute is under review",
    message: "Our team has started reviewing your dispute. We'll notify you when it's resolved.",
    linkUrl: `/dashboard.html?tab=orders`,
  }).returning();
  try { req.app.get("io").to(`user:${dispute.raisedById}`).emit("notification:new", n); } catch {}
  res.json({ success: true, message: "Marked as under review" });
});

export default router;
