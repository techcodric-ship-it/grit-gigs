import { Router, Request, Response } from 'express';
import { db, userSubscriptionsTable } from '../db';
import { projectsTable, projectBidsTable, projectDeliveriesTable } from '../db/schema/projects';
import { squadsTable, squadMembersTable } from '../db/schema/squads';
import { conversationsTable, conversationParticipantsTable } from '../db/schema/messages';
import { notificationsTable, usersTable } from '../db/schema/users';
import { freelanceWalletsTable, transactionsTable } from '../db/schema/wallet';
import { eq, desc, and, not, or, count, sql, inArray, isNull, ne } from 'drizzle-orm';
import { reviewsTable } from '../db/schema/orders';
import { clientReviewsTable } from '../db/schema/client-reviews';
import { authenticate, optionalAuth } from '../middlewares/authenticate';
import { getActivePlanForUser, getOrCreateSubscription, getPlan, consumeProjectCreation, PLATFORM_COMMISSION_PCT } from '../lib/subscriptions';
import { isEscrowHeld, escrowRefundAmount } from '../lib/wallet-guards';
import { attachPlanBadge, attachPlanBadges } from '../lib/planBadge';
import { uploadToSupabase } from '../lib/storage';
import { PROJECT_ROOT } from '../lib/root';
import { sendNotificationEmail } from '../lib/email';
import multer from 'multer';
import path from 'path';
import fs from 'fs';

const router = Router();

const _projUploadDir = path.join(PROJECT_ROOT, 'uploads', 'projects');
fs.mkdirSync(_projUploadDir, { recursive: true });
const _projUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, _projUploadDir),
    filename: (_req, file, cb) => { const ext = path.extname(file.originalname); cb(null, Date.now() + '-' + Math.random().toString(36).slice(2) + ext); },
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
});

function projectStatusLabel(status: string): string {
  if (status === 'COMPLETED') return 'Completed';
  if (status === 'OPEN') return 'Open';
  return 'Ongoing';
}

function toPositiveInt(value: unknown): number | null {
  const parsed = typeof value === 'number' ? value : parseInt(String(value ?? ''), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

// Tags each item's bidder (item.userId) with their active squad so a client can
// see when a proposal comes from a whole Grit Circle / squad.
async function attachSquadTags(items: { userId?: string | null }[]) {
  const userIds = items.map((i) => i.userId).filter(Boolean) as string[];
  if (!userIds.length) return;
  const rows = await db
    .select({
      userId: squadMembersTable.userId,
      squadId: squadMembersTable.squadId,
      squad: squadsTable,
      memberCount: sql<number>`(SELECT count(*) FROM ${squadMembersTable} WHERE ${squadMembersTable.squadId} = ${squadsTable.id})`,
    })
    .from(squadMembersTable)
    .innerJoin(squadsTable, eq(squadMembersTable.squadId, squadsTable.id))
    .where(and(inArray(squadMembersTable.userId, userIds), eq(squadsTable.isActive, true)));
  const byUser: Record<string, { id: string; name: string; avatar: string | null; leaderId: string; memberCount: number; ratingAvg: number; reviewCount: number }> = {};
  for (const r of rows) {
    if (!byUser[r.userId]) {
      byUser[r.userId] = {
        id: r.squad.id,
        name: r.squad.name,
        avatar: r.squad.avatar,
        leaderId: r.squad.leaderId,
        memberCount: Number(r.memberCount),
        ratingAvg: r.squad.ratingAvg ?? 0,
        reviewCount: r.squad.reviewCount ?? 0,
      };
    }
  }
  for (const item of items) {
    if (byUser[item.userId!]) (item as any).squad = byUser[item.userId!];
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────
async function attachReviewStats(users: ({ id: string } | undefined | null)[]) {
  const ids = users.filter((u): u is { id: string } => !!u && !!u.id).map(u => u.id);
  if (!ids.length) return;
  const [serviceRows, clientRows] = await Promise.all([
    ids.length ? db.select({ revieweeId: reviewsTable.revieweeId, avg: sql<number>`avg(rating)`, cnt: sql<number>`count(*)` }).from(reviewsTable).where(inArray(reviewsTable.revieweeId, ids)).groupBy(reviewsTable.revieweeId) : Promise.resolve([]),
    ids.length ? db.select({ revieweeId: clientReviewsTable.revieweeId, avg: sql<number>`avg(rating)`, cnt: sql<number>`count(*)` }).from(clientReviewsTable).where(inArray(clientReviewsTable.revieweeId, ids)).groupBy(clientReviewsTable.revieweeId) : Promise.resolve([]),
  ]);
  let projectRows: { rows: any[] } = { rows: [] };
  try {
    if (ids.length) {
      const r = await db.execute(sql`SELECT reviewee_id, AVG(rating)::float AS avg, COUNT(*)::int AS cnt FROM project_reviews WHERE reviewee_id = ANY(${ids}::uuid[]) GROUP BY reviewee_id`);
      projectRows = r as any;
    }
  } catch { /* project_reviews table may not exist on older deployments */ }
  const allStats: Record<string, { total: number; count: number }> = {};
  for (const r of serviceRows) { if (!allStats[r.revieweeId]) allStats[r.revieweeId] = { total: 0, count: 0 }; allStats[r.revieweeId].total += Number(r.avg) * Number(r.cnt); allStats[r.revieweeId].count += Number(r.cnt); }
  for (const r of clientRows) { if (!allStats[r.revieweeId]) allStats[r.revieweeId] = { total: 0, count: 0 }; allStats[r.revieweeId].total += Number(r.avg) * Number(r.cnt); allStats[r.revieweeId].count += Number(r.cnt); }
  for (const r of projectRows.rows || []) { if (!allStats[r.reviewee_id]) allStats[r.reviewee_id] = { total: 0, count: 0 }; allStats[r.reviewee_id].total += Number(r.avg) * Number(r.cnt); allStats[r.reviewee_id].count += Number(r.cnt); }
  for (const u of users) {
    if (!u) continue;
    if (allStats[u.id]) {
      (u as any).avgRating = allStats[u.id].total / allStats[u.id].count;
      (u as any).reviewCount = allStats[u.id].count;
    } else {
      (u as any).avgRating = 0;
      (u as any).reviewCount = 0;
    }
  }
}

async function attachGritScores(users: ({ id: string } | undefined | null)[]) {
  const ids = [...new Set(users.filter((u): u is { id: string } => !!u && !!u.id).map(u => u.id))];
  if (!ids.length) return;
  try {
    const r: any = await db.execute(sql`SELECT DISTINCT ON (user_id) user_id, score, tier, slug, show_exact_score FROM gritscore_scans WHERE user_id = ANY(${ids}::uuid[]) AND is_public = TRUE AND score IS NOT NULL ORDER BY user_id, updated_at DESC`);
    const byId = new Map((r.rows || []).map((x: any) => [x.user_id, x]));
    for (const u of users) { if (!u) continue; const g: any = byId.get(u.id); (u as any).gritScore = g && g.show_exact_score ? Number(g.score) : null; (u as any).gritTier = g?.tier || null; (u as any).gritSlug = g?.slug || null; }
  } catch { for (const u of users) if (u) { (u as any).gritScore = null; (u as any).gritTier = null; (u as any).gritSlug = null; } }
}

async function getProjectWithBids(projectId: string, currentUserId?: string) {
  const [project] = await db
    .select()
    .from(projectsTable)
    .where(eq(projectsTable.id, projectId))
    .limit(1);
  if (!project) return null;

  const [owner] = await db
    .select({ id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, profilePhoto: usersTable.profilePhoto, reputationScore: usersTable.reputationScore, kycVerified: usersTable.kycVerified, isActive: usersTable.isActive })
    .from(usersTable)
    .where(eq(usersTable.id, project.userId))
    .limit(1);

  const bids = await db
    .select()
    .from(projectBidsTable)
    .where(eq(projectBidsTable.projectId, projectId))
    .orderBy(desc(projectBidsTable.isHighlighted), desc(projectBidsTable.createdAt));

  const bidsWithUsers = await Promise.all(
    bids.map(async (b) => {
      const [u] = await db
        .select({ id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, profilePhoto: usersTable.profilePhoto, reputationScore: usersTable.reputationScore, kycVerified: usersTable.kycVerified, isActive: usersTable.isActive })
        .from(usersTable)
        .where(eq(usersTable.id, b.userId))
        .limit(1);
      return { ...b, user: u };
    })
  );

  const allUsers = [owner, ...bidsWithUsers.map(b => b.user)].filter(Boolean);
  await attachReviewStats(allUsers);
  await attachPlanBadges(allUsers);
  await attachGritScores(allUsers);
  await attachSquadTags(bidsWithUsers);

  return {
    ...project,
    user: owner,
    bids: bidsWithUsers,
    _userBid: currentUserId ? bidsWithUsers.find(b => b.userId === currentUserId) || null : null,
    _count: { bids: bids.length },
  };
}

// ── GET /projects — browse open projects (paginated, 10 per page) ────────────
router.get('/projects', optionalAuth, async (req: Request, res: Response) => {
  const userId = (req as any).user?.id;
  const { q, page = '1', limit = '10' } = req.query as { q?: string; page?: string; limit?: string };
  const safePage = Math.max(parseInt(page, 10) || 1, 1);
  const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 10, 1), 50);
  const offset = (safePage - 1) * safeLimit;

  const [totalResult] = await db
    .select({ value: count() })
    .from(projectsTable)
    .where(ne(projectsTable.status, 'CANCELLED'));
  const total = Number(totalResult?.value ?? 0);
  const totalPages = Math.ceil(total / safeLimit);

  const projects = await db
    .select()
    .from(projectsTable)
    .where(ne(projectsTable.status, 'CANCELLED'))
    .orderBy(desc(projectsTable.createdAt))
    .limit(safeLimit)
    .offset(offset);

  const result = await Promise.all(
    projects.map(async (p) => {
      const [owner] = await db
        .select({ id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, profilePhoto: usersTable.profilePhoto, reputationScore: usersTable.reputationScore, kycVerified: usersTable.kycVerified, isActive: usersTable.isActive })
        .from(usersTable)
        .where(eq(usersTable.id, p.userId))
        .limit(1);

      const bids = await db
        .select()
        .from(projectBidsTable)
        .where(eq(projectBidsTable.projectId, p.id))
        .orderBy(desc(projectBidsTable.isHighlighted), desc(projectBidsTable.createdAt));

      const bidsWithUsers = await Promise.all(
        bids.map(async (b) => {
          const [u] = await db
            .select({ id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, profilePhoto: usersTable.profilePhoto, reputationScore: usersTable.reputationScore, kycVerified: usersTable.kycVerified, isActive: usersTable.isActive })
            .from(usersTable)
            .where(eq(usersTable.id, b.userId))
            .limit(1);
          return { ...b, user: u };
        })
      );

      const userBid = userId ? bidsWithUsers.find((b) => b.userId === userId) || null : null;

      return { ...p, statusLabel: projectStatusLabel(p.status), user: owner, bids: bidsWithUsers, _count: { bids: bids.length }, _userBid: userBid };
    })
  );

  const filtered = q
    ? result.filter(p =>
        p.title.toLowerCase().includes(q.toLowerCase()) ||
        p.description.toLowerCase().includes(q.toLowerCase()) ||
        (p.category?.toLowerCase().includes(q.toLowerCase())) ||
        (p.skills?.toLowerCase().includes(q.toLowerCase()))
      )
    : result;

  // Attach review stats, plan badges and squad tags to owners + bidders
  const allUsers: any[] = [
    ...filtered.map((x: any) => x.user),
    ...filtered.flatMap((x: any) => (x.bids || []).map((b: any) => b.user)),
  ].filter(Boolean);
  await attachReviewStats(allUsers);
  await attachPlanBadges(allUsers);
  await attachGritScores(allUsers);
  const allBids = filtered.flatMap((x: any) => x.bids || []);
  if (allBids.length) await attachSquadTags(allBids);

  return res.json({ success: true, data: { projects: filtered, page: safePage, totalPages, total } });
});

// ── GET /projects/mine — my posted projects ───────────────────────────────────
router.get('/projects/mine', authenticate, async (req: Request, res: Response) => {
  const userId = (req as any).user?.id;
  if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

  const projects = await db
    .select()
    .from(projectsTable)
    .where(eq(projectsTable.userId, userId))
    .orderBy(desc(projectsTable.createdAt));

  const result = await Promise.all(
    projects.map(async (p) => {
      const bids = await db
        .select()
        .from(projectBidsTable)
        .where(eq(projectBidsTable.projectId, p.id))
        .orderBy(desc(projectBidsTable.createdAt));

      const bidsWithUsers = await Promise.all(
        bids.map(async (b) => {
          const [u] = await db
            .select({ id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, profilePhoto: usersTable.profilePhoto, reputationScore: usersTable.reputationScore, kycVerified: usersTable.kycVerified, isActive: usersTable.isActive })
            .from(usersTable)
            .where(eq(usersTable.id, b.userId))
            .limit(1);
          return { ...b, user: u };
        })
      );

      return { ...p, bids: bidsWithUsers, _count: { bids: bids.length } };
    })
  );

  // Attach review stats for all bidders
  const allBidders: { id: string }[] = [];
  for (const p of result) { for (const b of p.bids || []) { if (b.user) allBidders.push(b.user); } }
  await attachReviewStats(allBidders);
  await attachPlanBadges(allBidders);

  // Attach squad tags to bids
  for (const p of result) { await attachSquadTags(p.bids || []); }

  // Attach myReview flag (whether I've reviewed this project)
  try {
    const mine = result.map(p => p.id);
    if (mine.length) {
      const revRes = await db.execute(sql`SELECT project_id FROM project_reviews WHERE reviewer_id = ${userId}::uuid`);
      const reviewedIds = new Set((revRes as any).rows.map((r: any) => r.project_id));
      for (const p of result) { (p as any).myReview = reviewedIds.has(p.id); }
    }
  } catch { /* project_reviews table may not exist on older deployments */ }

  return res.json({ success: true, data: { projects: result } });
});

// ── GET /projects/my-bids — bids I've submitted ───────────────────────────────
router.get('/projects/my-bids', authenticate, async (req: Request, res: Response) => {
  const userId = (req as any).user?.id;
  if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

  const bidderIds = [userId];
  const [userSquad] = await db.select({ squadId: squadMembersTable.squadId }).from(squadMembersTable).innerJoin(squadsTable, eq(squadsTable.id, squadMembersTable.squadId)).where(and(eq(squadMembersTable.userId, userId), eq(squadsTable.isActive, true))).limit(1);
  if (userSquad?.squadId) {
    const squadMates = await db.select({ userId: squadMembersTable.userId }).from(squadMembersTable).where(eq(squadMembersTable.squadId, userSquad.squadId));
    for (const m of squadMates) { if (!bidderIds.includes(m.userId)) bidderIds.push(m.userId); }
  }

  const bids = await db
    .select()
    .from(projectBidsTable)
    .where(inArray(projectBidsTable.userId, bidderIds))
    .orderBy(desc(projectBidsTable.createdAt));

  const result = await Promise.all(
    bids.map(async (b) => {
      const [project] = await db
        .select()
        .from(projectsTable)
        .where(eq(projectsTable.id, b.projectId))
        .limit(1);
      if (!project) return { ...b, project: null };
      const [client] = await db
        .select({ id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, profilePhoto: usersTable.profilePhoto, reputationScore: usersTable.reputationScore, kycVerified: usersTable.kycVerified, isActive: usersTable.isActive })
        .from(usersTable)
        .where(eq(usersTable.id, project.userId))
        .limit(1);
      return { ...b, project: { ...project, user: client } };
    })
  );

  const allClients = result.map(r => r.project?.user).filter(Boolean);
  await attachReviewStats(allClients);
  await attachPlanBadges(allClients);
  await attachSquadTags(result);

  // Attach myReview flag for projects I've bid on
  try {
    const projIds = result.map(r => r.project?.id).filter(Boolean) as string[];
    if (projIds.length) {
      const revRes = await db.execute(sql`SELECT project_id FROM project_reviews WHERE reviewer_id = ${userId}::uuid`);
      const reviewedIds = new Set((revRes as any).rows.map((r: any) => r.project_id));
      for (const r of result) { if (r.project) { (r.project as any).myReview = reviewedIds.has(r.project.id); } }
    }
  } catch { /* project_reviews table may not exist on older deployments */ }

  return res.json({ success: true, data: { bids: result } });
});

// ── GET /projects/:id — single project with bids ──────────────────────────────
router.get('/projects/:id', optionalAuth, async (req: Request, res: Response) => {
  const userId = (req as any).user?.id;
  const projectId = req.params.id as string as string;
  const project = await getProjectWithBids(projectId, userId);
  if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
  return res.json({ success: true, data: { project } });
});

// ── POST /projects — create a project ────────────────────────────────────────
router.post('/projects', authenticate, async (req: Request, res: Response) => {
  const userId = (req as any).user?.id;
  if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });
  const title = String(req.body?.title || '').trim().slice(0, 120);
  const description = String(req.body?.description || '').trim().slice(0, 5000);
  const budget = Math.round(Number(req.body?.budget ?? req.body?.budgetMax ?? req.body?.budgetMin));
  const deadlineDays = Math.round(Number(req.body?.deadlineDays || 7));
  if (title.length < 3) return res.status(400).json({ success: false, message: 'Add a clear project title.' });
  if (description.length < 10) return res.status(400).json({ success: false, message: 'Describe the work in a little more detail.' });
  if (!Number.isFinite(budget) || budget < 100 || budget > 100000) return res.status(400).json({ success: false, message: 'Fixed budget must be between ₹100 and ₹1,00,000.' });
  if (!Number.isFinite(deadlineDays) || deadlineDays < 1 || deadlineDays > 30) return res.status(400).json({ success: false, message: 'Deadline must be between 1 and 30 days.' });
  const plan = await getActivePlanForUser(userId);
  await getOrCreateSubscription(userId);
  if (!(await consumeProjectCreation(userId, plan.maxActiveProjects))) return res.status(402).json({ success: false, message: 'You have reached your project posting limit for this cycle.' });
  const [project] = await db.insert(projectsTable).values({
    userId, title, description,
    category: String(req.body?.category || 'General').trim().slice(0, 60) || 'General',
    skills: req.body?.skills ? String(req.body.skills).trim().slice(0, 300) : null,
    budgetMin: budget, budgetMax: budget,
    deadline: new Date(Date.now() + deadlineDays * 86400000),
    projectType: 'INDIVIDUAL', status: 'OPEN', zeroCommission: false,
  }).returning();
  const full = await getProjectWithBids(project.id, userId);
  return res.status(201).json({ success: true, data: { project: full }, message: 'Paid gig posted. Freelancers can now send Proof Bids.' });
});

// ── POST /projects/:id/bids — submit a bid ───────────────────────────────────
router.post('/projects/:id/bids', authenticate, async (req: Request, res: Response) => {
  const userId = (req as any).user?.id;
  if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });
  const [project] = await db.select().from(projectsTable).where(eq(projectsTable.id, req.params.id as string)).limit(1);
  if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
  if (project.status !== 'OPEN') return res.status(400).json({ success: false, message: 'This gig is no longer accepting Proof Bids.' });
  if (project.userId === userId) return res.status(400).json({ success: false, message: 'You cannot bid on your own gig.' });
  const budget = Math.round(Number(project.budgetMax ?? project.budgetMin ?? 0));
  if (!budget || budget < 100) return res.status(400).json({ success: false, message: 'This gig has no valid fixed budget.' });
  const proposal = String(req.body?.proposal || req.body?.proof || '').trim().slice(0, 3000);
  const deliveryDays = Math.round(Number(req.body?.deliveryDays));
  const revisions = Math.round(Number(req.body?.revisions ?? 2));
  if (proposal.length < 10) return res.status(400).json({ success: false, message: 'Add your proof: sample work, result, or why you can deliver this.' });
  if (!Number.isFinite(deliveryDays) || deliveryDays < 1 || deliveryDays > 30) return res.status(400).json({ success: false, message: 'Delivery time must be between 1 and 30 days.' });
  if (!Number.isFinite(revisions) || revisions < 0 || revisions > 10) return res.status(400).json({ success: false, message: 'Revisions must be between 0 and 10.' });
  const [dup] = await db.select({ id: projectBidsTable.id }).from(projectBidsTable).where(and(eq(projectBidsTable.projectId, project.id), eq(projectBidsTable.userId, userId), eq(projectBidsTable.status, 'PENDING'))).limit(1);
  if (dup) return res.status(409).json({ success: false, message: 'Your Proof Bid is already sent for this gig.' });
  // Fixed client budget: any client-supplied bid amount is ignored.
  const [bid] = await db.insert(projectBidsTable).values({ projectId: project.id, userId, amount: budget, proposal, deliveryDays, revisions, status: 'PENDING' }).returning();
  await db.insert(notificationsTable).values({ userId: project.userId, type: 'PROJECT_BID_RECEIVED', title: 'New Proof Bid', message: `A freelancer sent a Proof Bid for "${project.title}" (${deliveryDays} day delivery, ${revisions} revisions).`, linkUrl: '/feed?gig=' + project.id }).catch(() => {});
  return res.status(201).json({ success: true, data: { bid }, message: 'Proof Bid sent. The client will compare proof, delivery time and revisions.' });
});

// ── PUT /projects/bids/:bidId/accept — client accepts a bid ──────────────────
router.put('/projects/bids/:bidId/accept', authenticate, async (req: Request, res: Response) => {
  const userId = (req as any).user?.id;
  if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

  const [bid] = await db
    .select()
    .from(projectBidsTable)
    .where(eq(projectBidsTable.id, req.params.bidId as string))
    .limit(1);

  if (!bid) return res.status(404).json({ success: false, message: 'Bid not found' });

  const [project] = await db
    .select()
    .from(projectsTable)
    .where(eq(projectsTable.id, bid.projectId))
    .limit(1);

  if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
  if (project.userId !== userId) return res.status(403).json({ success: false, message: 'Only the project owner can accept bids' });
  if (project.status !== 'OPEN') return res.status(400).json({ success: false, message: 'Project is not open' });
  if (bid.userId === userId) return res.status(400).json({ success: false, message: 'Cannot accept your own bid' });

  const [clientWallet] = await db.select({ balance: freelanceWalletsTable.balance }).from(freelanceWalletsTable).where(eq(freelanceWalletsTable.userId, userId)).limit(1);
  const clientBalance = clientWallet?.balance ?? 0;
  if (clientBalance < bid.amount) {
    return res.status(400).json({ success: false, message: `You need ₹${Number(bid.amount).toLocaleString('en-IN')} in your wallet to accept this bid. Please add funds first.` });
  }

  // Accept this bid, reject others, close project — atomically.
  // The agreed amount is ESCROWED here: the client's wallet is debited now so
  // the money is genuinely committed and cannot also be spent on another bid.
  // release-payment skips the deduction for escrowed projects.
  try {
    await db.transaction(async (tx) => {
      const claim = await tx.execute(sql`UPDATE ${sql.identifier("projects")} SET status = 'IN_PROGRESS', accepted_bid_id = ${bid.id}, escrow_amount = ${bid.amount}, escrow_held_at = NOW(), updated_at = NOW() WHERE id = ${project.id} AND status = 'OPEN' AND user_id = ${userId}`);
      if (claim.rowCount === 0) throw new Error('ALREADY_ACCEPTED');
      const bidClaim = await tx.execute(sql`UPDATE ${sql.identifier("project_bids")} SET status = 'ACCEPTED', updated_at = NOW() WHERE id = ${bid.id} AND project_id = ${project.id} AND status = 'PENDING'`);
      if (bidClaim.rowCount === 0) throw new Error('ALREADY_ACCEPTED');
      const holdResult = await tx.execute(
        sql`UPDATE ${freelanceWalletsTable} SET balance = balance - ${bid.amount}, updated_at = NOW() WHERE ${freelanceWalletsTable.userId} = ${userId} AND balance >= ${bid.amount}`
      );
      if (holdResult.rowCount === 0) {
        throw new Error('INSUFFICIENT_FUNDS');
      }

      await tx
        .update(projectBidsTable)
        .set({ status: 'REJECTED' })
        .where(and(eq(projectBidsTable.projectId, project.id), not(eq(projectBidsTable.id, bid.id))));

      await tx.insert(transactionsTable).values({
        userId,
        type: 'SERVICE_PAYMENT',
        amount: bid.amount,
        description: `Held in escrow for project "${project.title}"`,
        status: 'COMPLETED',
      });
    });
  } catch (e) {
    if (e instanceof Error && e.message === 'ALREADY_ACCEPTED') {
      return res.status(409).json({ success: false, message: 'This gig already has an accepted Proof Bid.' });
    }
    if (e instanceof Error && e.message === 'INSUFFICIENT_FUNDS') {
      return res.status(400).json({ success: false, message: `You need ₹${Number(bid.amount).toLocaleString('en-IN')} in your wallet to accept this bid. Please add funds first.` });
    }
    return res.status(500).json({ success: false, message: 'Could not accept this bid. Please try again.' });
  }

  // When the accepted proposal comes from a Grit Circle member, create a
  // STANDALONE project team chat (client + the full squad). This must NOT reuse
  // the circle's group chat — it is a separate conversation shown under the
  // Freelance filter, and the client is marked so the squad knows who hired them.
  let teamConversation: { id: string; groupName: string; clientId: string } | null = null;
  const bidderSquad = await db
    .select({ squadId: squadMembersTable.squadId })
    .from(squadMembersTable)
    .innerJoin(squadsTable, eq(squadsTable.id, squadMembersTable.squadId))
    .where(and(eq(squadMembersTable.userId, bid.userId), eq(squadsTable.isActive, true)))
    .limit(1);
  if (bidderSquad?.[0]) {
    const squadId = bidderSquad[0].squadId;

    // All squad members (the freelance team) plus the hiring client.
    const squadMembers = await db
      .select({ userId: squadMembersTable.userId })
      .from(squadMembersTable)
      .where(eq(squadMembersTable.squadId, squadId));
    const teamMemberIds = squadMembers.map(m => m.userId);
    const memberIds = [...teamMemberIds];
    if (!memberIds.includes(project.userId)) memberIds.push(project.userId);
    // Snapshot the circle roster at bid-accept time — the final payout splits
    // among exactly these people (trusted, immutable payout recipients).
    await db.update(projectsTable).set({ squadSplitMembers: teamMemberIds }).where(eq(projectsTable.id, project.id));

    // The project team chat is unique per accepted bid (its own conversation).
    let [gconv] = await db
      .select()
      .from(conversationsTable)
      .where(and(eq(conversationsTable.projectBidId, bid.id), sql`${conversationsTable.isGroup} = TRUE`))
      .limit(1);
    if (!gconv) {
      const [created] = await db.insert(conversationsTable).values({
        user1Id: project.userId,
        user2Id: bid.userId,
        isGroup: true,
        groupName: `${project.title ?? 'Project'} · Team`,
        groupId: squadId,
        projectBidId: bid.id,
        lastMessageAt: new Date(),
      }).returning();
      gconv = created;
    }

    // Add every team member + client as participants.
    for (const uid of memberIds) {
      const [already] = await db
        .select({ id: conversationParticipantsTable.id })
        .from(conversationParticipantsTable)
        .where(and(eq(conversationParticipantsTable.conversationId, gconv.id), eq(conversationParticipantsTable.userId, uid)))
        .limit(1);
      if (!already) {
        await db.insert(conversationParticipantsTable).values({ conversationId: gconv.id, userId: uid });
      }
    }

    // The client should NOT appear in the circle's group chat — remove them if
    // an earlier version accidentally added the client there.
    const [circleConv] = await db
      .select({ id: conversationsTable.id })
      .from(conversationsTable)
      .where(and(eq(conversationsTable.groupId, squadId), sql`${conversationsTable.isGroup} = TRUE`, isNull(conversationsTable.projectBidId)))
      .limit(1);
    if (circleConv) {
      await db.delete(conversationParticipantsTable)
        .where(and(eq(conversationParticipantsTable.conversationId, circleConv.id), eq(conversationParticipantsTable.userId, project.userId)))
        .catch(() => {});
    }

    try {
      req.app?.get('io')?.to(`conv:${gconv!.id}`).emit('group:updated', { conversationId: gconv!.id });
    } catch {}
    teamConversation = { id: gconv.id, groupName: gconv.groupName ?? `${project.title ?? 'Project'} · Team`, clientId: project.userId };
  }

  // Notify rejected bidders
  const rejectedBids = await db
    .select({ userId: projectBidsTable.userId })
    .from(projectBidsTable)
    .where(and(eq(projectBidsTable.projectId, project.id), eq(projectBidsTable.status, 'REJECTED')));

  for (const rb of rejectedBids) {
    await db.insert(notificationsTable).values({
      userId: rb.userId,
      type: 'PROJECT_BID_REJECTED',
      title: 'Proposal not selected',
      message: `Your proposal for "${project.title}" was not selected this time. Keep applying — the right project is out there!`,
      linkUrl: '/feed?gig=' + project.id,
    });

    const [rejectedUser] = await db.select({ email: usersTable.email }).from(usersTable).where(eq(usersTable.id, rb.userId)).limit(1);
    if (rejectedUser?.email) {
      sendNotificationEmail(rejectedUser.email, 'Proposal not selected', `Your proposal for "${project.title}" was not selected this time. Keep applying — the right project is out there!`, '/feed?gig=' + project.id).catch(() => {});
    }
  }

  // Fetch freelancer info for the response
  const [freelancer] = await db
    .select({ id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, reputationScore: usersTable.reputationScore, kycVerified: usersTable.kycVerified })
    .from(usersTable)
    .where(eq(usersTable.id, bid.userId))
    .limit(1);

  await attachPlanBadge(freelancer);

  await db.insert(notificationsTable).values({
    userId: bid.userId,
    type: 'PROJECT_BID_ACCEPTED',
    title: 'Proposal accepted! 🎉',
    message: `Your proposal for "${project.title}" was accepted. Open the gig to deliver your work.`,
    linkUrl: '/feed?gig=' + project.id,
  });

  const [acceptedFreelancer] = await db.select({ email: usersTable.email }).from(usersTable).where(eq(usersTable.id, bid.userId)).limit(1);
  if (acceptedFreelancer?.email) {
    sendNotificationEmail(acceptedFreelancer.email, 'Proposal accepted! 🎉', `Your proposal for "${project.title}" was accepted. Open the gig to deliver your work.`, '/feed?gig=' + project.id).catch(() => {});
  }

  return res.json({
    success: true,
    message: 'Proposal accepted! The freelancer has been notified.',
    data: {
      bid: { ...bid, status: 'ACCEPTED' },
      project: { ...project, status: 'IN_PROGRESS' },
      freelancer,
      teamConversation,
    },
  });
});

// ── PUT /projects/bids/:bidId/reject — decline a single bid ───────────────────
router.put('/projects/bids/:bidId/reject', authenticate, async (req: Request, res: Response) => {
  const userId = (req as any).user?.id;
  if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

  const [bid] = await db
    .select()
    .from(projectBidsTable)
    .where(eq(projectBidsTable.id, req.params.bidId as string))
    .limit(1);

  if (!bid) return res.status(404).json({ success: false, message: 'Bid not found' });

  const [project] = await db
    .select()
    .from(projectsTable)
    .where(eq(projectsTable.id, bid.projectId))
    .limit(1);

  if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
  if (project.userId !== userId) return res.status(403).json({ success: false, message: 'Only the project owner can reject bids' });
  if (bid.status !== 'PENDING') return res.status(400).json({ success: false, message: 'Can only reject pending bids' });

  await db.update(projectBidsTable).set({ status: 'REJECTED' }).where(eq(projectBidsTable.id, bid.id));

  await db.insert(notificationsTable).values({
    userId: bid.userId,
    type: 'PROJECT_BID_REJECTED',
    title: 'Proposal declined',
    message: `Your proposal for "${project.title}" was declined by the client.`,
    linkUrl: '/feed?gig=' + project.id,
  });

  const [rejectedUser] = await db.select({ email: usersTable.email }).from(usersTable).where(eq(usersTable.id, bid.userId)).limit(1);
  if (rejectedUser?.email) {
    sendNotificationEmail(rejectedUser.email, 'Proposal declined', `Your proposal for "${project.title}" was declined by the client.`, '/feed?gig=' + project.id).catch(() => {});
  }

  return res.json({ success: true, message: 'Proposal declined.' });
});

// ── DELETE /projects/:id — delete/cancel a project ───────────────────────────
router.delete('/projects/:id', authenticate, async (req: Request, res: Response) => {
  const userId = (req as any).user?.id;
  if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });

  const [project] = await db
    .select()
    .from(projectsTable)
    .where(and(eq(projectsTable.id, req.params.id as string), eq(projectsTable.userId, userId)))
    .limit(1);

  if (!project) return res.status(404).json({ success: false, message: 'Project not found' });

  // If this project was accepted with escrow, the client is no longer hiring
  // anyone — return the held amount to their wallet before closing it.
  const refundAmount = escrowRefundAmount(project);
  try {
    await db.transaction(async (tx) => {
      // Claim the cancel transition first. Without this, two concurrent
      // deletes both refund escrow, and deleting a COMPLETED project (whose
      // escrow was already paid out) refunds the buyer a second time.
      const [claimed] = await tx
        .update(projectsTable)
        .set({ status: 'CANCELLED', escrowAmount: 0, escrowHeldAt: null })
        .where(and(
          eq(projectsTable.id, project.id),
          eq(projectsTable.userId, userId),
          sql`${projectsTable.status} NOT IN ('CANCELLED', 'COMPLETED')`,
        ))
        .returning({ id: projectsTable.id });
      if (!claimed) throw new Error('ALREADY_CLOSED');
      if (refundAmount > 0) {
        const refundResult = await tx.execute(
          sql`UPDATE ${freelanceWalletsTable} SET balance = balance + ${refundAmount}, updated_at = NOW() WHERE ${freelanceWalletsTable.userId} = ${userId}`
        );
        if (refundResult.rowCount === 0) {
          await tx.insert(freelanceWalletsTable).values({
            userId,
            balance: refundAmount,
            updatedAt: new Date(),
          });
        }
        await tx.insert(transactionsTable).values({
          userId,
          type: 'REFUND',
          amount: refundAmount,
          description: `Returned to your wallet — project "${project.title}" was cancelled`,
          status: 'COMPLETED',
        });
      }
    });
  } catch (e) {
    if (e instanceof Error && e.message === 'ALREADY_CLOSED') {
      return res.status(409).json({ success: false, message: 'Project is already completed or cancelled' });
    }
    console.error('project cancel refund failed', e);
    return res.status(500).json({ success: false, message: 'Could not cancel this project. Please try again.' });
  }

  if (refundAmount > 0) {
    await db.insert(notificationsTable).values({
      userId,
      type: 'PAYMENT_REFUNDED',
      title: 'Payment returned',
      message: `₹${refundAmount} held for "${project.title}" was returned to your wallet because the project was cancelled.`,
      linkUrl: '/wallet.html',
    }).catch(() => {});
  }

  return res.json({ success: true, message: refundAmount > 0 ? `Project cancelled. ₹${refundAmount} was returned to your wallet.` : 'Project cancelled' });
});


// ── POST /projects/upload — upload a project cover image ─────────────────────
router.post('/projects/upload', authenticate, _projUpload.single('image'), async (req: Request, res: Response) => {
  if (!req.file) return res.status(400).json({ success: false, message: 'No file uploaded' });
  const supabaseUrl = await uploadToSupabase(fs.readFileSync(req.file.path), req.file.originalname, "projects");
  const imageUrl = supabaseUrl || `/uploads/projects/${req.file.filename}`;
  return res.json({ success: true, data: { imageUrl } });
});

// ── PUT /projects/:id — edit a project ────────────────────────────────────────
router.put('/projects/:id', authenticate, async (req: Request, res: Response) => {
  const userId = (req as any).user?.id;
  if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });
  const [project] = await db.select().from(projectsTable).where(and(eq(projectsTable.id, req.params.id as string), eq(projectsTable.userId, userId))).limit(1);
  if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
  if (project.status !== 'OPEN') return res.status(400).json({ success: false, message: 'Only OPEN projects can be edited' });
  const { title, description, category, skills, deadline } = req.body;
  const [updated] = await db.update(projectsTable).set({
    ...(title ? { title: String(title).trim() } : {}),
    ...(description ? { description: String(description).trim() } : {}),
    ...(category ? { category: String(category) } : {}),
    skills: skills !== undefined ? (skills || null) : project.skills,
    deadline: (() => { const _dl = deadline; if (_dl === undefined) return project.deadline; if (!_dl || typeof _dl !== 'string' || !_dl.trim() || _dl === 'dd-mm-yyyy') return null; const _d1 = new Date(_dl.trim()); if (!isNaN(_d1.getTime())) return _d1; const _m = _dl.trim().match(/^(\d{2})-(\d{2})-(\d{4})$/); if (_m) { const _d2 = new Date(_m[3]+'-'+_m[2]+'-'+_m[1]); if (!isNaN(_d2.getTime())) return _d2; } return null; })(),
    updatedAt: new Date(),
  }).where(eq(projectsTable.id, req.params.id as string)).returning();
  return res.json({ success: true, data: { project: updated }, message: 'Project updated' });
});

// ── PUT /projects/bids/:bidId — edit own pending bid ─────────────────────────
router.put('/projects/bids/:bidId', authenticate, async (req: Request, res: Response) => {
  const userId = (req as any).user?.id;
  if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });
  const [bid] = await db.select().from(projectBidsTable).where(and(eq(projectBidsTable.id, req.params.bidId as string), eq(projectBidsTable.userId, userId))).limit(1);
  if (!bid) return res.status(404).json({ success: false, message: 'Bid not found or not yours' });
  if (bid.status !== 'PENDING') return res.status(400).json({ success: false, message: 'Only PENDING bids can be edited' });
  const { deliveryDays, proposal } = req.body;
  const [updated] = await db.update(projectBidsTable).set({
    deliveryDays: deliveryDays !== undefined ? (toPositiveInt(deliveryDays) || null) : bid.deliveryDays,
    ...(proposal ? { proposal: String(proposal).trim() } : {}),
    updatedAt: new Date(),
  }).where(eq(projectBidsTable.id, req.params.bidId as string)).returning();
  return res.json({ success: true, data: { bid: updated }, message: 'Proposal updated' });
});

// ── DELETE /projects/bids/:bidId — withdraw own pending bid ──────────────────
router.delete('/projects/bids/:bidId', authenticate, async (req: Request, res: Response) => {
  const userId = (req as any).user?.id;
  if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });
  const [bid] = await db.select().from(projectBidsTable).where(and(eq(projectBidsTable.id, req.params.bidId as string), eq(projectBidsTable.userId, userId))).limit(1);
  if (!bid) return res.status(404).json({ success: false, message: 'Bid not found or not yours' });
  if (bid.status !== 'PENDING') return res.status(400).json({ success: false, message: 'Only PENDING bids can be withdrawn' });
  await db.transaction(async (tx) => {
    await tx.delete(projectBidsTable).where(eq(projectBidsTable.id, bid.id));
    // Restore proposal bid credit if plan tracks credits
    const sub = await getOrCreateSubscription(userId);
    const plan = getPlan(sub.planId);
    if (plan.weeklyBidCredits !== -1 && sub.proposalCreditsRemaining < plan.weeklyBidCredits) {
      await tx.update(userSubscriptionsTable)
        .set({ proposalCreditsRemaining: sub.proposalCreditsRemaining + 1, updatedAt: new Date() })
        .where(eq(userSubscriptionsTable.id, sub.id));
    }
  });
  return res.json({ success: true, message: 'Proposal withdrawn.' });
});

// ── POST /projects/bids/:bidId/highlight — retroactively highlight a bid ─────
router.post('/projects/bids/:bidId/highlight', authenticate, async (req: Request, res: Response) => {
  return res.status(403).json({ success: false, message: 'Project bidding is no longer available on Grit&Gigs.' });
});

// -- POST /projects/:id/mark-complete -- freelancer delivers work
router.post('/projects/:id/mark-complete', authenticate, async (req: Request, res: Response) => {
  const userId = (req as any).user?.id;
  if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });
  const [project] = await db.select().from(projectsTable).where(eq(projectsTable.id, req.params.id as string)).limit(1);
  if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
  if (!['IN_PROGRESS', 'REVISION_REQUESTED'].includes(project.status)) return res.status(400).json({ success: false, message: 'Project is not in progress' });
  const _ab = project.acceptedBidId ? (await db.select().from(projectBidsTable).where(eq(projectBidsTable.id, project.acceptedBidId)).limit(1))[0] : null;
  if (!_ab) return res.status(403).json({ success: false, message: 'No accepted bid found' });
  let canDeliver = _ab.userId === userId;
  if (!canDeliver) {
    const bidderSquad = await db.select({ squadId: squadMembersTable.squadId }).from(squadMembersTable).innerJoin(squadsTable, eq(squadsTable.id, squadMembersTable.squadId)).where(and(eq(squadMembersTable.userId, _ab.userId), eq(squadsTable.isActive, true))).limit(1);
    if (bidderSquad?.[0]) {
      const isMember = await db.select({ id: squadMembersTable.id }).from(squadMembersTable).where(and(eq(squadMembersTable.squadId, bidderSquad[0].squadId), eq(squadMembersTable.userId, userId))).limit(1);
      if (isMember?.[0]) canDeliver = true;
    }
  }
  if (!canDeliver) return res.status(403).json({ success: false, message: 'Only the hired freelancer or their circle members can mark this project as complete' });

  // Atomically claim the delivery — only the first request succeeds
  const claimResult = await db.execute(
    sql`UPDATE ${sql.identifier("projects")} SET status = 'DELIVERED', updated_at = NOW() WHERE id = ${project.id} AND status IN ('IN_PROGRESS', 'REVISION_REQUESTED')`
  );
  if (claimResult.rowCount === 0) {
    return res.status(400).json({ success: false, message: 'Project is not in progress' });
  }

  const { description: deliveryNote, link } = req.body;
  const [lastDelivery] = await db.select().from(projectDeliveriesTable).where(eq(projectDeliveriesTable.projectId, project.id)).orderBy(desc(projectDeliveriesTable.revisionNumber)).limit(1);
  const revisionNumber = lastDelivery ? lastDelivery.revisionNumber + 1 : 0;
  await db.insert(projectDeliveriesTable).values({ projectId: project.id, deliveryNote: deliveryNote || null, link: link || null, revisionNumber });

    await db.insert(notificationsTable).values({
        userId: project.userId,
        type: 'PROJECT_DELIVERED',
        title: 'Work delivered!',
        message: `The freelancer on "${project.title}" has delivered the work. Please review, approve, or request a revision.`,
        linkUrl: '/feed?gig=' + project.id,
      });
      return res.json({ success: true, message: 'Work delivered! Client can now review, approve, or request a revision.' });
});

// -- POST /projects/:id/request-revision -- client requests revision
router.post('/projects/:id/request-revision', authenticate, async (req: Request, res: Response) => {
  const userId = (req as any).user?.id;
  if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });
  const [project] = await db.select().from(projectsTable).where(eq(projectsTable.id, req.params.id as string)).limit(1);
  if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
  if (project.userId !== userId) return res.status(403).json({ success: false, message: 'Only the client can request a revision' });
  if (project.status !== 'DELIVERED') return res.status(400).json({ success: false, message: 'Project has not been delivered' });
  const { revisionNote } = req.body;

  // Enforce the revision cap set on the accepted bid.
  const acceptedBid = project.acceptedBidId
    ? await db.select().from(projectBidsTable).where(eq(projectBidsTable.id, project.acceptedBidId)).limit(1)
    : [];
  const revisionsIncluded = Number(acceptedBid[0]?.revisions ?? 0);
  const [projectDeliveryCount] = await db
    .select({ value: count() })
    .from(projectDeliveriesTable)
    .where(eq(projectDeliveriesTable.projectId, project.id));
  if (Number(projectDeliveryCount.value) > revisionsIncluded) {
    return res.status(400).json({ success: false, message: `Maximum revisions (${revisionsIncluded}) reached` });
  }

  await db.update(projectsTable).set({ status: 'REVISION_REQUESTED', updatedAt: new Date() }).where(eq(projectsTable.id, project.id));
  const notifyIds: string[] = [];
  if (project.acceptedBidId) {
    const [bidOwner] = await db.select({ userId: projectBidsTable.userId }).from(projectBidsTable).where(eq(projectBidsTable.id, project.acceptedBidId)).limit(1);
    if (bidOwner?.userId) {
      const bidderSquad = await db.select({ squadId: squadMembersTable.squadId }).from(squadMembersTable).innerJoin(squadsTable, eq(squadsTable.id, squadMembersTable.squadId)).where(and(eq(squadMembersTable.userId, bidOwner.userId), eq(squadsTable.isActive, true))).limit(1);
      if (bidderSquad?.[0]) {
        const members = await db.select({ userId: squadMembersTable.userId }).from(squadMembersTable).where(eq(squadMembersTable.squadId, bidderSquad[0].squadId));
        notifyIds.push(...members.map(m => m.userId));
      } else {
        notifyIds.push(bidOwner.userId);
      }
    }
  }
  for (const nid of notifyIds) {
    await db.insert(notificationsTable).values({ userId: nid, type: 'PROJECT_REVISION_REQUESTED', title: 'Revision requested', message: revisionNote ? `The client requested a revision: ${revisionNote}` : 'The client has requested a revision on the delivered work.', linkUrl: '/feed?gig=' + project.id });
    try { req.app?.get("io")?.to(`user:${nid}`).emit("notification:new", { type: 'PROJECT_REVISION_REQUESTED', title: 'Revision requested', message: revisionNote || 'Revision requested', linkUrl: '/feed?gig=' + project.id }); } catch {}
  }
  if (notifyIds.length) {
    const [freelancer] = await db.select({ email: usersTable.email }).from(usersTable).where(eq(usersTable.id, notifyIds[0])).limit(1);
    if (freelancer?.email) {
      sendNotificationEmail(freelancer.email, 'Revision requested', revisionNote ? `The client requested a revision: ${revisionNote}` : 'The client has requested a revision on the delivered work.', '/feed?gig=' + project.id).catch(() => {});
    }
  }
  return res.json({ success: true, message: 'Revision requested. Freelancer has been notified.' });
});

// -- POST /projects/:id/release-payment -- client releases payment with commission
router.post('/projects/:id/release-payment', authenticate, async (req: Request, res: Response) => {
  const userId = (req as any).user?.id;
  if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });
  const [project] = await db.select().from(projectsTable).where(eq(projectsTable.id, req.params.id as string)).limit(1);
  if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
  if (project.userId !== userId) return res.status(403).json({ success: false, message: 'Only the project owner can release payment' });
  if (project.status !== 'DELIVERED') return res.status(400).json({ success: false, message: 'Project has not been delivered. Payment can only be released after delivery.' });
  const _ab = project.acceptedBidId ? (await db.select().from(projectBidsTable).where(eq(projectBidsTable.id, project.acceptedBidId)).limit(1))[0] : null;
  if (!_ab) return res.status(400).json({ success: false, message: 'No accepted bid found' });
  const _pay = _ab.amount;
  // True when the amount was already taken from the client at bid-accept time.
  const escrowed = isEscrowHeld(project);

  // If the accepted bidder belongs to a Grit Circle, split the payout equally
  // among the members snapshotted at bid-accept time — never the live roster —
  // and always exclude the client (project owner). Nobody can add, remove or
  // swap members (or the buyer) afterwards to redirect the money.
  let splitMemberIds = [_ab.userId];
  const snapTeam = (project.squadSplitMembers || []).filter((id) => id !== project.userId);
  if (snapTeam.length) {
    splitMemberIds = snapTeam;
  } else {
    const bidderSquad = await db
      .select({ squadId: squadMembersTable.squadId })
      .from(squadMembersTable)
      .innerJoin(squadsTable, eq(squadsTable.id, squadMembersTable.squadId))
      .where(and(eq(squadMembersTable.userId, _ab.userId), eq(squadsTable.isActive, true)))
      .limit(1);
    if (bidderSquad?.[0]) {
      const members = await db
        .select({ userId: squadMembersTable.userId })
        .from(squadMembersTable)
        .where(eq(squadMembersTable.squadId, bidderSquad[0].squadId));
      if (members.length > 1) {
        const live = members.map((m) => m.userId).filter((id) => id !== project.userId);
        if (live.length) splitMemberIds = live;
      }
    }
  }
  splitMemberIds = splitMemberIds.filter((id) => id !== project.userId);

  const perShare = Math.floor(_pay / splitMemberIds.length);
  let remainder = _pay - perShare * splitMemberIds.length;
  const grossShares = splitMemberIds.map((userId) => {
    const amount = perShare + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder--;
    return { userId, amount };
  });
  const totalCommissionExact = Math.round(_pay * PLATFORM_COMMISSION_PCT / 100);
  let commissionLeft = totalCommissionExact;
  const creditRecipients: { userId: string; grossAmount: number; commission: number; commissionPct: number; netAmount: number }[] = grossShares.map((gs, i) => {
    const mCommission = i === grossShares.length - 1 ? commissionLeft : Math.min(commissionLeft, Math.round(gs.amount * PLATFORM_COMMISSION_PCT / 100));
    commissionLeft -= mCommission;
    return { userId: gs.userId, grossAmount: gs.amount, commission: mCommission, commissionPct: PLATFORM_COMMISSION_PCT, netAmount: gs.amount - mCommission };
  });
  const totalCommission = creditRecipients.reduce((s, m) => s + m.commission, 0);

  // Claim the DELIVERED→COMPLETED transition and move the money in ONE
  // transaction so a crash or retry can never double-pay or strand the project.
  try {
    await db.transaction(async (tx) => {
      const claimResult = await tx.execute(
        sql`UPDATE ${sql.identifier("projects")} SET status = 'COMPLETED', escrow_amount = 0, escrow_held_at = NULL, updated_at = NOW() WHERE id = ${project.id} AND status = 'DELIVERED'`
      );
      if (claimResult.rowCount === 0) {
        throw new Error('ALREADY_COMPLETED');
      }
      // Escrow-aware deduction: when the bid was accepted with escrow the money
      // was already taken from the client's wallet, so only credit the sellers.
      // Projects accepted before escrow existed hold nothing, so deduct now —
      // exactly as before, still guarded by `balance >= amount`.
      if (!escrowed) {
        const deductResult = await tx.execute(
          sql`UPDATE ${freelanceWalletsTable} SET balance = balance - ${_pay}, updated_at = NOW() WHERE ${freelanceWalletsTable.userId} = ${project.userId} AND balance >= ${_pay}`
        );
        if (deductResult.rowCount === 0) {
          throw new Error("Insufficient funds");
        }
      }

      for (const rc of creditRecipients) {
        if (rc.netAmount <= 0) continue;
        const creditResult = await tx.execute(
          sql`UPDATE ${freelanceWalletsTable} SET balance = balance + ${rc.netAmount}, total_earned = COALESCE(total_earned, 0) + ${rc.netAmount}, updated_at = NOW() WHERE ${freelanceWalletsTable.userId} = ${rc.userId}`
        );
        if (creditResult.rowCount === 0) {
          await tx.insert(freelanceWalletsTable).values({
            userId: rc.userId,
            balance: rc.netAmount,
            totalEarned: rc.netAmount,
            updatedAt: new Date(),
          });
        }
        await tx.insert(transactionsTable).values({
          userId: rc.userId,
          type: 'SERVICE_EARNING',
          amount: rc.netAmount,
          description: creditRecipients.length > 1
            ? `Your share of project payout for "${project.title}" after ${rc.commissionPct}% commission (split across ${creditRecipients.length} circle members)`
            : `Payment received for project "${project.title}"`,
          status: 'COMPLETED',
        });
        if (rc.commission > 0) {
          await tx.insert(transactionsTable).values({
            userId: rc.userId,
            type: 'COMMISSION',
            amount: rc.commission,
            description: `Platform commission (${rc.commissionPct}%) on your share of project "${project.title}"`,
            status: 'COMPLETED',
          });
        }
      }

      if (!escrowed) await tx.insert(transactionsTable).values({
        userId: project.userId,
        type: 'SERVICE_PAYMENT',
        amount: _pay,
        description: `Payment for project "${project.title}"`,
        status: 'COMPLETED',
      });
    });
  } catch (e) {
    if (e instanceof Error && e.message === 'ALREADY_COMPLETED') {
      return res.status(409).json({ success: false, message: 'Payment already released' });
    }
    if (e instanceof Error && e.message === "Insufficient funds") {
      return res.status(400).json({ success: false, message: "You don't have enough funds in your wallet. Please add funds and try again." });
    }
    return res.status(500).json({ success: false, message: "Payment processing failed. Please try again." });
  }

  await db.insert(notificationsTable).values({
    userId: project.userId,
    type: 'PAYMENT_SENT',
    title: 'Payment sent',
    message: `₹${_pay} deducted from your wallet for project "${project.title}"`,
    linkUrl: '/feed?gig=' + project.id,
  });

  for (const rc of creditRecipients) {
    await db.insert(notificationsTable).values({
      userId: rc.userId,
      type: 'PROJECT_PAYMENT_RELEASED',
      title: 'Payment received!',
      message: creditRecipients.length > 1
        ? `You received ₹${rc.netAmount} for "${project.title}" (₹${rc.grossAmount} share, ${rc.commissionPct}% commission: ₹${rc.commission}).`
        : `You received ₹${rc.netAmount} for "${project.title}" (${rc.commissionPct}% commission: ₹${rc.commission}). Thank you!`,
      linkUrl: '/feed?gig=' + project.id,
    });
  }

  const breakdown = creditRecipients.length > 1
    ? ` split equally across ${creditRecipients.length} circle members (each ₹${creditRecipients[0].grossAmount} before commission)`
    : '';
  return res.json({ success: true, message: `Payment of ₹${_pay} released! ₹${_pay} split equally across ${creditRecipients.length} circle member${creditRecipients.length === 1 ? '' : 's'}${breakdown} (₹${totalCommission} total commission).` });
});

export default router;
