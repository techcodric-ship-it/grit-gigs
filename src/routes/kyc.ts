import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { eq } from "drizzle-orm";
import { signedSensitiveUrl, withSignedFile } from "../lib/sensitive-files";
import { PROJECT_ROOT } from "../lib/root";
import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "node:crypto";
import { db, kycDocumentsTable, usersTable, notificationsTable } from "../db";
import { authenticate } from "../middlewares/authenticate";
import { sendNotificationEmail } from "../lib/email";

const router: IRouter = Router();

const kycDir = path.join(PROJECT_ROOT, "uploads", "kyc");
fs.mkdirSync(kycDir, { recursive: true });

const kycUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, kycDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname);
      cb(null, `kyc-${crypto.randomBytes(16).toString("hex")}${ext.toLowerCase()}`);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = [".jpg", ".jpeg", ".png", ".pdf"];
    cb(null, allowed.includes(path.extname(file.originalname).toLowerCase()));
  },
});

// POST /kyc/submit — upload a government ID or other document
// multipart: docType (string), file (the document image/pdf)
router.post("/kyc/submit", authenticate, (req: Request, res: Response, next: NextFunction) => {
  kycUpload.single("file")(req, res, (err) => {
    if (err) {
      const msg = err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE"
        ? "File is larger than 10 MB"
        : "File upload failed. Please try again.";
      return res.status(400).json({ success: false, message: msg });
    }
    next();
  });
}, async (req: Request, res: Response): Promise<void> => {
  try {
    const docType = String(req.body.docType || "").trim();
    const fullName = String(req.body.fullName || "").trim().slice(0, 120);
    const idRaw = String(req.body.idNumber || "").replace(/[^A-Za-z0-9]/g, "");
    const allowedDocTypes = ["Aadhaar", "PAN", "Passport", "Driving Licence", "Voter ID"];
    if (!req.file || !allowedDocTypes.includes(docType) || fullName.length < 2 || idRaw.length < 4) {
      if (req.file) fs.unlink(req.file.path, () => {});
      res.status(400).json({ success: false, message: "Full name, ID type, ID number and a document file are required" }); return;
    }
    // Privacy: only the masked tail is stored, never the full ID number.
    const idNumberMasked = "••••" + idRaw.slice(-4);
    // KYC documents are sensitive: local disk only, never the public
    // Supabase bucket. Viewed via signed/auth-checked routes.
    const fileUrl = `/uploads/kyc/${req.file.filename}`;

    const [existing] = await db.select().from(kycDocumentsTable).where(eq(kycDocumentsTable.userId, req.user!.id)).limit(1);
    if (existing && existing.status === "APPROVED") {
      fs.unlink(req.file.path, () => {});
      res.status(400).json({ success: false, message: "Your KYC is already approved" }); return;
    }

    let doc;
    if (existing) {
      [doc] = await db.update(kycDocumentsTable).set({ docType, fullName, idNumberMasked, fileUrl, status: "PENDING", reviewNotes: null, submittedAt: new Date(), reviewedAt: null }).where(eq(kycDocumentsTable.id, existing.id)).returning();
    } else {
      [doc] = await db.insert(kycDocumentsTable).values({ userId: req.user!.id, docType, fullName, idNumberMasked, fileUrl }).returning();
    }

    await db.insert(notificationsTable).values({
      userId: req.user!.id, type: "KYC",
      title: "KYC document submitted",
      message: "Your identity document has been received and is under review. This usually takes 24 hours.",
      linkUrl: "/#settings",
    });

    res.status(201).json({ success: true, message: "KYC document submitted for review", data: { doc: withSignedFile(doc, "fileUrl") } });
  } catch (err) {
    res.status(500).json({ success: false, message: "Something went wrong. Please try again." });
  }
});

// GET /kyc/status — user checks their own KYC status
router.get("/kyc/status", authenticate, async (req: Request, res: Response): Promise<void> => {
  const [doc] = await db.select().from(kycDocumentsTable).where(eq(kycDocumentsTable.userId, req.user!.id)).limit(1);
  const [me] = await db.select({ kycVerified: usersTable.kycVerified }).from(usersTable).where(eq(usersTable.id, req.user!.id)).limit(1);
  res.json({ success: true, data: { kycVerified: !!me?.kycVerified, kyc: doc ? { id: doc.id, docType: doc.docType, fullName: doc.fullName, idNumberMasked: doc.idNumberMasked, status: doc.status, reviewNotes: doc.reviewNotes, submittedAt: doc.submittedAt, reviewedAt: doc.reviewedAt } : null } });
});

// GET /kyc/pending — admin: list all pending docs
router.get("/kyc/pending", authenticate, async (req: Request, res: Response): Promise<void> => {
  if (req.user!.role !== "ADMIN" && req.user!.role !== "MODERATOR") { res.status(403).json({ success: false, message: "Admin only" }); return; }
  const docs = await db.select({ doc: kycDocumentsTable, user: { id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, email: usersTable.email, phone: usersTable.phone, profilePhoto: usersTable.profilePhoto } })
    .from(kycDocumentsTable)
    .innerJoin(usersTable, eq(usersTable.id, kycDocumentsTable.userId))
    .where(eq(kycDocumentsTable.status, "PENDING"));
  res.json({ success: true, data: { docs: docs.map((d) => ({ ...d, doc: withSignedFile(d.doc, "fileUrl") })) } });
});

// PUT /kyc/:userId/review — admin: approve or reject
// body: { status: 'APPROVED'|'REJECTED', reviewNotes? }
router.put("/kyc/:userId/review", authenticate, async (req: Request, res: Response): Promise<void> => {
  if (req.user!.role !== "ADMIN" && req.user!.role !== "MODERATOR") { res.status(403).json({ success: false, message: "Admin only" }); return; }
  const { status, reviewNotes } = req.body;
  if (!["APPROVED", "REJECTED"].includes(status)) { res.status(400).json({ success: false, message: "status must be APPROVED or REJECTED" }); return; }
  if (status === "REJECTED" && !String(reviewNotes || "").trim()) { res.status(400).json({ success: false, message: "A rejection reason is required" }); return; }
  const targetUserId = req.params.userId as string;

  const [doc] = await db.select().from(kycDocumentsTable).where(eq(kycDocumentsTable.userId, targetUserId)).limit(1);
  if (!doc) { res.status(404).json({ success: false, message: "No KYC document for this user" }); return; }

  await db.update(kycDocumentsTable).set({ status, reviewNotes: reviewNotes || null, reviewedAt: new Date() }).where(eq(kycDocumentsTable.id, doc.id));

  await db.update(usersTable).set({ kycVerified: status === "APPROVED" }).where(eq(usersTable.id, targetUserId));
  if (status === "APPROVED") {
    try { req.app?.get("io")?.emit("profile:updated", { userId: targetUserId }); } catch {}
  }

  await db.insert(notificationsTable).values({
    userId: targetUserId, type: "KYC",
    title: status === "APPROVED" ? "KYC Approved — You're verified!" : "KYC Review: Action required",
    message: status === "APPROVED"
      ? "Your identity has been verified. A verified badge is now visible on your profile."
      : `Your KYC was not approved. ${reviewNotes ? "Note: " + reviewNotes : "Please re-submit with a clearer document."}`,
    linkUrl: "/#settings",
  });

  if (status === "APPROVED") {
    const [kycUser] = await db.select({ email: usersTable.email }).from(usersTable).where(eq(usersTable.id, targetUserId)).limit(1);
    if (kycUser?.email) {
      sendNotificationEmail(kycUser.email, "KYC Approved — You're verified!", "Your identity has been verified. A verified badge is now visible on your profile.", "/#settings").catch(() => {});
    }
  }

  res.json({ success: true, message: `KYC ${status.toLowerCase()}` });
});

export default router;
