import { Router, type IRouter, type Request, type Response } from "express";
import {
  db,
  pool,
  usersTable,
  notificationsTable,
  servicesTable,
  servicePackagesTable,
  reviewsTable,
  clientReviewsTable,
  freelanceWalletsTable,
  transactionsTable,
  withdrawalRequestsTable,
  communityFollowsTable,
  passwordResetsTable,
} from "../db";
import { eq, ilike, or, desc, asc, sql, and, gt, gte, lte, inArray } from "drizzle-orm";
import { authenticate, optionalAuth } from "../middlewares/authenticate";
import { getActivePlanForUser, getOrCreateSubscription, getPlan } from "../lib/subscriptions";
import bcrypt from "bcryptjs";
import { attachPlanBadge, attachPlanBadges } from "../lib/planBadge";
import { cleanNotificationRow } from "../lib/notification-text";
import { uploadToSupabase, deleteFromSupabase } from "../lib/storage";
import { signedSensitiveUrl, withSignedFile } from "../lib/sensitive-files";
import { createUpiPayout, createBankPayout } from "../lib/razorpay";
import { PROJECT_ROOT } from "../lib/root";
import { logger } from "../lib/logger";
import { calcWithdrawFee, WITHDRAW_FEE_PCT, parseWithdrawAmount, isValidUpiId, normalizeIdempotencyKey } from "../lib/withdrawals";
import { generateWalletStatementPdf, generateTransactionReceiptPdf, isDebitType } from "../lib/wallet-statement";
import { gritscoreEntitlementsTable } from "../gritscore/schema";
import { sendEmailVerificationEmail } from "../lib/email";
import { v4 as uuidv4 } from "uuid";
import multer from "multer";
import path from "path";
import fs from "fs";

const router: IRouter = Router();

const uploadDir = path.join(PROJECT_ROOT, "uploads", "profiles");
fs.mkdirSync(uploadDir, { recursive: true });
const storage = multer.diskStorage({
  destination: uploadDir,
  filename: (_req, file, cb) =>
    cb(null, `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9.]/g, "_")}`),
});
const upload = multer({ storage, limits: { fileSize: 5 * 1024 * 1024 } });

// Banner uses the same storage + 5 MB limit as the profile photo, with an
// image-only filter so the cover box never receives a non-image file.
const bannerUpload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(String(file.originalname || "")).toLowerCase();
    const okExt = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"].includes(ext);
    const okMime = String(file.mimetype || "").startsWith("image/");
    if (!okExt || !okMime) {
      cb(new Error("Only image files (JPG, PNG, WebP, GIF or AVIF) are allowed for the banner"));
      return;
    }
    cb(null, true);
  },
});

function runBannerUpload(req: Request, res: Response, next: () => void): void {
  bannerUpload.single("banner")(req, res, (err: unknown) => {
    if (err) {
      const msg = err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE"
        ? "Banner image is larger than 5 MB"
        : err instanceof Error && err.message.startsWith("Only image files")
          ? err.message
          : "Banner upload rejected";
      res.status(400).json({ success: false, message: msg });
      return;
    }
    next();
  });
}

async function removeStoredBanner(url: string | null | undefined): Promise<void> {
  if (!url) return;
  try {
    if (url.startsWith("/uploads/profiles/")) {
      await fs.promises.unlink(path.join(uploadDir, path.basename(url)));
    } else {
      await deleteFromSupabase(url);
    }
  } catch { /* best-effort cleanup only */ }
}

const RESUME_DIR = path.join(PROJECT_ROOT, "uploads", "resumes");
fs.mkdirSync(RESUME_DIR, { recursive: true });
const resumeStorage = multer.diskStorage({
  destination: RESUME_DIR,
  filename: (_req, file, cb) =>
    cb(null, `${Date.now()}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`),
});
const resumeUpload = multer({
  storage: resumeStorage,
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(String(file.originalname || "")).toLowerCase();
    const ok = [".pdf", ".doc", ".docx", ".odt", ".rtf", ".txt", ".jpg", ".jpeg", ".png"].includes(ext);
    if (!ok) {
      cb(new Error("Only PDF, Word, text or image resumes are allowed"));
      return;
    }
    cb(null, true);
  },
});

router.get("/users/search", optionalAuth, async (req, res): Promise<void> => {
  const { q: rawQ, city, page: rawPage = "1", limit: rawLimit = "20" } = req.query as Record<string, string>;
  const page = Math.max(1, parseInt(rawPage) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(rawLimit) || 20));
  const skip = (page - 1) * limit;
  // Instagram-style people search: name, @handle (first_last) or GG ID
  // (G&G-XXXXXXXX, GG-XXXXXXXX, or just the hex part).
  const q = String(rawQ || "").trim().replace(/^@+/, "").slice(0, 80);
  const escLike = (v: string) => v.replace(/[\\%_]/g, "\\$&");
  const like = `%${escLike(q)}%`;
  const handleQ = q.toLowerCase().replace(/\s+/g, "_");
  const ggQ = q.toUpperCase().replace(/^(G&G|GG)[-\s]?/, "").replace(/[^A-F0-9]/g, "");

  const conditions = [eq(usersTable.isActive, true)];
  if (q) {
    const matches = [
      ilike(usersTable.firstName, like),
      ilike(usersTable.lastName, like),
      ilike(sql<string>`(${usersTable.firstName} || ' ' || ${usersTable.lastName})`, like),
      ilike(sql<string>`lower(regexp_replace(${usersTable.firstName}, '[^a-zA-Z0-9]', '', 'g') || '_' || regexp_replace(${usersTable.lastName}, '[^a-zA-Z0-9]', '', 'g'))`, `%${escLike(handleQ)}%`),
      ilike(usersTable.bio, like),
      ilike(usersTable.tagline, like),
    ];
    if (ggQ.length >= 3) {
      matches.push(ilike(sql<string>`replace(${usersTable.id}::text, '-', '')`, `${escLike(ggQ)}%`));
    }
    conditions.push(or(...matches)!);
  }
  if (city) conditions.push(ilike(usersTable.city, `%${escLike(String(city))}%`));

  const rows = await db
    .select({
      id: usersTable.id,
      firstName: usersTable.firstName,
      lastName: usersTable.lastName,
      profilePhoto: usersTable.profilePhoto,
      bannerPhoto: usersTable.bannerPhoto,
      city: usersTable.city,
      tagline: usersTable.tagline,
      kycVerified: usersTable.kycVerified,
      skillsOffered: usersTable.skillsOffered,
      skillsNeeded: usersTable.skillsNeeded,
      reputationScore: usersTable.reputationScore,
    })
    .from(usersTable)
    .where(and(...conditions))
    .orderBy(desc(usersTable.reputationScore))
    .limit(limit)
    .offset(skip);

  const ids = rows.map((u) => u.id);
  const proIds = new Set<string>();
  const followingIds = new Set<string>();
  if (ids.length) {
    try {
      const pros = await db
        .select({ userId: gritscoreEntitlementsTable.userId })
        .from(gritscoreEntitlementsTable)
        .where(and(
          inArray(gritscoreEntitlementsTable.userId, ids),
          eq(gritscoreEntitlementsTable.kind, "GRITSCORE_PRO"),
          eq(gritscoreEntitlementsTable.status, "ACTIVE"),
          gt(gritscoreEntitlementsTable.expiresAt, new Date()),
        ));
      for (const r of pros) proIds.add(r.userId);
    } catch { /* Pro badge is decorative; never fail people search for it */ }
    if (req.user?.id) {
      const follows = await db
        .select({ followingId: communityFollowsTable.followingId })
        .from(communityFollowsTable)
        .where(and(eq(communityFollowsTable.followerId, req.user.id), inArray(communityFollowsTable.followingId, ids)));
      for (const f of follows) followingIds.add(f.followingId);
    }
  }

  const users = rows.map((u) => ({
    ...u,
    handle: "@" + String(u.firstName || "hustler").toLowerCase().replace(/[^a-z0-9]/g, "") +
      (u.lastName ? "_" + String(u.lastName).toLowerCase().replace(/[^a-z0-9]/g, "") : ""),
    ggId: "G&G-" + u.id.replace(/-/g, "").slice(0, 8).toUpperCase(),
    isPro: proIds.has(u.id),
    following: followingIds.has(u.id),
    isSelf: !!req.user?.id && req.user.id === u.id,
  }));

  res.json({ success: true, data: { users, page } });
});

router.get("/users/me/notifications", authenticate, async (req, res): Promise<void> => {
  const notifications = await db
    .select()
    .from(notificationsTable)
    .where(eq(notificationsTable.userId, req.user!.id))
    .orderBy(desc(notificationsTable.createdAt))
    .limit(50);

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  res.json({ success: true, data: { notifications: notifications.map(cleanNotificationRow), unreadCount } });
});

router.put("/users/me/notifications/all/read", authenticate, async (req, res): Promise<void> => {
  await db
    .update(notificationsTable)
    .set({ isRead: true })
    .where(eq(notificationsTable.userId, req.user!.id));
  res.json({ success: true, message: "All notifications marked as read" });
});

router.put("/users/me/notifications/:id/read", authenticate, async (req, res): Promise<void> => {
  await db
    .update(notificationsTable)
    .set({ isRead: true })
    .where(eq(notificationsTable.id, String(req.params.id)));
  res.json({ success: true, message: "Notification marked as read" });
});

router.get("/users/me/wallet", authenticate, async (req: Request, res: Response): Promise<void> => {
  const [wallet] = await db.select().from(freelanceWalletsTable).where(eq(freelanceWalletsTable.userId, req.user!.id));
  const recentTransactions = await db
    .select()
    .from(transactionsTable)
    .where(eq(transactionsTable.userId, req.user!.id))
    .orderBy(desc(transactionsTable.createdAt))
    .limit(200);
  const recentWithdrawals = await db
    .select()
    .from(withdrawalRequestsTable)
    .where(eq(withdrawalRequestsTable.userId, req.user!.id))
    .orderBy(desc(withdrawalRequestsTable.createdAt))
    .limit(10);
  const [kycRow] = await db
    .select({ kycVerified: usersTable.kycVerified })
    .from(usersTable)
    .where(eq(usersTable.id, req.user!.id))
    .limit(1);
  res.json({
    success: true,
    data: {
      wallet,
      recentTransactions,
      recentWithdrawals,
      withdrawFeePct: WITHDRAW_FEE_PCT,
      kycVerified: !!kycRow?.kycVerified,
    },
  });
});

router.get("/users/me/wallet/statement.pdf", authenticate, async (req: Request, res: Response): Promise<void> => {
  try {
    const [me] = await db
      .select({ firstName: usersTable.firstName, lastName: usersTable.lastName, email: usersTable.email })
      .from(usersTable)
      .where(eq(usersTable.id, req.user!.id))
      .limit(1);
    const conds = [eq(transactionsTable.userId, req.user!.id)];
    const from = req.query.from ? new Date(String(req.query.from) + "T00:00:00") : null;
    const to = req.query.to ? new Date(String(req.query.to) + "T23:59:59.999") : null;
    if (from && !isNaN(from.getTime())) conds.push(gte(transactionsTable.createdAt, from));
    if (to && !isNaN(to.getTime())) conds.push(lte(transactionsTable.createdAt, to));
    const sort = String(req.query.sort || "newest");
    const order = sort === "oldest" ? asc(transactionsTable.createdAt)
      : sort === "amount-desc" ? desc(transactionsTable.amount)
      : sort === "amount-asc" ? asc(transactionsTable.amount)
      : desc(transactionsTable.createdAt);
    let txns = await db.select().from(transactionsTable)
      .where(and(...conds)).orderBy(order).limit(500);
    const flow = String(req.query.flow || "all");
    if (flow === "credits") txns = txns.filter((t) => !isDebitType(t.type));
    if (flow === "debits") txns = txns.filter((t) => isDebitType(t.type));
    const pdf = await generateWalletStatementPdf({
      name: [me?.firstName, me?.lastName].filter(Boolean).join(" "),
      email: me?.email || "",
      generatedAt: new Date(),
      transactions: txns.map((t) => ({
        createdAt: t.createdAt,
        description: t.description,
        type: t.type,
        status: t.status,
        amount: Number(t.amount || 0),
      })),
    });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", 'attachment; filename="grit-gigs-statement.pdf"');
    res.setHeader("Cache-Control", "private, no-store");
    res.send(pdf);
  } catch (err) {
    logger.error({ err }, "[wallet] statement pdf failed");
    res.status(500).json({ success: false, message: "Could not generate statement" });
  }
});

router.get("/users/me/wallet/transactions/:id/receipt.pdf", authenticate, async (req: Request, res: Response): Promise<void> => {
  try {
    const [txn] = await db.select().from(transactionsTable)
      .where(and(eq(transactionsTable.id, String(req.params.id)), eq(transactionsTable.userId, req.user!.id)))
      .limit(1);
    if (!txn) { res.status(404).json({ success: false, message: "Transaction not found" }); return; }
    const [me] = await db
      .select({ firstName: usersTable.firstName, lastName: usersTable.lastName, email: usersTable.email })
      .from(usersTable).where(eq(usersTable.id, req.user!.id)).limit(1);
    const pdf = await generateTransactionReceiptPdf({
      name: [me?.firstName, me?.lastName].filter(Boolean).join(" "),
      email: me?.email || "",
      generatedAt: new Date(),
      transactions: [],
      transaction: { id: txn.id, createdAt: txn.createdAt, description: txn.description, type: txn.type, status: txn.status, amount: Number(txn.amount || 0) },
    });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", 'attachment; filename="grit-gigs-receipt.pdf"');
    res.setHeader("Cache-Control", "private, no-store");
    res.send(pdf);
  } catch (err) {
    logger.error({ err }, "[wallet] receipt pdf failed");
    res.status(500).json({ success: false, message: "Could not generate receipt" });
  }
});

router.post("/users/me/change-mobile", authenticate, async (req: Request, res: Response): Promise<void> => {
  const { newMobile, password } = req.body || {};
  if (!newMobile || !/^[6-9]\d{9}$/.test(String(newMobile).trim())) {
    res.status(400).json({ success: false, message: "Enter a valid 10-digit Indian mobile number." });
    return;
  }
  if (!password) {
    res.status(400).json({ success: false, message: "Password is required to change your mobile number." });
    return;
  }
  const meRow = await db.select().from(usersTable).where(eq(usersTable.id, req.user!.id)).limit(1);
  if (meRow.length === 0 || !meRow[0].passwordHash) {
    res.status(401).json({ success: false, message: "Incorrect password." }); return;
  }
  const ok = await bcrypt.compare(password, meRow[0].passwordHash);
  if (!ok) { res.status(401).json({ success: false, message: "Incorrect password." }); return; }
  const dup = await db.select().from(usersTable).where(eq(usersTable.mobile, newMobile.trim())).limit(1);
  if (dup.length > 0) { res.status(409).json({ success: false, message: "That mobile number is already registered." }); return; }
  await db.update(usersTable).set({ mobile: newMobile.trim() }).where(eq(usersTable.id, req.user!.id));
  res.json({ success: true, message: "Mobile number updated." });
});

router.post("/users/me/change-email", authenticate, async (req: Request, res: Response): Promise<void> => {
  const { newEmail, password } = req.body || {};
  if (!newEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(newEmail).trim())) {
    res.status(400).json({ success: false, message: "Enter a valid email address." });
    return;
  }
  if (!password) {
    res.status(400).json({ success: false, message: "Password is required to change your email address." });
    return;
  }
  const meRow = await db.select().from(usersTable).where(eq(usersTable.id, req.user!.id)).limit(1);
  if (meRow.length === 0 || !meRow[0].passwordHash) {
    res.status(401).json({ success: false, message: "Incorrect password." }); return;
  }
  const ok = await bcrypt.compare(password, meRow[0].passwordHash);
  if (!ok) { res.status(401).json({ success: false, message: "Incorrect password." }); return; }
  const normalizedEmail = String(newEmail).trim().toLowerCase();
  if (normalizedEmail === String(meRow[0].email ?? "").trim().toLowerCase()) {
    res.json({ success: true, message: "Email address updated.", emailVerified: meRow[0].emailVerified }); return;
  }
  const dup = await db.select({ id: usersTable.id }).from(usersTable)
    .where(sql`lower(${usersTable.email}) = ${normalizedEmail}`).limit(1);
  if (dup.length > 0) { res.status(409).json({ success: false, message: "That email is already registered." }); return; }
  // New address is unproven: reset verification and send the same
  // verify-purpose token flow as /auth/send-verification.
  await db.update(usersTable).set({ email: normalizedEmail, emailVerified: false }).where(eq(usersTable.id, req.user!.id));
  const token = `verify:${uuidv4()}`;
  await db.insert(passwordResetsTable).values({
    userId: req.user!.id, token, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) });
  sendEmailVerificationEmail(normalizedEmail, token);
  res.json({ success: true, message: "Email address updated. Please verify your new email address.", emailVerified: false });
});

router.post("/users/me/wallet/withdraw", authenticate, async (req: Request, res: Response): Promise<void> => {
  const amount = parseWithdrawAmount(req.body?.amount);
  const upiId = String(req.body?.upiId ?? "").trim();
  const idem = normalizeIdempotencyKey(req.body?.idempotencyKey);
  if (amount === null) {
    res.status(400).json({ success: false, message: "Enter a whole rupee amount (minimum ₹100)" });
    return;
  }
  if (!isValidUpiId(upiId)) {
    res.status(400).json({ success: false, message: "Provide a valid UPI ID" });
    return;
  }
  const [wallet] = await db.select().from(freelanceWalletsTable).where(eq(freelanceWalletsTable.userId, req.user!.id));
  if (!wallet) {
    res.status(400).json({ success: false, message: "No wallet found. Please add funds to your wallet first." });
    return;
  }
  const [kycUser] = await db.select({ kycVerified: usersTable.kycVerified }).from(usersTable).where(eq(usersTable.id, req.user!.id)).limit(1);
  if (!kycUser?.kycVerified) {
    res.status(400).json({ success: false, message: "Complete KYC verification before withdrawing. Submit a government ID from your profile." });
    return;
  }
  const { feePct, commission, netAmount } = calcWithdrawFee(amount);
  if (idem) {
    const dup: any = await db.execute(sql`SELECT id FROM withdrawal_requests WHERE user_id = ${req.user!.id} AND idempotency_key = ${idem}`);
    if (dup.rows?.length) {
      res.json({ success: true, message: "Withdrawal request already submitted.", data: { amount, feePct, commission, netAmount, status: "PENDING", duplicate: true } });
      return;
    }
  }
  const withdrawableBalance = Number(wallet.balance) - Number(wallet.bonusBalance || 0);
  if (withdrawableBalance < amount) {
    res.status(400).json({ success: false, message: "Insufficient withdrawable balance. Referral bonuses can only be used on the platform." });
    return;
  }


  try {
    await db.transaction(async (tx) => {
      const kycRows: any = await tx.execute(sql`SELECT kyc_verified FROM users WHERE id = ${req.user!.id} FOR UPDATE`);
      if (!kycRows.rows?.[0]?.kyc_verified) throw new Error("KYC_REQUIRED");
      if (idem) {
        const dup: any = await tx.execute(sql`SELECT id FROM withdrawal_requests WHERE user_id = ${req.user!.id} AND idempotency_key = ${idem}`);
        if (dup.rows?.length) throw new Error("DUPLICATE_REQUEST");
      }
      const deductResult = await tx.execute(
        sql`UPDATE ${freelanceWalletsTable} SET balance = balance - ${amount}, total_withdrawn = COALESCE(total_withdrawn, 0) + ${amount}, updated_at = NOW() WHERE id = ${wallet.id} AND balance - COALESCE(bonus_balance, 0) >= ${amount}`
      );
      if (deductResult.rowCount === 0) throw new Error("Insufficient balance");

      await tx.execute(sql`INSERT INTO withdrawal_requests (wallet_id, user_id, amount, upi_id, idempotency_key) VALUES (${wallet.id}, ${req.user!.id}, ${amount}, ${upiId}, ${idem})`);

      await tx.insert(transactionsTable).values({
        userId: req.user!.id,
        type: "WITHDRAWAL",
        amount,
        description: `Withdrawal request to ${upiId} · no withdrawal fee`,
        status: "COMPLETED",
        paymentMethod: "UPI",
      });
    });

    await db.insert(notificationsTable).values({
      userId: req.user!.id,
      type: "WITHDRAWAL_REQUESTED",
      title: "Withdrawal request submitted",
      message: `Your withdrawal request for ₹${amount} has been submitted. You will receive the full ₹${netAmount} — no withdrawal fee.`,
      linkUrl: "/wallet",
    });

    res.json({
      success: true,
      message: `Withdrawal request for ₹${amount} submitted. You will receive the full ₹${netAmount} — no withdrawal fee.`,
      data: { amount, feePct, commission, netAmount, status: "PENDING" },
    });
  } catch (e) {
    if (e instanceof Error && e.message === "DUPLICATE_REQUEST") {
      res.json({ success: true, message: "Withdrawal request already submitted.", data: { amount, feePct, commission, netAmount, status: "PENDING", duplicate: true } });
    } else if (e instanceof Error && e.message === "KYC_REQUIRED") {
      res.status(400).json({ success: false, message: "Complete KYC verification before withdrawing. Submit a government ID from your profile." });
    } else if (e instanceof Error && e.message === "Insufficient balance") {
      res.status(400).json({ success: false, message: "Insufficient balance" });
    } else {
      res.status(500).json({ success: false, message: "Withdrawal failed. Please try again." });
    }
  }
});

router.post(
  "/users/me/photo",
  authenticate,
  upload.single("photo"),
  async (req, res): Promise<void> => {
    try {
      if (!req.file) {
        res.status(400).json({ success: false, message: "No photo uploaded" });
        return;
      }

      const supabaseUrl = await uploadToSupabase(fs.readFileSync(req.file.path), req.file.originalname, "profiles");
      const photoUrl = supabaseUrl || `/uploads/profiles/${req.file.filename}`;
      await db
        .update(usersTable)
        .set({ profilePhoto: photoUrl })
        .where(eq(usersTable.id, req.user!.id));

      try { req.app?.get("io")?.emit("profile:updated", { userId: req.user!.id }); } catch {}

      res.json({ success: true, data: { profilePhoto: photoUrl } });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error({ err, url: req.url, method: req.method }, "Profile photo upload error: " + msg);
      res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
    }
  },
);

router.post(
  "/users/me/banner",
  authenticate,
  runBannerUpload,
  async (req, res): Promise<void> => {
    try {
      if (!req.file) {
        res.status(400).json({ success: false, message: "No banner image uploaded" });
        return;
      }
      const [before] = await db
        .select({ bannerPhoto: usersTable.bannerPhoto })
        .from(usersTable)
        .where(eq(usersTable.id, req.user!.id))
        .limit(1);
      const supabaseUrl = await uploadToSupabase(
        fs.readFileSync(req.file.path),
        req.file.originalname,
        "banners",
        false,
        req.file.mimetype,
      );
      const bannerPhoto = supabaseUrl || `/uploads/profiles/${req.file.filename}`;
      await db
        .update(usersTable)
        .set({ bannerPhoto, updatedAt: new Date() })
        .where(eq(usersTable.id, req.user!.id));
      if (before?.bannerPhoto && before.bannerPhoto !== bannerPhoto) {
        void removeStoredBanner(before.bannerPhoto);
      }
      try { req.app?.get("io")?.emit("profile:updated", { userId: req.user!.id }); } catch {}
      res.json({ success: true, data: { bannerPhoto } });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error({ err, url: req.url, method: req.method }, "Banner upload error: " + msg);
      res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
    }
  },
);

router.delete("/users/me/banner", authenticate, async (req, res): Promise<void> => {
  try {
    const [before] = await db
      .select({ bannerPhoto: usersTable.bannerPhoto })
      .from(usersTable)
      .where(eq(usersTable.id, req.user!.id))
      .limit(1);
    await db
      .update(usersTable)
      .set({ bannerPhoto: null, updatedAt: new Date() })
      .where(eq(usersTable.id, req.user!.id));
    void removeStoredBanner(before?.bannerPhoto);
    try { req.app?.get("io")?.emit("profile:updated", { userId: req.user!.id }); } catch {}
    res.json({ success: true, data: { bannerPhoto: null } });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error({ err, url: req.url, method: req.method }, "Banner remove error: " + msg);
    res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
  }
});

router.post(
  "/users/me/resume",
  authenticate,
  resumeUpload.single("resume"),
  async (req, res): Promise<void> => {
    try {
      if (!req.file) {
        res.status(400).json({ success: false, message: "No resume file uploaded" });
        return;
      }
      // Resumes are sensitive: local disk only, never the public bucket.
      const resumeUrl = `/uploads/resumes/${req.file.filename}`;
      const resumeName = String(req.file.originalname).slice(0, 255);
      await db
        .update(usersTable)
        .set({ resumeUrl, resumeName, updatedAt: new Date() })
        .where(eq(usersTable.id, req.user!.id));
      try { req.app?.get("io")?.emit("profile:updated", { userId: req.user!.id }); } catch {}
      res.json({ success: true, data: { resumeUrl: signedSensitiveUrl(resumeUrl), resumeName } });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error({ err, url: req.url, method: req.method }, "Resume upload error: " + msg);
      res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
    }
  },
);

router.put("/users/me/resume", authenticate, async (req, res): Promise<void> => {
  try {
    const raw = req.body?.resumeUrl;
    if (raw === null || raw === "" || req.body?.remove === true || req.body?.remove === "true") {
      await db
        .update(usersTable)
        .set({ resumeUrl: null, resumeName: null, updatedAt: new Date() })
        .where(eq(usersTable.id, req.user!.id));
      try { req.app?.get("io")?.emit("profile:updated", { userId: req.user!.id }); } catch {}
      res.json({ success: true, data: { resumeUrl: null, resumeName: null } });
      return;
    }
    const url = String(raw).trim();
    if (!/^https?:\/\//i.test(url)) {
      res.status(400).json({ success: false, message: "Resume link must start with http:// or https://" });
      return;
    }
    const resumeName = req.body?.resumeName ? String(req.body.resumeName).slice(0, 255) : null;
    await db
      .update(usersTable)
      .set({ resumeUrl: url.slice(0, 1000), resumeName, updatedAt: new Date() })
      .where(eq(usersTable.id, req.user!.id));
    try { req.app?.get("io")?.emit("profile:updated", { userId: req.user!.id }); } catch {}
    res.json({ success: true, data: { resumeUrl: url, resumeName } });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error({ err, url: req.url, method: req.method }, "Resume link save error: " + msg);
    res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
  }
});

router.put("/users/me/availability", authenticate, async (req, res): Promise<void> => {
  const { isAvailable } = req.body;
  await db.update(usersTable).set({ isAvailable: !!isAvailable }).where(eq(usersTable.id, req.user!.id));
  try { req.app?.get("io")?.emit("profile:updated", { userId: req.user!.id }); } catch {}
  res.json({ success: true, data: { isAvailable: !!isAvailable } });
});

router.put("/users/me", authenticate, async (req, res): Promise<void> => {
  try {
    const { firstName, lastName, bio, tagline, city, country, phone, hourlyRate, languages, skillsOffered, skillsNeeded, portfolioLinks, socialLinks, sampleWorks, seekingTo } = req.body;

    const ADMIN_UUID = 'b5ad53bd-6c50-490b-8c3a-d77200f99383';
    if (req.user?.id !== ADMIN_UUID) {
      const fullName = ((firstName || '') + ' ' + (lastName || '')).trim().toLowerCase();
      if (fullName === 'grit&gigs admin' || fullName.indexOf('grit&gigs admin') !== -1) {
        res.status(400).json({ success: false, message: "This name is reserved for the platform administrator. Please choose a different name." });
        return;
      }
    }

    const updates: Partial<typeof usersTable.$inferInsert> = {};
    if (firstName !== undefined) updates.firstName = firstName;
    if (lastName !== undefined) updates.lastName = lastName;
    if (bio !== undefined) updates.bio = bio;
    if (tagline !== undefined) updates.tagline = tagline;
    if (city !== undefined) updates.city = city;
    if (country !== undefined) updates.country = country;
    if (hourlyRate !== undefined) {
      const hr = Number(hourlyRate);
      if (Number.isNaN(hr)) {
        res.status(400).json({ success: false, message: "Invalid hourly rate" });
        return;
      }
      updates.hourlyRate = hr;
    }
    if (languages !== undefined) updates.languages = Array.isArray(languages) ? languages : [languages];
    if (skillsOffered !== undefined) updates.skillsOffered = Array.isArray(skillsOffered) ? skillsOffered : [skillsOffered];
    if (skillsNeeded !== undefined) updates.skillsNeeded = Array.isArray(skillsNeeded) ? skillsNeeded : [skillsNeeded];
    if (portfolioLinks !== undefined) {
      const plan = await getActivePlanForUser(req.user!.id);
      const arr = Array.isArray(portfolioLinks) ? portfolioLinks : [portfolioLinks];
      if (plan.portfolioSlots !== -1 && arr.length > plan.portfolioSlots) {
        res.status(403).json({
          success: false,
          message: `Your ${plan.name} plan allows max ${plan.portfolioSlots} portfolio link${plan.portfolioSlots === 1 ? '' : 's'}. Upgrade your plan to add more.`,
          _planLimitExceeded: true,
        });
        return;
      }
      updates.portfolioLinks = arr;
    }
    if (socialLinks !== undefined) updates.socialLinks = socialLinks;
    if (phone !== undefined && String(phone).trim()) {
      const [me] = await db
        .select({ phone: usersTable.phone })
        .from(usersTable)
        .where(eq(usersTable.id, req.user!.id))
        .limit(1);
      if (me?.phone) {
        res.status(409).json({
          success: false,
          message: "Phone number is already set. Change it from Settings → Phone number.",
        });
        return;
      }
      const clean = String(phone).replace(/\D/g, "");
      if (clean.length < 8 || clean.length > 15) {
        res.status(400).json({ success: false, message: "Enter a valid phone number (8-15 digits)." });
        return;
      }
      const clash = await db
        .select({ id: usersTable.id })
        .from(usersTable)
        .where(eq(usersTable.phone, String(phone).trim()))
        .limit(1);
      if (clash.length) {
        res.status(409).json({ success: false, message: "This phone number is already registered with another account." });
        return;
      }
      updates.phone = String(phone).trim();
    }
    if (seekingTo !== undefined && ["freelancer", "client", "both"].includes(seekingTo)) updates.seekingTo = seekingTo;
    if (sampleWorks !== undefined) {
      const arr = Array.isArray(sampleWorks) ? sampleWorks : [];
      updates.sampleWorks = arr
        .filter((w: any) => w && typeof w === "object")
        .slice(0, 12)
        .map((w: any) => ({
          title: String(w.title || "").slice(0, 200),
          description: String(w.description || "").slice(0, 1000),
          url: String(w.url || "").slice(0, 500),
          image: String(w.image || "").slice(0, 500),
        }));
    }
    const [updated] = await db
      .update(usersTable)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(usersTable.id, req.user!.id))
      .returning({
        id: usersTable.id,
        firstName: usersTable.firstName,
        lastName: usersTable.lastName,
        bio: usersTable.bio,
        tagline: usersTable.tagline,
        city: usersTable.city,
        country: usersTable.country,
        phone: usersTable.phone,
        hourlyRate: usersTable.hourlyRate,
        languages: usersTable.languages,
        skillsOffered: usersTable.skillsOffered,
        skillsNeeded: usersTable.skillsNeeded,
        portfolioLinks: usersTable.portfolioLinks,
        sampleWorks: usersTable.sampleWorks,
        socialLinks: usersTable.socialLinks,
        seekingTo: usersTable.seekingTo,
        profilePhoto: usersTable.profilePhoto,
        bannerPhoto: usersTable.bannerPhoto,
        resumeUrl: usersTable.resumeUrl,
        resumeName: usersTable.resumeName,
        onboardingComplete: usersTable.onboardingComplete,
      });

    try { req.app?.get("io")?.emit("profile:updated", { userId: req.user!.id }); } catch {}

    res.json({ success: true, data: { user: withSignedFile(updated, "resumeUrl") }, message: "Profile updated" });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error({ err, url: req.url, method: req.method }, "Profile update error: " + msg);
    if (msg.includes("users_phone_key")) {
      res.status(409).json({ success: false, message: "This phone number is already registered with another account. Please use a different number." });
      return;
    }
    res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
  }
});

// -- GET /users/me/notifications/stream -- SSE real-time notifications
// IMPORTANT: this must be registered BEFORE /users/:id to avoid "me" being treated as an id
router.get('/users/me/notifications/stream', async (req, res): Promise<void> => {
  const token = req.query.token as string;
  if (!token) { res.status(401).end(); return; }
  // Verify token manually (same as authenticate middleware)
  let userId: string | null = null;
  try {
    const { verifyAccessToken } = await import('../lib/auth');
    const payload = verifyAccessToken(token);
    userId = payload.userId || null;
  } catch (e) { res.status(401).end(); return; }
  if (!userId) { res.status(401).end(); return; }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  let lastSeen = new Date();
  // Send keep-alive heartbeat every 20s, check for new notifications
  const interval = setInterval(async () => {
    if (res.writableEnded) { clearInterval(interval); return; }
    try {
      const newNotifs = await db
        .select()
        .from(notificationsTable)
        .where(and(eq(notificationsTable.userId, userId!), gt(notificationsTable.createdAt, lastSeen)))
        .orderBy(desc(notificationsTable.createdAt))
        .limit(5);
      lastSeen = new Date();
      for (const n of newNotifs) {
        if (res.writableEnded) { clearInterval(interval); break; }
        res.write(`event: notification\ndata: ${JSON.stringify({ title: n.title, message: n.message })}\n\n`);
      }
      if (!res.writableEnded) res.write(': heartbeat\n\n');
    } catch (e) { /* DB error — keep alive */ }
  }, 20000);

  req.on('close', () => { clearInterval(interval); res.end(); });
});

// GET /users/by-ggid/:ggid — look up user by platform ID (G&G-XXXXXXXX or just XXXXXXXX)
router.get("/users/by-ggid/:ggid", optionalAuth, async (req, res): Promise<void> => {
  try {
    let raw = req.params.ggid as string;
    // Strip "G&G-" prefix if present
    const prefix = raw.toUpperCase().startsWith("G&G-") ? raw.slice(4) : raw;
    // The ggId is first 8 hex chars of the UUID (uppercased, no dashes)
    if (!/^[0-9A-Fa-f]{8}$/.test(prefix)) {
      res.status(400).json({ success: false, message: "Invalid ggId format. Use G&G-XXXXXXXX or just XXXXXXXX" }); return;
    }
    const hexLower = prefix.toLowerCase();
    // Find users whose UUID starts with those 8 hex chars
    const users = await db
      .select({ id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, profilePhoto: usersTable.profilePhoto, bannerPhoto: usersTable.bannerPhoto })
      .from(usersTable)
      .where(sql`LOWER(REPLACE(id::text, '-', '')) LIKE ${hexLower + '%'}`)
      .limit(5);

    if (!users.length) { res.status(404).json({ success: false, message: "No user found with that ggId" }); return; }
    res.json({ success: true, data: { users } });
  } catch (err) {
    console.error("GET /users/by-ggid error:", err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// -- GET /users/:id -- public profile (must come AFTER all /users/me/* routes)
router.get("/users/:id", optionalAuth, async (req, res): Promise<void> => {
  try {
    const [user] = await db
      .select({
        id: usersTable.id,
        firstName: usersTable.firstName,
        lastName: usersTable.lastName,
        profilePhoto: usersTable.profilePhoto,
        bannerPhoto: usersTable.bannerPhoto,
        bio: usersTable.bio,
        tagline: usersTable.tagline,
        city: usersTable.city,
        country: usersTable.country,
        skillsOffered: usersTable.skillsOffered,
        skillsNeeded: usersTable.skillsNeeded,
        languages: usersTable.languages,
        isAvailable: usersTable.isAvailable,
        hourlyRate: usersTable.hourlyRate,
        portfolioLinks: usersTable.portfolioLinks,
        sampleWorks: usersTable.sampleWorks,
        socialLinks: usersTable.socialLinks,
        seekingTo: usersTable.seekingTo,
        resumeUrl: usersTable.resumeUrl,
        resumeName: usersTable.resumeName,
        onboardingComplete: usersTable.onboardingComplete,
        reputationScore: usersTable.reputationScore,
        emailVerified: usersTable.emailVerified,
        kycVerified: usersTable.kycVerified,
        isActive: usersTable.isActive,
        createdAt: usersTable.createdAt,
        email: usersTable.email,
        phone: usersTable.phone,
      })
      .from(usersTable)
      .where(eq(usersTable.id, String(req.params.id)));

    if (!user) {
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }

    // The gig marketplace is retired — active gig listings are hidden from
    // profiles. The response key stays so older clients render an empty grid.
    const gigsWithPrice: any[] = [];

    // Project listings are retired — completed projects are hidden too.
    const completedProjects: any[] = [];

    // Review summary — fetch reviews from both tables
    const allReviews: { id: string; reviewerId: string; rating: number; reviewText: string | null; createdAt: Date; type: string }[] = [];

    // Regular reviews (buyer → seller)
    try {
      const rows = await db.select({
        id: reviewsTable.id,
        reviewerId: reviewsTable.reviewerId,
        rating: reviewsTable.rating,
        reviewText: reviewsTable.reviewText,
        createdAt: reviewsTable.createdAt,
      }).from(reviewsTable).where(eq(reviewsTable.revieweeId, user.id));
      for (const r of rows) {
        allReviews.push({ ...r, type: 'service' });
      }
    } catch (e) {
      console.error('reviews query error:', e);
    }

    // Client reviews (seller → buyer)
    try {
      const rows = await db.select({
        id: clientReviewsTable.id,
        reviewerId: clientReviewsTable.reviewerId,
        rating: clientReviewsTable.rating,
        reviewText: clientReviewsTable.reviewText,
        createdAt: clientReviewsTable.createdAt,
      }).from(clientReviewsTable).where(eq(clientReviewsTable.revieweeId, user.id));
      for (const r of rows) {
        allReviews.push({ ...r, type: 'client' });
      }
    } catch (e) {
      console.error('client_reviews query error:', e);
    }

    // Barter exchange reviews
    try {
      const barterRows = await pool.query(
        `SELECT id, reviewer_id, rating, comment, created_at FROM barter_reviews WHERE reviewee_id = $1`,
        [user.id]
      );
      for (const r of barterRows.rows) {
        allReviews.push({
          id: r.id,
          reviewerId: r.reviewer_id,
          rating: r.rating,
          reviewText: r.comment,
          createdAt: r.created_at,
          type: 'barter',
        });
      }
    } catch (e) {
      // barter_reviews table may not exist on older deployments
    }

    // Project reviews
    try {
      const projRows = await pool.query(
        `SELECT id, reviewer_id, rating, comment, created_at FROM project_reviews WHERE reviewee_id = $1`,
        [user.id]
      );
      for (const r of projRows.rows) {
        allReviews.push({
          id: r.id,
          reviewerId: r.reviewer_id,
          rating: r.rating,
          reviewText: r.comment,
          createdAt: r.created_at,
          type: 'project',
        });
      }
    } catch (e) {
      // project_reviews table may not exist on older deployments
    }

    // Community gig order reviews (feed gigs/barters/projects)
    try {
      const comRows = await pool.query(
        `SELECT id, reviewer_id, rating, review, created_at FROM community_order_reviews WHERE reviewee_id = $1`,
        [user.id]
      );
      for (const r of comRows.rows) {
        allReviews.push({
          id: r.id,
          reviewerId: r.reviewer_id,
          rating: r.rating,
          reviewText: r.review,
          createdAt: r.created_at,
          type: 'community',
        });
      }
    } catch (e) {
      // community_order_reviews table may not exist on older deployments
    }

    const avgRating = allReviews.length ? allReviews.reduce((s, r) => s + r.rating, 0) / allReviews.length : null;
    // Fetch reviews with reviewer info
    let reviews: any[] = [];
    if (allReviews.length) {
      const reviewerIds = [...new Set(allReviews.map(r => r.reviewerId))];
      try {
        const reviewers = await db.select({
          id: usersTable.id,
          firstName: usersTable.firstName,
          lastName: usersTable.lastName,
          profilePhoto: usersTable.profilePhoto,
        }).from(usersTable).where(inArray(usersTable.id, reviewerIds));
        const reviewerMap: Record<string, any> = {};
        for (const r of reviewers) {
          reviewerMap[r.id] = { firstName: r.firstName, lastName: r.lastName, profilePhoto: r.profilePhoto };
        }
        allReviews.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        for (const r of allReviews) {
          reviews.push({
            id: r.id,
            rating: r.rating,
            reviewText: r.reviewText,
            createdAt: r.createdAt,
            type: r.type,
            fromUser: reviewerMap[r.reviewerId] || null,
            reviewerId: r.reviewerId,
          });
        }
      } catch (e) {
        console.error('reviewer query error:', e);
      }
    }

    // Plan badge
    const sub = await getOrCreateSubscription(user.id);
    const plan = getPlan(sub.planId);

    // Hide contact info from non-admin viewers
    const viewerIsAdmin = req.user?.role === "ADMIN";
    const viewerIsOwner = req.user?.id === user.id;
    const showContact = viewerIsAdmin || viewerIsOwner;
    const profileUser: Record<string, unknown> = {
      ...user,
      // Resume is shown on the public profile by design, but only as a
      // fresh short-lived signed URL — the raw file link stays private.
      resumeUrl: signedSensitiveUrl(user.resumeUrl),
      planBadge: plan.badge,
      planName: plan.name,
      ggId: 'G&G-' + user.id.replace(/-/g, '').slice(0, 8).toUpperCase(),
    };
    if (!showContact) {
      delete profileUser.email;
      delete profileUser.phone;
    }

    res.json({
      success: true,
      data: {
        user: profileUser,
        gigs: gigsWithPrice,
        completedProjects,
        reviewCount: allReviews.length,
        avgRating,
        reviews,
      }
    });
  } catch (err) {
    console.error("GET /users/:id error:", err);
    res.status(500).json({ success: false, message: "Failed to load user profile" });
  }
});

export default router;