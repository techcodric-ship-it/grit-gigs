import { Router, type IRouter, type Request, type Response } from "express";
import { and, desc, eq, inArray, ne, or, sql } from "drizzle-orm";
import {
  db, pool, usersTable, notificationsTable, barterRequestsTable, barterMatchesTable,
  communityOrdersTable, chainBartersTable, chainMembersTable, chainReviewsTable,
  clientWorkTable, clientIntrosTable, conversationsTable, messagesTable,
  freelanceWalletsTable, transactionsTable,
} from "../db";
import { authenticate } from "../middlewares/authenticate";
import { findChains, isDirectMatch, isValidChain, computeLevel, isSimilarClientWork, WITHDRAWAL_COMMISSION_PCT, type ChainRequest } from "../lib/chain-barter";
import { applyBarterCompletionToGritScore } from "../gritscore/router";
import { logger } from "../lib/logger";

const router: IRouter = Router();

// Tables are ensured lazily (same pattern as GritScore) so a deploy needs no
// manual migration; migrations/migrate-chain-barter.sql mirrors this DDL.
let ensured: Promise<void> | null = null;
export function ensureChainDb(): Promise<void> {
  if (!ensured) {
    ensured = pool.query(`
      CREATE TABLE IF NOT EXISTS chain_barters (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        status TEXT NOT NULL DEFAULT 'PROPOSED',
        created_by_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        completed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS chain_members (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        chain_id UUID NOT NULL REFERENCES chain_barters(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        request_id UUID NOT NULL REFERENCES barter_requests(id) ON DELETE CASCADE,
        position INTEGER NOT NULL,
        gives_skill TEXT NOT NULL,
        receives_skill TEXT NOT NULL,
        invite_status TEXT NOT NULL DEFAULT 'PENDING',
        delivered BOOLEAN NOT NULL DEFAULT FALSE,
        delivery_note TEXT, delivery_link TEXT, delivered_at TIMESTAMPTZ,
        delivery_accepted BOOLEAN NOT NULL DEFAULT FALSE,
        revision_requested BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(chain_id, user_id)
      );
      CREATE TABLE IF NOT EXISTS chain_reviews (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        chain_id UUID NOT NULL REFERENCES chain_barters(id) ON DELETE CASCADE,
        reviewer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        reviewee_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        rating INTEGER NOT NULL, review TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(chain_id, reviewer_id)
      );
      CREATE TABLE IF NOT EXISTS client_work (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        client_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL, skill TEXT NOT NULL, description TEXT NOT NULL,
        budget_inr INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'OPEN',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS client_intros (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        work_id UUID NOT NULL REFERENCES client_work(id) ON DELETE CASCADE,
        freelancer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        client_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
        amount_inr INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'INTRO',
        delivery_note TEXT, delivery_link TEXT, delivered_at TIMESTAMPTZ, released_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(work_id, freelancer_id)
      );
    `).then(() => undefined).catch((err) => { ensured = null; throw err; });
  }
  return ensured as Promise<void>;
}
router.use(async (_req, _res, next) => { try { await ensureChainDb(); next(); } catch (err) { next(err as Error); } });

const UUID_RE = /^[0-9a-f-]{36}$/i;
const bad = (res: Response, code: number, message: string) => res.status(code).json({ success: false, message });

async function notify(userId: string, type: string, title: string, message: string, linkUrl = "/chain") {
  await db.insert(notificationsTable).values({ userId, type, title, message, linkUrl }).catch(() => {});
}

async function activeRequests(): Promise<ChainRequest[]> {
  return db.select({
    id: barterRequestsTable.id, userId: barterRequestsTable.userId,
    skillOffered: barterRequestsTable.skillOffered, skillNeeded: barterRequestsTable.skillNeeded,
    offerCategory: barterRequestsTable.offerCategory, needCategory: barterRequestsTable.needCategory,
  }).from(barterRequestsTable)
    .where(and(eq(barterRequestsTable.status, "ACTIVE"), eq(barterRequestsTable.isPaused, false)))
    .orderBy(desc(barterRequestsTable.createdAt)).limit(300);
}

async function userNames(ids: string[]) {
  if (!ids.length) return new Map<string, { name: string; photo: string | null; kycVerified: boolean }>();
  const rows = await db.select({ id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, profilePhoto: usersTable.profilePhoto, kycVerified: usersTable.kycVerified })
    .from(usersTable).where(inArray(usersTable.id, [...new Set(ids)]));
  return new Map(rows.map((r) => [r.id, { name: `${r.firstName} ${r.lastName}`.trim(), photo: r.profilePhoto, kycVerified: r.kycVerified }]));
}

/** Completed barters (normal + community + chain), proof skills, GritScore state. */
export async function levelForUser(userId: string) {
  const [classic, community, chain] = await Promise.all([
    db.select({ id: barterMatchesTable.id, request1Id: barterMatchesTable.request1Id, request2Id: barterMatchesTable.request2Id })
      .from(barterMatchesTable)
      .where(and(eq(barterMatchesTable.status, "COMPLETED"), or(eq(barterMatchesTable.user1Id, userId), eq(barterMatchesTable.user2Id, userId)))),
    db.select({ id: communityOrdersTable.id }).from(communityOrdersTable)
      .where(and(eq(communityOrdersTable.kind, "BARTER"), eq(communityOrdersTable.status, "COMPLETED"),
        or(eq(communityOrdersTable.buyerId, userId), eq(communityOrdersTable.sellerId, userId)))),
    db.select({ givesSkill: chainMembersTable.givesSkill }).from(chainMembersTable)
      .innerJoin(chainBartersTable, eq(chainMembersTable.chainId, chainBartersTable.id))
      .where(and(eq(chainMembersTable.userId, userId), eq(chainBartersTable.status, "COMPLETED"))),
  ]);
  const completedBarters = classic.length + community.length + chain.length;
  const completedSkills: string[] = chain.map((c) => c.givesSkill);
  const myReqIds = classic.flatMap((m) => [m.request1Id, m.request2Id]);
  if (myReqIds.length) {
    const reqs = await db.select({ skillOffered: barterRequestsTable.skillOffered }).from(barterRequestsTable)
      .where(and(inArray(barterRequestsTable.id, myReqIds), eq(barterRequestsTable.userId, userId)));
    completedSkills.push(...reqs.map((r) => r.skillOffered));
  }
  let hasGritScoreCard = false;
  let hasBarterProof = false;
  try {
    const r = await pool.query(
      `SELECT COUNT(DISTINCT s.id)::int AS cards,
              COUNT(i.id) FILTER (WHERE i.evidence_type = 'barter_completion')::int AS proof
         FROM gritscore_scans s LEFT JOIN gritscore_items i ON i.scan_id = s.id
        WHERE s.user_id = $1`, [userId]);
    hasGritScoreCard = Number(r.rows[0]?.cards ?? 0) > 0;
    hasBarterProof = Number(r.rows[0]?.proof ?? 0) > 0;
  } catch { /* gritscore tables may not exist yet */ }
  const level = computeLevel({ completedBarters, hasGritScoreCard, hasBarterProof });
  return { ...level, completedBarters, completedSkills: [...new Set(completedSkills)], hasGritScoreCard, hasBarterProof, withdrawalCommissionPct: WITHDRAWAL_COMMISSION_PCT };
}

router.get("/chain/level", authenticate, async (req, res) => {
  res.json({ success: true, data: await levelForUser(req.user!.id) });
});

// Proposals for one of my active requests. Normal barter first: if a direct
// match exists we say so and do not push a chain.
router.get("/chain/proposals", authenticate, async (req, res) => {
  const requestId = String(req.query.requestId ?? "");
  const requests = await activeRequests();
  const mine = requests.filter((r) => r.userId === req.user!.id);
  const start = requestId ? mine.find((r) => r.id === requestId) : mine[0];
  if (!start) { bad(res, 404, "Post an active barter request first — chain matching starts from your offer and need."); return; }
  const direct = requests.filter((r) => r.userId !== req.user!.id && isDirectMatch(start, r));
  const names = await userNames(requests.map((r) => r.userId));
  const decorate = (m: ChainRequest) => ({ ...m, user: names.get(m.userId) ?? null });
  const chains = direct.length ? [] : findChains(requests, start.id).map((c) => ({
    size: c.size, members: c.members.map(decorate),
  }));
  res.json({ success: true, data: { request: decorate(start), directMatches: direct.map(decorate), chains } });
});

router.post("/chain", authenticate, async (req, res) => {
  const memberRequestIds: string[] = Array.isArray(req.body?.memberRequestIds) ? req.body.memberRequestIds.map(String) : [];
  if (memberRequestIds.length < 3 || memberRequestIds.length > 4 || memberRequestIds.some((id) => !UUID_RE.test(id))) {
    bad(res, 400, "A chain needs 3–4 members."); return;
  }
  const requests = await activeRequests();
  const byId = new Map(requests.map((r) => [r.id, r]));
  const members = memberRequestIds.map((id) => byId.get(id));
  if (members.some((m) => !m)) { bad(res, 400, "One of these barter requests is no longer active."); return; }
  const ordered = members as ChainRequest[];
  if (!ordered.some((m) => m.userId === req.user!.id)) { bad(res, 403, "You must be part of the chain you propose."); return; }
  if (!isValidChain(ordered)) { bad(res, 400, "These members do not form a complete chain — each person must give the next person what they need."); return; }
  // No duplicate live chain with the same member set.
  const existing = await db.select({ chainId: chainMembersTable.chainId, userId: chainMembersTable.userId })
    .from(chainMembersTable).innerJoin(chainBartersTable, eq(chainMembersTable.chainId, chainBartersTable.id))
    .where(inArray(chainBartersTable.status, ["PROPOSED", "ACTIVE"]));
  const wanted = new Set(ordered.map((m) => m.userId));
  const byChain = new Map<string, Set<string>>();
  for (const row of existing) { if (!byChain.has(row.chainId)) byChain.set(row.chainId, new Set()); byChain.get(row.chainId)!.add(row.userId); }
  for (const set of byChain.values()) {
    if (set.size === wanted.size && [...wanted].every((u) => set.has(u))) { bad(res, 409, "This chain is already proposed."); return; }
  }
  const [chain] = await db.insert(chainBartersTable).values({ createdById: req.user!.id }).returning();
  await db.insert(chainMembersTable).values(ordered.map((m, i) => ({
    chainId: chain.id, userId: m.userId, requestId: m.id, position: i,
    givesSkill: m.skillOffered, receivesSkill: m.skillNeeded,
    inviteStatus: m.userId === req.user!.id ? "ACCEPTED" : "PENDING",
  })));
  for (const m of ordered) {
    if (m.userId !== req.user!.id) {
      await notify(m.userId, "CHAIN_INVITE", "Chain barter invite",
        `${req.user!.firstName} connected a ${ordered.length}-person chain: you give ${m.skillOffered} and receive ${m.skillNeeded}. No credits — deliver inside Grit&Gigs.`);
    }
  }
  res.status(201).json({ success: true, data: { id: chain.id, status: chain.status } });
});

async function chainDetail(chainId: string) {
  const [chain] = await db.select().from(chainBartersTable).where(eq(chainBartersTable.id, chainId));
  if (!chain) return null;
  const members = await db.select().from(chainMembersTable)
    .where(eq(chainMembersTable.chainId, chainId)).orderBy(chainMembersTable.position);
  const names = await userNames(members.map((m) => m.userId));
  const reviews = await db.select().from(chainReviewsTable).where(eq(chainReviewsTable.chainId, chainId));
  return {
    ...chain,
    members: members.map((m, i) => ({
      ...m,
      user: names.get(m.userId) ?? null,
      givesToUserId: members[(i + 1) % members.length]?.userId,
      receivesFromUserId: members[(i - 1 + members.length) % members.length]?.userId,
    })),
    reviews,
  };
}

router.get("/chain/mine", authenticate, async (req, res) => {
  const rows = await db.select({ chainId: chainMembersTable.chainId }).from(chainMembersTable)
    .where(eq(chainMembersTable.userId, req.user!.id));
  const details: NonNullable<Awaited<ReturnType<typeof chainDetail>>>[] = [];
  for (const r of rows) { const d = await chainDetail(r.chainId); if (d) details.push(d); }
  details.sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  res.json({ success: true, data: details });
});

router.get("/chain/:id", authenticate, async (req, res) => {
  if (!UUID_RE.test(String(req.params.id))) { bad(res, 400, "Invalid chain id"); return; }
  const detail = await chainDetail(String(req.params.id));
  if (!detail || !detail.members.some((m) => m.userId === req.user!.id)) { bad(res, 404, "Chain not found"); return; }
  res.json({ success: true, data: detail });
});

async function myMember(chainId: string, userId: string) {
  const detail = await chainDetail(chainId);
  if (!detail) return { detail: null, me: null };
  return { detail, me: detail.members.find((m) => m.userId === userId) ?? null };
}

router.post("/chain/:id/respond", authenticate, async (req, res) => {
  const { detail, me } = await myMember(String(req.params.id), req.user!.id);
  if (!detail || !me) { bad(res, 404, "Chain not found"); return; }
  if (detail.status !== "PROPOSED") { bad(res, 409, "This chain is no longer waiting for invites."); return; }
  const accept = req.body?.accept === true;
  await db.update(chainMembersTable)
    .set({ inviteStatus: accept ? "ACCEPTED" : "DECLINED", updatedAt: new Date() })
    .where(eq(chainMembersTable.id, me.id));
  if (!accept) {
    await db.update(chainBartersTable).set({ status: "CANCELLED", updatedAt: new Date() }).where(eq(chainBartersTable.id, detail.id));
    for (const m of detail.members) if (m.userId !== req.user!.id) await notify(m.userId, "CHAIN_CANCELLED", "Chain cancelled", "A member declined the chain invite. Your normal barter request stays active.");
    res.json({ success: true, data: { status: "CANCELLED" } }); return;
  }
  const fresh = await chainDetail(detail.id);
  if (fresh && fresh.members.every((m) => m.inviteStatus === "ACCEPTED")) {
    await db.update(chainBartersTable).set({ status: "ACTIVE", updatedAt: new Date() }).where(eq(chainBartersTable.id, detail.id));
    // Lock the requests so they cannot be matched twice.
    await db.update(barterRequestsTable).set({ status: "MATCHED", updatedAt: new Date() })
      .where(inArray(barterRequestsTable.id, fresh.members.map((m) => m.requestId)));
    for (const m of fresh.members) await notify(m.userId, "CHAIN_ACTIVE", "Chain barter started", `Everyone accepted. Deliver ${m.givesSkill} inside Grit&Gigs to complete your part.`);
    res.json({ success: true, data: { status: "ACTIVE" } }); return;
  }
  res.json({ success: true, data: { status: "PROPOSED" } });
});

router.post("/chain/:id/deliver", authenticate, async (req, res) => {
  const { detail, me } = await myMember(String(req.params.id), req.user!.id);
  if (!detail || !me) { bad(res, 404, "Chain not found"); return; }
  if (detail.status !== "ACTIVE") { bad(res, 409, "Delivery opens once everyone accepts the chain."); return; }
  const note = String(req.body?.note ?? "").trim().slice(0, 2000);
  const link = String(req.body?.link ?? "").trim().slice(0, 600);
  if (!note && !link) { bad(res, 400, "Add a delivery note or link — empty delivery is not allowed."); return; }
  if (link && !/^https?:\/\//i.test(link)) { bad(res, 400, "Delivery link must start with http:// or https://"); return; }
  await db.update(chainMembersTable).set({
    delivered: true, deliveryNote: note || null, deliveryLink: link || null,
    deliveredAt: new Date(), deliveryAccepted: false, revisionRequested: false, updatedAt: new Date(),
  }).where(eq(chainMembersTable.id, me.id));
  await notify(me.givesToUserId, "CHAIN_DELIVERED", "Chain delivery ready", `${req.user!.firstName} delivered ${me.givesSkill}. Review and accept it inside Grit&Gigs.`);
  res.json({ success: true });
});

router.post("/chain/:id/accept-delivery", authenticate, async (req, res) => {
  const { detail, me } = await myMember(String(req.params.id), req.user!.id);
  if (!detail || !me) { bad(res, 404, "Chain not found"); return; }
  if (detail.status !== "ACTIVE") { bad(res, 409, "This chain is not active."); return; }
  const giver = detail.members.find((m) => m.userId === me.receivesFromUserId);
  if (!giver?.delivered) { bad(res, 409, "Nothing delivered to you yet."); return; }
  await db.update(chainMembersTable).set({ deliveryAccepted: true, updatedAt: new Date() }).where(eq(chainMembersTable.id, giver.id));
  const fresh = await chainDetail(detail.id);
  if (fresh && fresh.members.every((m) => m.delivered && m.deliveryAccepted)) {
    await db.update(chainBartersTable).set({ status: "COMPLETED", completedAt: new Date(), updatedAt: new Date() }).where(eq(chainBartersTable.id, detail.id));
    await db.update(barterRequestsTable).set({ status: "COMPLETED", updatedAt: new Date() })
      .where(inArray(barterRequestsTable.id, fresh.members.map((m) => m.requestId)));
    for (const m of fresh.members) {
      await notify(m.userId, "CHAIN_COMPLETED", "Chain barter completed 🎉",
        "Level 1 done. Your GritScore proof is being added — that unlocks Level 2 and client intros (Level 3).");
    }
    void applyBarterCompletionToGritScore(fresh.members.map((m) => m.userId));
    res.json({ success: true, data: { status: "COMPLETED" } }); return;
  }
  res.json({ success: true, data: { status: "ACTIVE" } });
});

router.post("/chain/:id/revision", authenticate, async (req, res) => {
  const { detail, me } = await myMember(String(req.params.id), req.user!.id);
  if (!detail || !me) { bad(res, 404, "Chain not found"); return; }
  if (detail.status !== "ACTIVE") { bad(res, 409, "This chain is not active."); return; }
  const giver = detail.members.find((m) => m.userId === me.receivesFromUserId);
  if (!giver?.delivered || giver.deliveryAccepted) { bad(res, 409, "No open delivery to revise."); return; }
  await db.update(chainMembersTable).set({ delivered: false, revisionRequested: true, updatedAt: new Date() }).where(eq(chainMembersTable.id, giver.id));
  await notify(giver.userId, "CHAIN_REVISION", "Revision requested", `${req.user!.firstName} asked for a revision on ${giver.givesSkill}.`);
  res.json({ success: true });
});

router.post("/chain/:id/review", authenticate, async (req, res) => {
  const { detail, me } = await myMember(String(req.params.id), req.user!.id);
  if (!detail || !me) { bad(res, 404, "Chain not found"); return; }
  if (detail.status !== "COMPLETED") { bad(res, 409, "Reviews open after the chain completes."); return; }
  const rating = Math.trunc(Number(req.body?.rating));
  if (!(rating >= 1 && rating <= 5)) { bad(res, 400, "Rating must be 1–5."); return; }
  const review = String(req.body?.review ?? "").trim().slice(0, 500) || null;
  try {
    await db.insert(chainReviewsTable).values({ chainId: detail.id, reviewerId: req.user!.id, revieweeId: me.receivesFromUserId, rating, review });
  } catch { bad(res, 409, "You already reviewed this chain."); return; }
  await notify(me.receivesFromUserId, "CHAIN_REVIEW", "Chain review received", `You received ${rating}/5 for ${detail.members.find((m) => m.userId === me.receivesFromUserId)?.givesSkill ?? "your work"}.`);
  res.status(201).json({ success: true });
});

router.post("/chain/:id/cancel", authenticate, async (req, res) => {
  const { detail, me } = await myMember(String(req.params.id), req.user!.id);
  if (!detail || !me) { bad(res, 404, "Chain not found"); return; }
  if (detail.status === "COMPLETED" || detail.status === "CANCELLED") { bad(res, 409, "This chain is already closed."); return; }
  await db.update(chainBartersTable).set({ status: "CANCELLED", updatedAt: new Date() }).where(eq(chainBartersTable.id, detail.id));
  await db.update(barterRequestsTable).set({ status: "ACTIVE", updatedAt: new Date() })
    .where(and(inArray(barterRequestsTable.id, detail.members.map((m) => m.requestId)), eq(barterRequestsTable.status, "MATCHED")));
  for (const m of detail.members) if (m.userId !== req.user!.id) await notify(m.userId, "CHAIN_CANCELLED", "Chain cancelled", "The chain was cancelled. Your barter request is active again.");
  res.json({ success: true, data: { status: "CANCELLED" } });
});

// ── Client Unlock (Level 3) ───────────────────────────────────────────────

router.post("/client-work", authenticate, async (req, res) => {
  const title = String(req.body?.title ?? "").trim().slice(0, 160);
  const skill = String(req.body?.skill ?? "").trim().slice(0, 120);
  const description = String(req.body?.description ?? "").trim().slice(0, 3000);
  const budgetInr = Math.trunc(Number(req.body?.budgetInr));
  if (!title || !skill || !description) { bad(res, 400, "Title, skill and description are required."); return; }
  if (!(budgetInr >= 100 && budgetInr <= 10000000)) { bad(res, 400, "Budget must be between ₹100 and ₹1,00,00,000."); return; }
  const [work] = await db.insert(clientWorkTable)
    .values({ clientId: req.user!.id, title, skill, description, budgetInr }).returning();
  res.status(201).json({ success: true, data: work });
});

router.get("/client-work/mine", authenticate, async (req, res) => {
  const rows = await db.select().from(clientWorkTable)
    .where(eq(clientWorkTable.clientId, req.user!.id)).orderBy(desc(clientWorkTable.createdAt));
  res.json({ success: true, data: rows });
});

// Only similar work, only after Level 3. Locked users get their level state
// (for the progress UI) and an empty list — never other clients' work.
router.get("/client-work", authenticate, async (req, res) => {
  const level = await levelForUser(req.user!.id);
  if (!level.clientUnlocked) {
    res.json({ success: true, data: { locked: true, level, work: [] } }); return;
  }
  const rows = await db.select().from(clientWorkTable)
    .where(and(eq(clientWorkTable.status, "OPEN"), ne(clientWorkTable.clientId, req.user!.id)))
    .orderBy(desc(clientWorkTable.createdAt)).limit(100);
  const similar = rows.filter((w) => isSimilarClientWork(w.skill, level.completedSkills));
  const names = await userNames(similar.map((w) => w.clientId));
  res.json({
    success: true,
    data: { locked: false, level, work: similar.map((w) => ({ ...w, client: names.get(w.clientId) ?? null })) },
  });
});

router.post("/client-work/:id/intro", authenticate, async (req, res) => {
  if (!UUID_RE.test(String(req.params.id))) { bad(res, 400, "Invalid work id"); return; }
  const level = await levelForUser(req.user!.id);
  if (!level.clientUnlocked) { bad(res, 403, "Client intros unlock at Level 3 — complete a barter and get your GritScore proof ready first."); return; }
  const [work] = await db.select().from(clientWorkTable).where(eq(clientWorkTable.id, String(req.params.id)));
  if (!work || work.status !== "OPEN") { bad(res, 404, "This client work is no longer open."); return; }
  if (work.clientId === req.user!.id) { bad(res, 400, "This is your own work post."); return; }
  if (!isSimilarClientWork(work.skill, level.completedSkills)) {
    bad(res, 403, "Only client work similar to your completed barter skill can be unlocked."); return;
  }
  const [existing] = await db.select().from(clientIntrosTable)
    .where(and(eq(clientIntrosTable.workId, work.id), eq(clientIntrosTable.freelancerId, req.user!.id)));
  if (existing) { res.json({ success: true, data: existing }); return; }
  // Intro chat inside the platform (accepted — this is a work context).
  let [conv] = await db.select().from(conversationsTable).where(or(
    and(eq(conversationsTable.user1Id, req.user!.id), eq(conversationsTable.user2Id, work.clientId)),
    and(eq(conversationsTable.user1Id, work.clientId), eq(conversationsTable.user2Id, req.user!.id)),
  )).limit(1);
  if (!conv) {
    [conv] = await db.insert(conversationsTable)
      .values({ user1Id: req.user!.id, user2Id: work.clientId, requestStatus: "accepted", lastMessageAt: new Date() })
      .returning();
  }
  const [intro] = await db.insert(clientIntrosTable).values({
    workId: work.id, freelancerId: req.user!.id, clientId: work.clientId,
    conversationId: conv.id, amountInr: work.budgetInr,
  }).returning();
  await db.insert(messagesTable).values({
    conversationId: conv.id, senderId: req.user!.id,
    messageText: `Client intro unlocked: "${work.title}" (${work.skill}, ₹${work.budgetInr}). Chat and payment stay inside Grit&Gigs — client funds escrow from wallet, freelancer delivers here, client releases.`,
  }).catch(() => {});
  await notify(work.clientId, "CLIENT_INTRO", "Freelancer intro unlocked",
    `${req.user!.firstName} unlocked your "${work.title}" work with proven barter proof. Chat inside Grit&Gigs.`, "/chain");
  res.status(201).json({ success: true, data: intro });
});

router.get("/client-intros/mine", authenticate, async (req, res) => {
  const rows = await db.select().from(clientIntrosTable)
    .where(or(eq(clientIntrosTable.freelancerId, req.user!.id), eq(clientIntrosTable.clientId, req.user!.id)))
    .orderBy(desc(clientIntrosTable.createdAt));
  const workIds = rows.map((r) => r.workId);
  const works = workIds.length ? await db.select().from(clientWorkTable).where(inArray(clientWorkTable.id, workIds)) : [];
  const names = await userNames(rows.flatMap((r) => [r.freelancerId, r.clientId]));
  res.json({
    success: true,
    data: rows.map((r) => ({
      ...r,
      work: works.find((w) => w.id === r.workId) ?? null,
      freelancer: names.get(r.freelancerId) ?? null,
      client: names.get(r.clientId) ?? null,
      role: r.freelancerId === req.user!.id ? "freelancer" : "client",
      withdrawalCommissionPct: WITHDRAWAL_COMMISSION_PCT,
    })),
  });
});

async function introFor(id: string) {
  if (!UUID_RE.test(id)) return null;
  const [intro] = await db.select().from(clientIntrosTable).where(eq(clientIntrosTable.id, id));
  return intro ?? null;
}

// Client funds escrow from wallet balance (atomic debit, held by platform).
router.post("/client-intros/:id/fund", authenticate, async (req, res) => {
  const intro = await introFor(String(req.params.id));
  if (!intro || intro.clientId !== req.user!.id) { bad(res, 404, "Intro not found"); return; }
  if (intro.status !== "INTRO") { bad(res, 409, "Escrow can only be funded once, before delivery."); return; }
  try {
    await db.transaction(async (tx) => {
      const debit = await tx.execute(sql`
        UPDATE ${freelanceWalletsTable} SET balance = balance - ${intro.amountInr}, updated_at = NOW()
        WHERE ${freelanceWalletsTable.userId} = ${intro.clientId} AND balance >= ${intro.amountInr}
        RETURNING id`);
      if (!(debit as { rows?: unknown[] }).rows?.length) throw new Error("INSUFFICIENT");
      const claimed = await tx.update(clientIntrosTable)
        .set({ status: "FUNDED", updatedAt: new Date() })
        .where(and(eq(clientIntrosTable.id, intro.id), eq(clientIntrosTable.status, "INTRO")))
        .returning({ id: clientIntrosTable.id });
      if (!claimed.length) throw new Error("CLAIMED");
      await tx.insert(transactionsTable).values({
        userId: intro.clientId, type: "SERVICE_PAYMENT", amount: intro.amountInr, status: "COMPLETED",
        description: `Escrow funded for client work intro ${intro.id}`,
      });
    });
  } catch (err) {
    if (err instanceof Error && err.message === "INSUFFICIENT") { bad(res, 402, "Wallet balance is not enough to fund escrow. Add money to your wallet first."); return; }
    if (err instanceof Error && err.message === "CLAIMED") { bad(res, 409, "Escrow already funded."); return; }
    logger.error({ err }, "[chain] escrow fund failed"); bad(res, 500, "Could not fund escrow."); return;
  }
  await notify(intro.freelancerId, "CLIENT_ESCROW_FUNDED", "Escrow funded", `₹${intro.amountInr} is held safely. Deliver inside Grit&Gigs to get paid.`);
  res.json({ success: true, data: { status: "FUNDED" } });
});

router.post("/client-intros/:id/deliver", authenticate, async (req, res) => {
  const intro = await introFor(String(req.params.id));
  if (!intro || intro.freelancerId !== req.user!.id) { bad(res, 404, "Intro not found"); return; }
  if (intro.status !== "FUNDED") { bad(res, 409, "Deliver after the client funds escrow."); return; }
  const note = String(req.body?.note ?? "").trim().slice(0, 2000);
  const link = String(req.body?.link ?? "").trim().slice(0, 600);
  if (!note && !link) { bad(res, 400, "Add a delivery note or link."); return; }
  if (link && !/^https?:\/\//i.test(link)) { bad(res, 400, "Delivery link must start with http:// or https://"); return; }
  await db.update(clientIntrosTable).set({
    status: "DELIVERED", deliveryNote: note || null, deliveryLink: link || null,
    deliveredAt: new Date(), updatedAt: new Date(),
  }).where(and(eq(clientIntrosTable.id, intro.id), eq(clientIntrosTable.status, "FUNDED")));
  await notify(intro.clientId, "CLIENT_DELIVERED", "Work delivered", "Review the delivery inside Grit&Gigs and release escrow when happy.");
  res.json({ success: true, data: { status: "DELIVERED" } });
});

// Client releases escrow to the freelancer wallet. The 5% platform
// commission is taken later, when the freelancer withdraws (existing
// withdrawal flow: calcWithdrawFee, default 5%).
router.post("/client-intros/:id/release", authenticate, async (req, res) => {
  const intro = await introFor(String(req.params.id));
  if (!intro || intro.clientId !== req.user!.id) { bad(res, 404, "Intro not found"); return; }
  if (intro.status !== "DELIVERED") { bad(res, 409, "Release opens after delivery."); return; }
  try {
    await db.transaction(async (tx) => {
      const claimed = await tx.update(clientIntrosTable)
        .set({ status: "RELEASED", releasedAt: new Date(), updatedAt: new Date() })
        .where(and(eq(clientIntrosTable.id, intro.id), eq(clientIntrosTable.status, "DELIVERED")))
        .returning({ id: clientIntrosTable.id });
      if (!claimed.length) throw new Error("CLAIMED");
      const credit = await tx.execute(sql`
        UPDATE ${freelanceWalletsTable}
        SET balance = balance + ${intro.amountInr}, total_earned = COALESCE(total_earned, 0) + ${intro.amountInr}, updated_at = NOW()
        WHERE ${freelanceWalletsTable.userId} = ${intro.freelancerId} RETURNING id`);
      if (!(credit as { rows?: unknown[] }).rows?.length) {
        await tx.insert(freelanceWalletsTable).values({ userId: intro.freelancerId, balance: intro.amountInr, totalEarned: intro.amountInr });
      }
      await tx.insert(transactionsTable).values({
        userId: intro.freelancerId, type: "SERVICE_EARNING", amount: intro.amountInr, status: "COMPLETED",
        description: `Client work payment released (intro ${intro.id}). ${WITHDRAWAL_COMMISSION_PCT}% commission applies on withdrawal.`,
      });
      await tx.update(clientWorkTable).set({ status: "FILLED", updatedAt: new Date() }).where(eq(clientWorkTable.id, intro.workId));
    });
  } catch (err) {
    if (err instanceof Error && err.message === "CLAIMED") { bad(res, 409, "Already released."); return; }
    logger.error({ err }, "[chain] escrow release failed"); bad(res, 500, "Could not release escrow."); return;
  }
  await notify(intro.freelancerId, "CLIENT_RELEASED", "Payment released 🎉",
    `₹${intro.amountInr} added to your wallet. ${WITHDRAWAL_COMMISSION_PCT}% commission is deducted only when you withdraw.`, "/wallet");
  res.json({ success: true, data: { status: "RELEASED" } });
});

// Refund before delivery (client) or cancel an unfunded intro (either side).
router.post("/client-intros/:id/refund", authenticate, async (req, res) => {
  const intro = await introFor(String(req.params.id));
  if (!intro || (intro.clientId !== req.user!.id && intro.freelancerId !== req.user!.id)) { bad(res, 404, "Intro not found"); return; }
  if (intro.status === "INTRO") {
    await db.update(clientIntrosTable).set({ status: "CANCELLED", updatedAt: new Date() })
      .where(and(eq(clientIntrosTable.id, intro.id), eq(clientIntrosTable.status, "INTRO")));
    res.json({ success: true, data: { status: "CANCELLED" } }); return;
  }
  if (intro.status !== "FUNDED" || intro.clientId !== req.user!.id) {
    bad(res, 409, "Refund is only available to the client before delivery."); return;
  }
  await db.transaction(async (tx) => {
    const claimed = await tx.update(clientIntrosTable).set({ status: "REFUNDED", updatedAt: new Date() })
      .where(and(eq(clientIntrosTable.id, intro.id), eq(clientIntrosTable.status, "FUNDED")))
      .returning({ id: clientIntrosTable.id });
    if (!claimed.length) throw new Error("CLAIMED");
    await tx.execute(sql`
      UPDATE ${freelanceWalletsTable} SET balance = balance + ${intro.amountInr}, updated_at = NOW()
      WHERE ${freelanceWalletsTable.userId} = ${intro.clientId}`);
    await tx.insert(transactionsTable).values({
      userId: intro.clientId, type: "REFUND", amount: intro.amountInr, status: "COMPLETED",
      description: `Escrow refunded for client work intro ${intro.id}`,
    });
  }).catch((err) => { if (!(err instanceof Error && err.message === "CLAIMED")) throw err; });
  await notify(intro.freelancerId, "CLIENT_REFUNDED", "Intro cancelled", "The client cancelled before delivery and escrow was refunded.");
  res.json({ success: true, data: { status: "REFUNDED" } });
});

export default router;
