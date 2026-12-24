// GritScore API. Mounted at /api/gritscore *before* the terminal 404 in
// routes/index.ts (see app.ts). Public reads, owner writes, referee links and
// admin tools share one router so the permission model is visible in one file.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Router, type IRouter, type NextFunction, type Request, type Response } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import multer from "multer";
import { z } from "zod";
import { and, desc, eq, gt, ilike, isNull, or, sql } from "drizzle-orm";

import { db, notificationsTable, transactionsTable, usersTable } from "../db";
import { authenticate, optionalAuth, requireAdmin } from "../middlewares/authenticate";
import { adminAuth } from "../middlewares/adminAuth";
import { sendNotificationEmail } from "../lib/email";
import { logger } from "../lib/logger";
import { trackPurchase } from "../lib/meta-capi";
import { PROJECT_ROOT } from "../lib/root";
import { isSupabaseConfigured, uploadToSupabase } from "../lib/storage";

import {
  CARD_TEMPLATES,
  DEFAULT_CARD_TEMPLATE,
  EVIDENCE_VALUE,
  GRITSCORE_PRO,
  LIMITS,
  PUBLIC_LABELS,
  isCardTemplate,
  normaliseCardTemplate,
  type CardTemplate,
  type EvidenceType,
  type VerificationTier,
} from "./config";
import { buildTips, computeScore, type ScoreComponents, type ScoreInput, type ScoreItemInput } from "./score";
import { canShowExactScore, resolveVerificationTier, verificationLabel } from "./verify";
import { findDuplicateReferee, isBarterVerifiedItem, isOwnRefereeContact, isRefereeLinkExpired, normaliseRefereeRelation, refereeExpiresAt } from "./referee";
import { imageExtension, looksLikeImage, safePhotoUrl } from "./photo";
import {
  alignExtraction,
  deterministicExtraction,
  extractProfile,
  harvestLinks,
  type Extraction,
  type ExtractionItemInput,
} from "./ai";
import { classifyEvidence, detectAbuse, detectFileKind, normaliseUrl, checkProofUrl, proofFileKind, proofLabel } from "./evidence";
import { normalisePortfolioLinks, publicLinks } from "./links";
import { signedSensitiveUrl } from "../lib/sensitive-files";
import { collectBarterEvidence } from "./barter-evidence-db";
import { PdfExtractionError, extractPdfText, isPdf } from "./pdf";
import { renderCardDownloadPng, renderCardPdf, renderCardPng, type CardData, type CardItem } from "./card";
import {
  cardViewStats,
  completeGritScoreOrder,
  countConfirmedReferees,
  countScansLastHour,
  countUserScans,
  createGritScorePendingOrder,
  deleteScanData,
  ensureGritScoreDb,
  findGritScoreOrder,
  findScanById,
  findScanBySlug,
  getActiveGritScorePro,
  getScoreConfig,
  isProActive,
  listItems,
  listReferees,
  listScansForUser,
  listVisibleReviews,
  mergeWeights,
  notifyGritScorePro,
  proExpiryFrom,
  recordCardView,
  reviewStats,
  saveScoreWeights,
  validateWeights,
} from "./db";
import {
  gritscoreEntitlementsTable,
  gritscoreItemsTable,
  gritscoreRefereesTable,
  gritscoreReviewsTable,
  gritscoreScansTable,
  type GritScoreItem,
  type GritScoreScan,
} from "./schema";

const router: IRouter = Router();

const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID;
const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET;
const APP_URL = (process.env.APP_URL || "https://www.gritandgigs.in").trim().replace(/\/+$/, "");

const PROOF_DIR = path.join(PROJECT_ROOT, "uploads", "gritscore");
const MAX_BODY_ITEMS = LIMITS.maxItems;

/** One item ready for scoring and insertion. Manual items carry no sourceRef;
 *  barter-derived items do, so they can be upserted instead of duplicated. */
interface PreparedItem {
  input: ExtractionItemInput;
  proofUrl: string | null;
  proofFileUrl: string | null;
  proofFileName: string | null;
  evidenceType: EvidenceType;
  evidenceStatus: string;
  evidenceNote: string;
  skills: string[];
  sourceRef?: string | null;
}

// ---- Middleware ------------------------------------------------------------

const gritDbGate = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    await ensureGritScoreDb();
    next();
  } catch (err) {
    logger.error({ err }, "[gritscore] database not ready");
    res.status(503).json({ success: false, message: "GritScore is temporarily unavailable" });
  }
};

/** Per-user when signed in, otherwise a normalised IP bucket. The IPv6 helper
 *  keeps one user from hopping addresses inside a /64. */
const userKey = (req: Request): string => req.user?.id || ipKeyGenerator(req.ip || "0.0.0.0");

const scanLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: LIMITS.scansPerHour,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: userKey,
  message: { success: false, message: "Too many scans this hour. Try again later." },
});

const reviewLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: LIMITS.reviewsPerHour,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many reviews from this connection. Try again later." },
});

const purchaseLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 6,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many purchase attempts. Try again shortly." },
});

const writeLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: userKey,
  message: { success: false, message: "Too many requests. Try again shortly." },
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: Math.max(LIMITS.resumeBytes, LIMITS.proofBytes), files: MAX_BODY_ITEMS + 1 },
});

function runUpload(req: Request, res: Response, next: NextFunction): void {
  upload.any()(req, res, (err: unknown) => {
    if (err) {
      const message = (err as { code?: string }).code === "LIMIT_FILE_SIZE" ? "File is larger than 5 MB" : "Upload rejected";
      res.status(400).json({ success: false, message });
      return;
    }
    next();
  });
}

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: LIMITS.proofBytes, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) cb(null, true);
    else cb(new Error("IMAGE_TYPE"));
  },
});

function runPhotoUpload(req: Request, res: Response, next: NextFunction): void {
  photoUpload.single("photo")(req, res, (err: unknown) => {
    if (err) {
      const code = (err as { code?: string }).code;
      const message =
        code === "LIMIT_FILE_SIZE"
          ? "Photo is larger than 5 MB"
          : "Choose a JPG, PNG or WebP image";
      res.status(400).json({ success: false, message });
      return;
    }
    next();
  });
}

/** Admin page can present either the x-admin-key header or a real ADMIN
 *  session. User-level admins are the safer default; the key remains for the
 *  existing /admin.html tooling. */
function adminGuard(req: Request, res: Response, next: NextFunction): void {
  if (req.headers["x-admin-key"]) {
    adminAuth(req, res, next);
    return;
  }
  void authenticate(req, res, () => requireAdmin(req, res, next));
}

// ---- Small helpers ---------------------------------------------------------

const slugPart = (value: string): string =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 28) || "card";

async function uniqueSlug(displayName: string): Promise<string> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const suffix = crypto.randomBytes(4).toString("hex").slice(0, 6);
    const candidate = `${slugPart(displayName)}-${suffix}`;
    if (!(await findScanBySlug(candidate))) return candidate;
  }
  return `card-${crypto.randomBytes(8).toString("hex")}`;
}

function ipHash(req: Request): string {
  const secret = process.env.JWT_SECRET || "gritscore";
  const ip = req.ip || "0.0.0.0";
  return crypto.createHash("sha256").update(`${secret}:${ip}`).digest("hex").slice(0, 40);
}

function ownerName(user: Express.User | undefined, fallback: string): string {
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim();
  return name || fallback;
}

function asBool(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  const s = String(value ?? "").trim().toLowerCase();
  return s === "true" || s === "1" || s === "on" || s === "yes";
}

function baseUrl(): string {
  return APP_URL;
}

const itemInputSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().min(10).max(2000),
  role: z.string().trim().max(160).optional().nullable(),
  startDate: z.string().trim().max(10).optional().nullable(),
  endDate: z.string().trim().max(10).optional().nullable(),
  proofUrl: z.string().trim().max(600).optional().nullable(),
  isCertificate: z.boolean().optional(),
  skills: z.array(z.string().trim().max(60)).max(12).optional(),
});

const scanBodySchema = z.object({
  displayName: z.string().trim().max(120).optional(),
  headline: z.string().trim().max(200).optional(),
  isPublic: z.boolean().optional(),
  storeResume: z.boolean().optional(),
  resumeText: z.string().max(60_000).optional(),
  items: z.array(itemInputSchema).min(1).max(MAX_BODY_ITEMS),
});

/** Owner edits of what visitors see. No new upload here: files are attached
 *  when the card is created, links can be corrected at any time. */
const contentItemSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().min(10).max(2000),
  role: z.string().trim().max(160).optional().nullable(),
  startDate: z.string().trim().max(10).optional().nullable(),
  endDate: z.string().trim().max(10).optional().nullable(),
  proofUrl: z.string().trim().max(600).optional().nullable(),
  skills: z.array(z.string().trim().max(60)).max(12).optional(),
});

const contentBodySchema = z.object({
  headline: z.string().trim().max(200).optional(),
  summary: z.string().trim().max(1200).optional(),
  items: z.array(contentItemSchema).min(1).max(MAX_BODY_ITEMS),
});

const dateSchema = z.string().trim().regex(/^\d{4}(-\d{2}(-\d{2})?)?$/);

function cleanDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const parsed = dateSchema.safeParse(String(value));
  return parsed.success ? parsed.data : null;
}

function effectiveEvidence(item: { evidenceType: EvidenceType; evidenceStatus: string }): EvidenceType {
  if (["dead", "duplicate", "invalid"].includes(item.evidenceStatus)) return "none";
  return item.evidenceType;
}

function scoreInputFor(item: {
  evidenceType: string;
  evidenceStatus: string;
  complexity: number;
  clarity: number;
  hasQuantifiedImpact: boolean;
  skills: string[] | null;
  startDate: string | null;
  endDate: string | null;
}): ScoreItemInput {
  return {
    evidenceType: effectiveEvidence({ evidenceType: item.evidenceType as EvidenceType, evidenceStatus: item.evidenceStatus }),
    complexity: item.complexity,
    clarity: item.clarity,
    hasQuantifiedImpact: item.hasQuantifiedImpact,
    skills: item.skills ?? [],
    startDate: item.startDate,
    endDate: item.endDate,
  };
}

function topSkills(scan: GritScoreScan, items: GritScoreItem[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (raw: string) => {
    const value = String(raw ?? "").trim();
    if (!value) return;
    const key = value.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(value);
  };
  for (const skill of scan.extracted?.skills ?? []) push(skill);
  for (const item of items) for (const skill of item.skills ?? []) push(skill);
  return out.slice(0, 8);
}

/** Score input with the card's trust signals (confirmed referees + visible
 *  reviews) so every recompute path produces the same number. */
async function scoreInputWithTrust(
  scanId: string,
  items: ScoreItemInput[],
  verificationTier: VerificationTier,
): Promise<ScoreInput> {
  const [confirmedReferees, stats] = await Promise.all([countConfirmedReferees(scanId), reviewStats(scanId)]);
  return {
    items,
    verificationTier,
    confirmedReferees,
    reviewCount: stats.count,
    reviewAverage: stats.count > 0 ? stats.average : null,
  };
}

function proofItemsFor(items: GritScoreItem[]): { title: string; label: string }[] {
  return [...items]
    .filter((item) => effectiveEvidence(item) !== "none" || item.proofFileUrl)
    .sort((a, b) => (EVIDENCE_VALUE[effectiveEvidence(b)] ?? 0) - (EVIDENCE_VALUE[effectiveEvidence(a)] ?? 0))
    .slice(0, 3)
    .map((item) => ({
      title: item.title,
      label: item.proofUrl ? proofLabel(item.proofUrl) : item.proofFileName || item.role || "Attached file",
    }));
}

function cardTemplate(scan: GritScoreScan, ownerPro = false): CardTemplate {
  const t = normaliseCardTemplate(scan.template);
  if (!ownerPro && t !== DEFAULT_CARD_TEMPLATE) return DEFAULT_CARD_TEMPLATE;
  return t;
}

class ContentEditError extends Error {
  readonly status = 400;
}

/** Upsert the user's current barter outcomes onto a card, keyed by sourceRef.
 *  Manual items occupy the leading positions; derived items follow. Stale rows
 *  (a deal cancelled, a review removed) are dropped. */
async function refreshBarterEvidence(scanId: string, userId: string, manualCount: number): Promise<void> {
  const drafts = await collectBarterEvidence(userId, MAX_BODY_ITEMS - manualCount);
  if (!drafts) return; // read failed — keep existing derived rows, never wipe them
  const existing = (await listItems(scanId)).filter((item) => item.sourceRef);
  const byRef = new Map(existing.map((item) => [item.sourceRef as string, item]));
  const desired = new Set(drafts.map((draft) => draft.sourceRef));

  for (const item of existing) {
    if (!desired.has(item.sourceRef as string)) {
      await db.delete(gritscoreItemsTable).where(eq(gritscoreItemsTable.id, item.id));
    }
  }

  for (let i = 0; i < drafts.length; i++) {
    const draft = drafts[i];
    const values = {
      position: manualCount + i,
      title: draft.title,
      description: draft.description,
      role: draft.role,
      startDate: draft.startDate,
      endDate: draft.endDate,
      evidenceType: draft.evidenceType,
      proofUrl: draft.proofUrl,
      evidenceStatus: draft.evidenceStatus,
      evidenceNote: draft.evidenceNote.slice(0, 200),
      sourceRef: draft.sourceRef,
      skills: draft.skills,
      hasQuantifiedImpact: false,
      impactNotes: "",
      complexity: 2,
      clarity: 3,
    };
    const prev = byRef.get(draft.sourceRef);
    if (prev) {
      await db.update(gritscoreItemsTable).set(values).where(eq(gritscoreItemsTable.id, prev.id));
    } else {
      await db.insert(gritscoreItemsTable).values({ scanId, ...values });
    }
  }
}

/** Replace the owner-written content of a card and re-score it deterministically.
 *  Free owners can use this: filling in a thin card is not a new scan. */
async function applyContentEdit(
  scan: GritScoreScan,
  body: z.infer<typeof contentBodySchema>,
  pro: boolean,
): Promise<Record<string, unknown>> {
  const existing = await listItems(scan.id);
  const byId = new Map(existing.map((item) => [item.id, item]));
  const manualExisting = existing.filter((item) => !item.sourceRef);
  for (const item of body.items) {
    if (item.id && !byId.has(item.id)) {
      throw new ContentEditError("One of the work items is no longer on this card. Refresh and try again.");
    }
    if (item.id && byId.get(item.id)?.sourceRef) {
      throw new ContentEditError("Barter records are added by the platform and cannot be edited here.");
    }
  }

  const checks = await Promise.all(
    body.items.map(async (item) => {
      const prev = item.id ? byId.get(item.id) : undefined;
      const url = item.proofUrl ? String(item.proofUrl).trim() : null;
      if (prev && (prev.proofUrl ?? null) === url) {
        // Self-heal rows filled before proof classification existed: a stored
        // proof URL must not stay labelled as "none" on the next content save.
        const evidenceType = url && prev.evidenceType === "none" ? classifyEvidence({ url }) : prev.evidenceType;
        return {
          url,
          evidenceType,
          evidenceStatus: prev.evidenceStatus,
          evidenceNote: prev.evidenceNote ?? "",
          keepFile: true,
          prev,
        };
      }
      if (!url) {
        if (prev?.proofFileUrl) {
          return {
            url: null,
            evidenceType: prev.evidenceType,
            evidenceStatus: "ok",
            evidenceNote: "File attached",
            keepFile: true,
            prev,
          };
        }
        return {
          url: null,
          evidenceType: "none" as EvidenceType,
          evidenceStatus: "unchecked",
          evidenceNote: "",
          keepFile: false,
          prev,
        };
      }
      const evidenceType = classifyEvidence({ url });
      if (evidenceType === "none") {
        return {
          url,
          evidenceType,
          evidenceStatus: "invalid",
          evidenceNote: "Not a valid link",
          keepFile: false,
          prev,
        };
      }
      const check = await checkProofUrl(url);
      const dead = check.status === "dead" || check.status === "invalid";
      return {
        url,
        evidenceType: dead ? ("none" as EvidenceType) : evidenceType,
        evidenceStatus: check.status,
        evidenceNote: check.note,
        keepFile: false,
        prev,
      };
    }),
  );

  const inputs: ExtractionItemInput[] = body.items.map((item, i) => ({
    title: item.title,
    description: item.description,
    role: item.role ?? null,
    startDate: cleanDate(item.startDate),
    endDate: cleanDate(item.endDate),
    evidenceType: checks[i].evidenceType,
    proofUrl: checks[i].url,
    fileName: checks[i].keepFile ? checks[i].prev?.proofFileName ?? null : null,
    userSkills: item.skills ?? [],
  }));

  const extracted = deterministicExtraction({
    resumeText: scan.resumeText ?? "",
    items: inputs,
    displayName: scan.displayName,
  });

  const previousLinks = scan.extracted?.links ?? [];
  const seenLinks = new Set<string>();
  const links: string[] = [];
  for (const raw of [...previousLinks, ...extracted.links]) {
    const value = String(raw ?? "").trim();
    if (!/^https?:\/\//i.test(value)) continue;
    const key = value.toLowerCase().replace(/\/+$/, "");
    if (seenLinks.has(key)) continue;
    seenLinks.add(key);
    links.push(value.slice(0, 600));
    if (links.length >= 20) break;
  }

  const summary = body.summary?.trim()
    ? body.summary.trim().slice(0, 1200)
    : (scan.summary?.trim() || extracted.summary);
  const headline = body.headline !== undefined ? (body.headline.trim().slice(0, 200) || null) : scan.headline;

  const keepIds = new Set(body.items.map((item) => item.id).filter((id): id is string => Boolean(id)));
  // Only owner-written rows are replaced. Derived barter rows are managed by
  // refreshBarterEvidence so a content edit never makes them vanish.
  for (const item of manualExisting) {
    if (keepIds.has(item.id)) continue;
    removeLocalFile(item.proofFileUrl);
    await db.delete(gritscoreItemsTable).where(eq(gritscoreItemsTable.id, item.id));
  }

  for (let i = 0; i < body.items.length; i++) {
    const item = body.items[i];
    const check = checks[i];
    const ai = extracted.items[i];
    const values = {
      position: i,
      title: inputs[i].title,
      description: inputs[i].description,
      role: inputs[i].role ? String(inputs[i].role).slice(0, 160) : null,
      startDate: inputs[i].startDate ?? null,
      endDate: inputs[i].endDate ?? null,
      evidenceType: check.evidenceType,
      proofUrl: check.url,
      evidenceStatus: check.evidenceStatus,
      evidenceNote: check.evidenceNote.slice(0, 200),
      skills: ai?.skills ?? item.skills ?? [],
      hasQuantifiedImpact: ai?.hasQuantifiedImpact ?? false,
      impactNotes: ai?.impactNotes ?? "",
      complexity: ai?.complexity ?? 1,
      clarity: ai?.clarity ?? 1,
    };
    if (item.id) {
      const prev = byId.get(item.id)!;
      const replacedFile = Boolean(prev.proofFileUrl) && !check.keepFile;
      if (replacedFile) removeLocalFile(prev.proofFileUrl);
      await db
        .update(gritscoreItemsTable)
        .set(replacedFile ? { ...values, proofFileUrl: null, proofFileName: null } : values)
        .where(eq(gritscoreItemsTable.id, item.id));
    } else {
      await db.insert(gritscoreItemsTable).values({ scanId: scan.id, ...values });
    }
  }

  // Refresh platform-derived evidence, then score the full item set.
  await refreshBarterEvidence(scan.id, scan.userId, body.items.length);
  const systemItems = (await listItems(scan.id)).filter((item) => item.sourceRef);

  const verificationTier = resolveVerificationTier(
    [
      ...body.items.map((_, i) => ({
        evidenceType: checks[i].evidenceType,
        evidenceStatus: checks[i].evidenceStatus,
      })),
      ...systemItems.map((item) => ({ evidenceType: item.evidenceType, evidenceStatus: item.evidenceStatus })),
    ],
    await countConfirmedReferees(scan.id),
  );
  const config = await getScoreConfig();
  const scoreItems: ScoreItemInput[] = [
    ...body.items.map((item, i) => ({
      evidenceType: effectiveEvidence({
        evidenceType: checks[i].evidenceType,
        evidenceStatus: checks[i].evidenceStatus,
      }),
      complexity: extracted.items[i]?.complexity ?? 1,
      clarity: extracted.items[i]?.clarity ?? 1,
      hasQuantifiedImpact: extracted.items[i]?.hasQuantifiedImpact ?? false,
      skills: extracted.items[i]?.skills ?? [],
      startDate: inputs[i].startDate,
      endDate: inputs[i].endDate,
    })),
    ...systemItems.map(scoreInputFor),
  ];
  const result = computeScore(await scoreInputWithTrust(scan.id, scoreItems, verificationTier), config);

  return {
    headline,
    summary,
    extracted: {
      skills: extracted.skills,
      roles: extracted.roles,
      items: extracted.items,
      links,
      summary,
    },
    score: result.score,
    rawScore: result.rawScore,
    tier: result.tier,
    verificationTier,
    components: result.components,
    tips: pro ? buildTips(result, scoreItems) : null,
    // Recomputed on every content edit so stale flags never linger after the
    // owner attaches a link or rewrites a description.
    abuseFlags: detectAbuse(inputs.map((item) => ({
      title: item.title,
      description: item.description,
      proofUrl: item.proofUrl,
      evidenceType: item.evidenceType,
    }))).flags,
  };
}

async function isOwnerPro(userId: string): Promise<boolean> {
  return isProActive(await getActiveGritScorePro(userId));
}

function cardBadge(item: GritScoreItem): { badge: string; badgeKind: CardItem["badgeKind"] } {
  if (item.evidenceType === "barter_completion") return { badge: "Barter verified", badgeKind: "barter" };
  if (item.evidenceType === "barter_review") return { badge: "Review received", badgeKind: "barter" };
  if (item.evidenceStatus === "ok") return { badge: "Checked", badgeKind: "ok" };
  if (item.evidenceStatus === "blocked") return { badge: "Link is up", badgeKind: "warn" };
  if (item.proofUrl) return { badge: "Link included", badgeKind: "link" };
  if (item.proofFileName) return { badge: "File attached", badgeKind: "link" };
  return { badge: "Self-reported", badgeKind: "self" };
}

function timeAgoLabel(value: Date | string | null | undefined): string {
  const time = value ? new Date(value).getTime() : 0;
  if (!time) return "recently";
  const mins = Math.max(0, Math.floor((Date.now() - time) / 60000));
  if (mins < 60) return mins <= 1 ? "just now" : `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return months < 12 ? `${months}mo ago` : `${Math.floor(months / 12)}y ago`;
}

async function buildCardData(scan: GritScoreScan, items: GritScoreItem[], opts: { ownerView: boolean; isPro: boolean }): Promise<CardData> {
  const showScore = opts.ownerView || canShowExactScore({ showExactScore: scan.showExactScore, score: scan.score });
  const [stats, referees, reviews] = await Promise.all([
    reviewStats(scan.id),
    listReferees(scan.id),
    listVisibleReviews(scan.id),
  ]);
  // Latest first, same ordering as the real card back (work dates, then added).
  const latest = [...items].sort((a, b) => {
    const work = (i: GritScoreItem) => Math.max(
      i.startDate ? new Date(i.startDate).getTime() || 0 : 0,
      i.endDate ? new Date(i.endDate).getTime() || 0 : 0,
    );
    return work(b) - work(a) || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
  const confirmedReferees = referees.filter((r) => r.status === "CONFIRMED");
  return {
    displayName: scan.displayName || "Grit&Gigs member",
    headline: scan.headline,
    score: scan.score ?? 300,
    tier: scan.tier ?? "Starter",
    verification: verificationLabel(scan.verificationTier),
    skills: topSkills(scan, items),
    proofItems: proofItemsFor(items),
    watermark: !opts.isPro,
    showScore,
    photoUrl: safePhotoUrl(scan.photoUrl),
    itemCount: items.length,
    // Front trust chip on the real card: checked OR a proof link/file present.
    proofCount: items.filter((i) => i.evidenceStatus === "ok" || i.proofUrl || i.proofFileName).length,
    checkedItems: items.filter((i) => i.evidenceStatus === "ok").length,
    confirmedReferees: confirmedReferees.length,
    reviewAverage: stats.average,
    reviewCount: stats.count,
    template: cardTemplate(scan, opts.isPro),
    summary: scan.summary,
    roles: scan.extracted?.roles?.slice(0, 4) ?? [],
    items: latest.slice(0, 8).map((item) => ({
      title: item.title,
      description: item.description,
      role: item.role,
      dateRange: [item.startDate, item.endDate].filter(Boolean).join(" \u2013 ") || null,
      ...cardBadge(item),
      proofLabel: item.proofUrl ? proofLabel(item.proofUrl) : item.proofFileName ? "Attached file" : null,
      skills: (item.skills ?? []).slice(0, 8),
    })),
    links: publicLinks(scan, items),
    reviews: [...reviews]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 3)
      .map((r) => ({ name: r.reviewerName, stars: r.stars, comment: r.comment, when: timeAgoLabel(r.createdAt) })),
    referees: confirmedReferees.filter((r) => r.name).map((r) => ({ name: r.name as string, relation: r.relation })),
    updatedLabel: timeAgoLabel(scan.updatedAt || scan.createdAt),
  };
}

interface ScanView {
  id: string;
  slug: string;
  displayName: string;
  headline: string | null;
  score: number | null;
  tier: string | null;
  verificationTier: VerificationTier;
  verificationLabel: string;
  isPublic: boolean;
  showExactScore: boolean;
  template: string;
  photoUrl: string | null;
  portfolioLinks: string[];
  summary: string | null;
  skills: string[];
  roles: string[];
  itemCount: number;
  createdAt: Date;
  publicUrl: string;
}

function scanView(scan: GritScoreScan, itemCount = 0, ownerPro = false): ScanView {
  return {
    id: scan.id,
    slug: scan.slug,
    displayName: scan.displayName || "Grit&Gigs member",
    headline: scan.headline,
    score: scan.score,
    tier: scan.tier,
    verificationTier: scan.verificationTier,
    verificationLabel: verificationLabel(scan.verificationTier),
    isPublic: scan.isPublic,
    showExactScore: scan.showExactScore,
    template: cardTemplate(scan, ownerPro),
    photoUrl: safePhotoUrl(scan.photoUrl),
    portfolioLinks: normalisePortfolioLinks(scan.portfolioLinks),
    summary: scan.summary,
    skills: (scan.extracted?.skills ?? []).slice(0, 30),
    roles: (scan.extracted?.roles ?? []).slice(0, 12),
    itemCount,
    createdAt: scan.createdAt,
    publicUrl: `${baseUrl()}/score/${scan.slug}`,
  };
}

/** Older cards can hold a valid proof URL with the pre-classification
 *  `none` label. Heal those rows before scoring so an automatic refresh
 *  actually uses the evidence instead of repeating the stale value. */
async function healManualEvidence(items: GritScoreItem[]): Promise<GritScoreItem[]> {
  const healed: GritScoreItem[] = [];
  for (const item of items) {
    if (!item.sourceRef && item.proofUrl && item.evidenceType === "none") {
      const nextType = classifyEvidence({ url: item.proofUrl });
      if (nextType !== "none") {
        await db
          .update(gritscoreItemsTable)
          .set({ evidenceType: nextType })
          .where(eq(gritscoreItemsTable.id, item.id));
        healed.push({ ...item, evidenceType: nextType });
        continue;
      }
    }
    healed.push(item);
  }
  return healed;
}

async function recomputeScan(scan: GritScoreScan): Promise<{ items: GritScoreItem[]; isPro: boolean; changed: boolean }> {
  const before = await listItems(scan.id);
  await refreshBarterEvidence(scan.id, scan.userId, before.filter((item) => !item.sourceRef).length);
  const items = await healManualEvidence(await listItems(scan.id));
  const confirmed = await countConfirmedReferees(scan.id);
  const verificationTier = resolveVerificationTier(items, confirmed);
  const config = await getScoreConfig();
  const input = await scoreInputWithTrust(scan.id, items.map(scoreInputFor), verificationTier);
  const result = computeScore(input, config);
  const isPro = await isOwnerPro(scan.userId);
  const tips = isPro ? buildTips(result, input.items) : null;
  const changed =
    scan.score !== result.score ||
    scan.rawScore !== result.rawScore ||
    scan.tier !== result.tier ||
    scan.verificationTier !== verificationTier;
  await db
    .update(gritscoreScansTable)
    .set({
      score: result.score,
      rawScore: result.rawScore,
      tier: result.tier,
      verificationTier,
      components: result.components,
      tips,
      updatedAt: new Date(),
    })
    .where(eq(gritscoreScansTable.id, scan.id));
  return { items, isPro, changed };
}

/** Cheap staleness check so a card read does not rewrite the DB every time.
 *  Scores now follow evidence, referee state and admin weights without
 *  waiting for someone to press `Recompute` in the admin panel. */
async function scanNeedsScoreRefresh(scan: GritScoreScan, items: GritScoreItem[]): Promise<boolean> {
  if (scan.score == null || scan.rawScore == null || !scan.tier) return true;
  if (items.some((item) => !item.sourceRef && item.proofUrl && item.evidenceType === "none")) return true;

  const config = await getScoreConfig();
  if (config.configUpdatedAt && scan.updatedAt.getTime() < config.configUpdatedAt.getTime()) return true;

  const confirmed = await countConfirmedReferees(scan.id);
  return resolveVerificationTier(items, confirmed) !== scan.verificationTier;
}

async function ensureFreshScan(scan: GritScoreScan): Promise<GritScoreScan> {
  const items = await listItems(scan.id);
  if (!(await scanNeedsScoreRefresh(scan, items))) return scan;
  await recomputeScan(scan);
  return (await findScanById(scan.id)) ?? scan;
}

/** Called when a barter completes (community order or classic match).
 *  Refreshes each party's card(s) so the completed barter lands as proof
 *  immediately, and notifies the owner when their score actually rose.
 *  Fire-and-forget safe: never throws into the completion flow. */
export async function applyBarterCompletionToGritScore(userIds: string[]): Promise<void> {
  try {
    await ensureGritScoreDb();
    for (const userId of [...new Set(userIds.filter(Boolean))]) {
      const scans = await listScansForUser(userId);
      if (!scans.length) {
        // No card yet: proof waits, nudge them to claim it (max once / 7 days).
        const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        const [recent] = await db
          .select({ id: notificationsTable.id })
          .from(notificationsTable)
          .where(and(
            eq(notificationsTable.userId, userId),
            eq(notificationsTable.type, "GRITSCORE_CLAIM_PROOF"),
            gt(notificationsTable.createdAt, since),
          ))
          .limit(1);
        if (!recent) {
          await db.insert(notificationsTable).values({
            userId,
            type: "GRITSCORE_CLAIM_PROOF",
            title: "Barter completed!",
            message: "Create your GritScore card to claim your proof",
            linkUrl: "/gritscore",
          });
        }
        continue;
      }
      for (const scan of scans) {
        const beforeItems = await listItems(scan.id);
        const beforeRefs = new Set(beforeItems.map((i) => i.sourceRef).filter(Boolean));
        const beforeScore = scan.score ?? null;
        await recomputeScan(scan);
        const fresh = await findScanById(scan.id);
        const afterItems = await listItems(scan.id);
        const newBarter = afterItems.filter(
          (i) => i.sourceRef && i.evidenceType === "barter_completion" && !beforeRefs.has(i.sourceRef),
        ).length;
        const afterScore = fresh?.score ?? null;
        if (newBarter > 0 && beforeScore !== null && afterScore !== null && afterScore > beforeScore) {
          await db.insert(notificationsTable).values({
            userId,
            type: "GRITSCORE_BARTER_BOOST",
            title: `Your GritScore rose +${afterScore - beforeScore}`,
            message: `Completed barter added as proof on your card. Your score is now ${afterScore}/900.`,
            linkUrl: `/gritscore?card=${scan.id}`,
          });
        }
      }
    }
  } catch (err) {
    logger.warn({ err }, "[gritscore] barter completion boost failed");
  }
}

async function requireOwnScan(req: Request, res: Response): Promise<GritScoreScan | null> {
  const id = String(req.params.id || "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    res.status(400).json({ success: false, message: "Invalid card id" });
    return null;
  }
  const scan = await findScanById(id);
  if (!scan || scan.userId !== req.user!.id) {
    res.status(404).json({ success: false, message: "Card not found" });
    return null;
  }
  return scan;
}

async function storeProofFile(
  file: { buffer: Buffer; originalname: string; mimetype?: string },
  opts: { sensitive?: boolean } = {},
): Promise<{ url: string; name: string }> {
  // Proof files are sensitive: local disk only, never the public Supabase
  // bucket; viewed via signed/auth-checked routes. Card photos stay public.
  if (!opts.sensitive) {
    const uploaded = await uploadToSupabase(file.buffer, file.originalname, "gritscore", false, file.mimetype || "application/octet-stream");
    if (uploaded) return { url: uploaded, name: file.originalname };
    if (isSupabaseConfigured()) {
      throw new Error("Supabase upload failed");
    }
  }
  fs.mkdirSync(PROOF_DIR, { recursive: true });
  const extFromName = (path.extname(file.originalname).toLowerCase().match(/^\.[a-z0-9]{1,6}$/)?.[0]) ?? "";
  const ext = extFromName && extFromName !== ".bin"
    ? extFromName
    : imageExtension(file.buffer, file.mimetype, file.originalname);
  const name = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${ext}`;
  fs.writeFileSync(path.join(PROOF_DIR, name), file.buffer);
  return { url: `/uploads/gritscore/${name}`, name: file.originalname };
}

function removeLocalFile(url: string | null | undefined): void {
  if (!url || !url.startsWith("/uploads/gritscore/")) return;
  const name = path.basename(url);
  try {
    fs.unlinkSync(path.join(PROOF_DIR, name));
  } catch {
    /* already gone */
  }
}

// ---- Create a scan ---------------------------------------------------------

router.post(
  "/scans",
  authenticate,
  gritDbGate,
  scanLimiter,
  runUpload,
  async (req: Request, res: Response): Promise<void> => {
    try {
      const rawItems = req.body?.items;
      let parsedItems: unknown;
      try {
        parsedItems = typeof rawItems === "string" ? JSON.parse(rawItems) : rawItems;
      } catch {
        res.status(400).json({ success: false, message: "Work items could not be read. Refresh and try again." });
        return;
      }
      const parsed = scanBodySchema.safeParse({
        displayName: req.body?.displayName,
        headline: req.body?.headline,
        isPublic: asBool(req.body?.isPublic),
        storeResume: asBool(req.body?.storeResume),
        resumeText: req.body?.resumeText,
        items: parsedItems,
      });
      if (!parsed.success) {
        res.status(400).json({ success: false, message: parsed.error.issues[0]?.message || "Check your work items and try again." });
        return;
      }
      const body = parsed.data;
      const user = req.user!;

      // Plan + abuse limits.
      const pro = await isOwnerPro(user.id);
      const total = await countUserScans(user.id);
      const hourly = await countScansLastHour(user.id);
      if (hourly >= LIMITS.scansPerHour) {
        res.status(429).json({ success: false, message: "Too many scans this hour. Try again later." });
        return;
      }
      if (!pro && total >= LIMITS.freeScans) {
        res.status(402).json({
          success: false,
          code: "PAYWALL",
          message: `Free accounts get ${LIMITS.freeScans} scorecard. GritScore Pro (₹${GRITSCORE_PRO.priceInr} / ${GRITSCORE_PRO.days} days) unlocks unlimited rescans, the full breakdown and watermark-free cards.`,
        });
        return;
      }
      if (pro && total >= LIMITS.proScans) {
        res.status(429).json({ success: false, message: `You have reached ${LIMITS.proScans} active cards. Delete one to create another.` });
        return;
      }

      // Resume: upload, pasted text, or nothing. We never keep the file.
      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      const resumeFile = files.find((f) => f.fieldname === "resume");
      let resumeText = String(body.resumeText ?? "").trim().slice(0, 60_000);
      if (resumeFile) {
        if (resumeFile.size > LIMITS.resumeBytes) {
          res.status(400).json({ success: false, message: "Resume must be 5 MB or smaller." });
          return;
        }
        try {
          if (isPdf(resumeFile.buffer)) resumeText = extractPdfText(resumeFile.buffer);
          else if (detectFileKind(resumeFile.buffer) === "text") resumeText = resumeFile.buffer.toString("utf8").slice(0, 60_000);
          else {
            res.status(400).json({ success: false, message: "Upload a PDF resume or paste the text." });
            return;
          }
        } catch (err) {
          const message = err instanceof PdfExtractionError ? err.message : "Could not read that PDF.";
          res.status(400).json({ success: false, message, canPaste: true });
          return;
        }
      }

      // Proof files are indexed by field name: proof_0, proof_1, ...
      const proofByIndex = new Map<number, Express.Multer.File>();
      for (const file of files) {
        const match = file.fieldname.match(/^proof_(\d{1,2})$/);
        if (match) proofByIndex.set(Number(match[1]), file);
      }

      // Prior URLs owned by this user, for duplicate detection. Derived barter
      // items are excluded: their delivery links are DB-sourced and stable, so
      // they must never neutralise a later item as "reused".
      const priorRows = await db
        .select({ url: gritscoreItemsTable.proofUrl })
        .from(gritscoreItemsTable)
        .innerJoin(gritscoreScansTable, eq(gritscoreItemsTable.scanId, gritscoreScansTable.id))
        .where(and(eq(gritscoreScansTable.userId, user.id), isNull(gritscoreItemsTable.sourceRef)));
      const priorUrls = priorRows.map((r) => r.url).filter((u): u is string => !!u);

      const prepared: PreparedItem[] = [];

      for (let i = 0; i < body.items.length; i++) {
        const item = body.items[i];
        const file = proofByIndex.get(i);
        let fileUrl: string | null = null;
        let fileName: string | null = null;
        let fileKind: "pdf" | "image" | "text" | null = null;
        if (file) {
          if (file.size > LIMITS.proofBytes) {
            res.status(400).json({ success: false, message: `Proof file for item ${i + 1} must be 5 MB or smaller.` });
            return;
          }
          fileKind = proofFileKind(file.originalname);
          const detected = detectFileKind(file.buffer);
          if (!fileKind || detected === "unknown" || (fileKind === "image" && detected !== "image") || (fileKind === "pdf" && detected !== "pdf")) {
            res.status(400).json({ success: false, message: `Proof file for item ${i + 1} is not a valid PDF or image.` });
            return;
          }
          const stored = await storeProofFile(file, { sensitive: true });
          fileUrl = stored.url;
          fileName = stored.name;
        }
        const evidenceKind = fileKind === "image" ? "screenshot" : fileKind === "pdf" ? "file" : item.isCertificate ? "certificate" : null;
        const evidenceType = classifyEvidence({
          url: item.proofUrl,
          fileName: item.proofUrl ? null : fileName,
          kind: evidenceKind,
        });
        prepared.push({
          input: {
            title: item.title,
            description: item.description,
            role: item.role,
            startDate: cleanDate(item.startDate),
            endDate: cleanDate(item.endDate),
            evidenceType,
            proofUrl: item.proofUrl,
            fileName,
            userSkills: item.skills ?? [],
          },
          proofUrl: item.proofUrl ? String(item.proofUrl).trim() : null,
          proofFileUrl: fileUrl,
          proofFileName: fileName,
          evidenceType,
          evidenceStatus: fileUrl ? "ok" : "unchecked",
          evidenceNote: fileUrl ? "File validated" : "",
          skills: item.skills ?? [],
        });
      }

      // Platform-recorded barter evidence is appended after the owner's items.
      // Reserve at least one slot for a manual item (the body schema requires
      // one) and never let derived evidence dominate the card.
      const barterDrafts = (await collectBarterEvidence(user.id, MAX_BODY_ITEMS - body.items.length)) ?? [];
      const systemPrepared: PreparedItem[] = barterDrafts.map((draft) => ({
        input: {
          title: draft.title,
          description: draft.description,
          role: draft.role,
          startDate: draft.startDate,
          endDate: draft.endDate,
          evidenceType: draft.evidenceType,
          proofUrl: draft.proofUrl,
          userSkills: draft.skills,
        },
        proofUrl: draft.proofUrl,
        proofFileUrl: null,
        proofFileName: null,
        evidenceType: draft.evidenceType,
        evidenceStatus: draft.evidenceStatus,
        evidenceNote: draft.evidenceNote,
        skills: draft.skills,
        sourceRef: draft.sourceRef,
      }));
      const combined: PreparedItem[] = [...prepared, ...systemPrepared];

      const abuse = detectAbuse(
        prepared.map((p) => ({
          title: p.input.title,
          description: p.input.description,
          proofUrl: p.proofUrl,
          evidenceType: p.evidenceType,
        })),
        priorUrls,
      );

      // URL checks and AI extraction run concurrently; neither is allowed to
      // hold the request longer than its own budget.
      const urlChecks = Promise.all(
        prepared.map(async (p) => {
          if (!p.proofUrl || p.proofFileUrl) return null;
          if (p.evidenceType === "none") return { status: "invalid" as const, note: "Not a valid link", httpStatus: null };
          return checkProofUrl(p.proofUrl);
        }),
      );

      const extractionPromise = extractProfile({
        resumeText,
        displayName: body.displayName || ownerName(user, "Grit&Gigs member"),
        items: prepared.map((p) => p.input),
      });

      const [checks, extractionOutcome] = await Promise.all([urlChecks, extractionPromise]);
      const extraction = alignExtraction(
        { resumeText, items: prepared.map((p) => p.input) },
        extractionOutcome.extraction,
      );

      // Merge evidence verdicts into the prepared items.
      for (let i = 0; i < prepared.length; i++) {
        const p = prepared[i];
        if (p.proofFileUrl) {
          p.evidenceStatus = "ok";
          p.evidenceNote = p.evidenceType === "screenshot" ? "Screenshot validated" : "File validated";
          continue;
        }
        const normalised = p.proofUrl ? normaliseUrl(p.proofUrl) : null;
        if (normalised && abuse.duplicateUrls.includes(normalised)) {
          p.evidenceStatus = "duplicate";
          p.evidenceNote = "This proof URL was already used on another item";
          p.evidenceType = "none";
          continue;
        }
        const check = checks[i];
        if (check) {
          p.evidenceStatus = check.status;
          p.evidenceNote = check.note;
          if (check.status === "dead" || check.status === "invalid") p.evidenceType = "none";
        }
      }

      const verificationTier = resolveVerificationTier(
        combined.map((p) => ({ evidenceType: p.evidenceType, evidenceStatus: p.evidenceStatus })),
        0,
      );
      const config = await getScoreConfig();
      // Derived items do not go through the AI; give them modest, fixed craft
      // values so the score stays deterministic and cannot be prompt-inflated.
      const scoreItems: ScoreItemInput[] = combined.map((p, i) => {
        const ai = p.sourceRef ? undefined : extraction.items[i];
        return {
          evidenceType: p.evidenceType,
          complexity: ai?.complexity ?? (p.sourceRef ? 2 : 1),
          clarity: ai?.clarity ?? (p.sourceRef ? 3 : 1),
          hasQuantifiedImpact: ai?.hasQuantifiedImpact ?? false,
          skills: ai?.skills ?? p.skills,
          startDate: p.input.startDate,
          endDate: p.input.endDate,
        };
      });
      const result = computeScore({ items: scoreItems, verificationTier }, config);

      const displayName = (body.displayName || ownerName(user, "Grit&Gigs member")).slice(0, 120);
      const slug = await uniqueSlug(displayName);
      const summary = extraction.summary || deterministicExtraction({ resumeText, items: prepared.map((p) => p.input) }).summary;

      const saved = await db.transaction(async (tx) => {
        const [scan] = await tx
          .insert(gritscoreScansTable)
          .values({
            userId: user.id,
            slug,
            displayName,
            headline: (body.headline || extraction.roles[0] || "").slice(0, 200) || null,
            status: "READY",
            resumeText: body.storeResume ? resumeText.slice(0, 60_000) : null,
            resumeStored: Boolean(body.storeResume),
            extracted: {
              skills: extraction.skills,
              roles: extraction.roles,
              items: extraction.items,
              links: extraction.links?.length ? extraction.links : harvestLinks(resumeText),
              summary,
            },
            summary,
            score: result.score,
            rawScore: result.rawScore,
            tier: result.tier,
            verificationTier,
            components: result.components,
            tips: pro ? buildTips(result, scoreItems) : null,
            isPublic: Boolean(body.isPublic),
            showExactScore: Boolean(body.isPublic),
            template: "violet",
            aiUsed: extractionOutcome.usedAi,
            abuseFlags: abuse.flags,
          })
          .returning();
        if (!scan) throw new Error("scan insert returned no row");

        const insertedItems = await tx
          .insert(gritscoreItemsTable)
          .values(
            combined.map((p, i) => ({
              scanId: scan.id,
              position: i,
              title: p.input.title,
              description: p.input.description,
              role: p.input.role ? String(p.input.role).slice(0, 160) : null,
              startDate: p.input.startDate ?? null,
              endDate: p.input.endDate ?? null,
              evidenceType: p.evidenceType,
              proofUrl: p.proofUrl,
              proofFileUrl: p.proofFileUrl,
              proofFileName: p.proofFileName,
              evidenceStatus: p.evidenceStatus,
              evidenceNote: p.evidenceNote.slice(0, 200),
              sourceRef: p.sourceRef ?? null,
              skills: scoreItems[i].skills ?? p.skills,
              hasQuantifiedImpact: scoreItems[i].hasQuantifiedImpact,
              impactNotes: p.sourceRef ? "" : extraction.items[i]?.impactNotes ?? "",
              complexity: scoreItems[i].complexity,
              clarity: scoreItems[i].clarity,
            })),
          )
          .returning();
        return { scan, items: insertedItems };
      });

      res.status(201).json({
        success: true,
        data: {
          scan: scanView(saved.scan, saved.items.length, pro),
          items: saved.items.map((item) => ({
            id: item.id,
            title: item.title,
            evidenceType: item.evidenceType,
            evidenceStatus: item.evidenceStatus,
            evidenceNote: item.evidenceNote,
            proofUrl: item.proofUrl,
          })),
          score: result.score,
          rawScore: pro ? result.rawScore : null,
          capped: result.capped,
          cap: pro ? result.cap : null,
          capReason: pro ? result.capReason : null,
          components: pro ? result.components : null,
          tips: pro ? buildTips(result, scoreItems) : null,
          abuseFlags: abuse.flags,
          aiUsed: extractionOutcome.usedAi,
          isPro: pro,
          limits: { freeScans: LIMITS.freeScans, proScans: LIMITS.proScans },
        },
      });
    } catch (err) {
      logger.error({ err }, "[gritscore] create scan failed");
      res.status(500).json({ success: false, message: "Could not build your card. Try again." });
    }
  },
);

// ---- Owner views -----------------------------------------------------------

router.get("/me", authenticate, gritDbGate, async (req: Request, res: Response): Promise<void> => {
  try {
    const scans = await Promise.all((await listScansForUser(req.user!.id)).map(ensureFreshScan));
    const proRow = await getActiveGritScorePro(req.user!.id);
    const pro = isProActive(proRow);
    res.json({
      success: true,
      data: {
        scans: scans.map((s) => scanView(s, s.extracted?.items?.length ?? 0, pro)),
        isPro: pro,
        proExpiresAt: proRow?.expiresAt ?? null,
        priceInr: GRITSCORE_PRO.priceInr,
        days: GRITSCORE_PRO.days,
        freeScans: LIMITS.freeScans,
        proScans: LIMITS.proScans,
      },
    });
  } catch (err) {
    logger.error({ err }, "[gritscore] me failed");
    res.status(500).json({ success: false, message: "Could not load your cards" });
  }
});

router.get("/scans/:id", authenticate, gritDbGate, async (req: Request, res: Response): Promise<void> => {
  try {
    const owned = await requireOwnScan(req, res);
    if (!owned) return;
    const scan = await ensureFreshScan(owned);
    const items = await listItems(scan.id);
    const referees = await listReferees(scan.id);
    const pro = await isOwnerPro(req.user!.id);
    const stats = await reviewStats(scan.id);
    const reviews = await listVisibleReviews(scan.id);
    res.json({
      success: true,
      data: {
        scan: scanView(scan, items.length, pro),
        summary: scan.summary,
        skills: topSkills(scan, items),
        roles: scan.extracted?.roles ?? [],
        links: publicLinks(scan, items),
        verificationNote: verificationLabel(scan.verificationTier),
        components: pro ? (scan.components as ScoreComponents | null) : null,
        tips: pro ? scan.tips ?? [] : null,
        abuseFlags: scan.abuseFlags ?? [],
        isPro: pro,
        templates: CARD_TEMPLATES.map((t) => ({ ...t, locked: t.pro && !pro })),
        items: items.map((item) => ({
          id: item.id,
          title: item.title,
          description: item.description,
          role: item.role,
          startDate: item.startDate,
          endDate: item.endDate,
          createdAt: item.createdAt,
          evidenceType: item.evidenceType,
          evidenceStatus: item.evidenceStatus,
          evidenceNote: item.evidenceNote,
          proofUrl: item.proofUrl,
          proofFileUrl: signedSensitiveUrl(item.proofFileUrl),
          proofFileName: item.proofFileName,
          skills: item.skills,
          hasQuantifiedImpact: item.hasQuantifiedImpact,
          complexity: item.complexity,
          clarity: item.clarity,
        })),
        referees: referees.map((r) => ({
          id: r.id,
          itemId: r.itemId,
          name: r.name,
          relation: r.relation,
          email: r.email ? r.email.replace(/^(.{2}).*(@.*)$/, "$1***$2") : null,
          phone: r.phone ? `***${r.phone.slice(-4)}` : null,
          status: isRefereeLinkExpired(r) ? "EXPIRED" : r.status,
          createdAt: r.createdAt,
          expiresAt: r.expiresAt,
          link: r.status === "PENDING" && !isRefereeLinkExpired(r) ? `${baseUrl()}/gritscore/referee?token=${r.token}` : null,
        })),
        reviews: { count: stats.count, average: stats.average, latest: reviews.slice(0, 5), items: reviews },
        // Card view tracking is Pro: free owners get a locked teaser, never the count.
        views: pro
          ? { locked: false, ...(await cardViewStats(scan.id)) }
          : { locked: true, count: null, lastViewedAt: null },
        priceInr: GRITSCORE_PRO.priceInr,
        days: GRITSCORE_PRO.days,
      },
    });
  } catch (err) {
    logger.error({ err }, "[gritscore] scan detail failed");
    res.status(500).json({ success: false, message: "Could not load this card" });
  }
});

router.patch("/scans/:id", authenticate, gritDbGate, writeLimiter, async (req: Request, res: Response): Promise<void> => {
  try {
    const scan = await requireOwnScan(req, res);
    if (!scan) return;
    const pro = await isOwnerPro(req.user!.id);
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (typeof req.body?.isPublic === "boolean") patch.isPublic = req.body.isPublic;
    if (typeof req.body?.showExactScore === "boolean") patch.showExactScore = req.body.showExactScore;
    if (typeof req.body?.displayName === "string") patch.displayName = req.body.displayName.trim().slice(0, 120) || scan.displayName;
    if (req.body?.portfolioLinks !== undefined) {
      const links = normalisePortfolioLinks(req.body.portfolioLinks);
      patch.portfolioLinks = links.length ? links : null;
    }

    if (req.body?.template !== undefined) {
      if (!isCardTemplate(req.body.template)) {
        res.status(400).json({ success: false, message: "Choose one of the available card designs." });
        return;
      }
      if (req.body.template !== DEFAULT_CARD_TEMPLATE && !pro) {
        res.status(402).json({
          success: false,
          code: "PAYWALL",
          message: "More card designs are part of GritScore Pro. Your free card keeps the Violet design.",
        });
        return;
      }
      patch.template = req.body.template;
    }

    if (req.body?.items !== undefined) {
      const parsed = contentBodySchema.safeParse({
        headline: req.body.headline,
        summary: req.body.summary,
        items: req.body.items,
      });
      if (!parsed.success) {
        res.status(400).json({
          success: false,
          message: parsed.error.issues[0]?.message || "Check the card content and try again.",
        });
        return;
      }
      Object.assign(patch, await applyContentEdit(scan, parsed.data, pro));
    } else {
      if (typeof req.body?.headline === "string") patch.headline = req.body.headline.trim().slice(0, 200) || null;
      if (typeof req.body?.summary === "string") patch.summary = req.body.summary.trim().slice(0, 1200) || null;
    }

    const [updated] = await db.update(gritscoreScansTable).set(patch).where(eq(gritscoreScansTable.id, scan.id)).returning();
    const ownerPro = await isOwnerPro(req.user!.id);
    res.json({ success: true, data: { scan: scanView(updated ?? scan, 0, ownerPro) } });
  } catch (err) {
    if (err instanceof ContentEditError) {
      res.status(err.status).json({ success: false, message: err.message });
      return;
    }
    logger.error({ err }, "[gritscore] patch failed");
    res.status(500).json({ success: false, message: "Could not update this card" });
  }
});

router.post("/scans/:id/photo", authenticate, gritDbGate, writeLimiter, runPhotoUpload, async (req: Request, res: Response): Promise<void> => {
  try {
    const scan = await requireOwnScan(req, res);
    if (!scan) return;
    const file = req.file;
    if (!file || !file.buffer?.length) {
      res.status(400).json({ success: false, message: "Choose a photo to upload" });
      return;
    }
    if (!looksLikeImage(file.buffer)) {
      res.status(400).json({ success: false, message: "That file is not a JPG, PNG or WebP image" });
      return;
    }
    const stored = await storeProofFile(file);
    const previous = safePhotoUrl(scan.photoUrl);
    const [updated] = await db
      .update(gritscoreScansTable)
      .set({ photoUrl: stored.url, updatedAt: new Date() })
      .where(eq(gritscoreScansTable.id, scan.id))
      .returning();
    removeLocalFile(previous);
    const ownerPro = await isOwnerPro(req.user!.id);
    res.json({ success: true, data: { scan: scanView(updated ?? scan, 0, ownerPro) } });
  } catch (err) {
    logger.error({ err }, "[gritscore] photo upload failed");
    res.status(500).json({ success: false, message: "Could not save that photo" });
  }
});

router.delete("/scans/:id/photo", authenticate, gritDbGate, writeLimiter, async (req: Request, res: Response): Promise<void> => {
  try {
    const scan = await requireOwnScan(req, res);
    if (!scan) return;
    const previous = safePhotoUrl(scan.photoUrl);
    const [updated] = await db
      .update(gritscoreScansTable)
      .set({ photoUrl: null, updatedAt: new Date() })
      .where(eq(gritscoreScansTable.id, scan.id))
      .returning();
    removeLocalFile(previous);
    const ownerPro = await isOwnerPro(req.user!.id);
    res.json({ success: true, data: { scan: scanView(updated ?? scan, 0, ownerPro) } });
  } catch (err) {
    logger.error({ err }, "[gritscore] photo remove failed");
    res.status(500).json({ success: false, message: "Could not remove that photo" });
  }
});

router.delete("/scans/:id", authenticate, gritDbGate, async (req: Request, res: Response): Promise<void> => {
  try {
    const scan = await requireOwnScan(req, res);
    if (!scan) return;
    const items = await listItems(scan.id);
    for (const item of items) removeLocalFile(item.proofFileUrl);
    removeLocalFile(safePhotoUrl(scan.photoUrl));
    await deleteScanData(scan);
    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    logger.error({ err }, "[gritscore] delete failed");
    res.status(500).json({ success: false, message: "Could not delete this card" });
  }
});

router.post("/scans/:id/recompute", authenticate, gritDbGate, writeLimiter, async (req: Request, res: Response): Promise<void> => {
  try {
    const scan = await requireOwnScan(req, res);
    if (!scan) return;
    const pro = await isOwnerPro(req.user!.id);
    if (!pro) {
      res.status(402).json({ success: false, code: "PAYWALL", message: "Rescans are a GritScore Pro feature." });
      return;
    }
    const { items } = await recomputeScan(scan);
    const fresh = await findScanById(scan.id);
    const config = await getScoreConfig();
    const input = await scoreInputWithTrust(scan.id, items.map(scoreInputFor), fresh?.verificationTier ?? scan.verificationTier);
    const result = computeScore(input, config);
    res.json({
      success: true,
      data: {
        scan: scanView(fresh ?? scan, items.length, pro),
        components: result.components,
        tips: buildTips(result, input.items),
        rawScore: result.rawScore,
        capped: result.capped,
        cap: result.cap,
        capReason: result.capReason,
      },
    });
  } catch (err) {
    logger.error({ err }, "[gritscore] recompute failed");
    res.status(500).json({ success: false, message: "Could not recompute this card" });
  }
});

// ---- Referees --------------------------------------------------------------

router.post("/scans/:id/referee", authenticate, gritDbGate, writeLimiter, async (req: Request, res: Response): Promise<void> => {
  try {
    const scan = await requireOwnScan(req, res);
    if (!scan) return;
    const pro = await isOwnerPro(req.user!.id);
    const existing = await listReferees(scan.id);
    const cap: number = pro ? LIMITS.maxRefereeInvites : 2;
    if (existing.filter((r) => !isRefereeLinkExpired(r)).length >= cap) {
      res.status(429).json({ success: false, message: `You can have ${cap} referee invite${cap === 1 ? "" : "s"} on this plan.` });
      return;
    }
    const itemId = String(req.body?.itemId || "");
    if (!/^[0-9a-f-]{36}$/i.test(itemId)) {
      res.status(400).json({ success: false, message: "Choose which work item the referee is confirming." });
      return;
    }
    const [item] = await db
      .select()
      .from(gritscoreItemsTable)
      .where(and(eq(gritscoreItemsTable.id, itemId), eq(gritscoreItemsTable.scanId, scan.id)))
      .limit(1);
    if (!item) {
      res.status(404).json({ success: false, message: "Work item not found" });
      return;
    }
    if (isBarterVerifiedItem(item)) {
      res.status(400).json({ success: false, message: "Barter verified on Grit&Gigs — no referee needed" });
      return;
    }
    const email = String(req.body?.email ?? "").trim().toLowerCase().slice(0, 255);
    const phone = String(req.body?.phone ?? "").trim().slice(0, 30);
    const name = String(req.body?.name ?? "").trim().slice(0, 120);
    const relation = normaliseRefereeRelation(req.body?.relation);
    if (name.length < 2) {
      res.status(400).json({ success: false, message: "Add the referee's name." });
      return;
    }
    if (!relation) {
      res.status(400).json({ success: false, message: "Choose how the referee knows your work: Client, Manager, Teammate or Other." });
      return;
    }
    if (!email && !phone) {
      res.status(400).json({ success: false, message: "Add a referee email or phone number." });
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ success: false, message: "That referee email does not look valid." });
      return;
    }
    const [owner] = await db
      .select({ email: usersTable.email, phone: usersTable.phone })
      .from(usersTable)
      .where(eq(usersTable.id, req.user!.id))
      .limit(1);
    if (isOwnRefereeContact({ email, phone }, { email: owner?.email ?? req.user!.email, phone: owner?.phone })) {
      res.status(400).json({ success: false, message: "You cannot be your own referee. Invite someone who saw the work." });
      return;
    }
    const duplicate = findDuplicateReferee(existing, { email, phone });
    if (duplicate) {
      res.status(409).json({
        success: false,
        message:
          duplicate.status === "DECLINED"
            ? "This person already declined for this card, so they cannot be invited again. Invite someone else."
            : duplicate.status === "CONFIRMED"
              ? "This person already confirmed work on this card."
              : "This person already has a pending referee invite for this card.",
      });
      return;
    }
    const token = crypto.randomBytes(24).toString("hex");
    const expiresAt = refereeExpiresAt();
    const [referee] = await db
      .insert(gritscoreRefereesTable)
      .values({ scanId: scan.id, itemId: item.id, token, name, relation, email: email || null, phone: phone || null, expiresAt })
      .returning();
    const link = `${baseUrl()}/gritscore/referee?token=${token}`;

    if (email) {
      void sendNotificationEmail(
        email,
        `Confirm a work item for ${scan.displayName || "a Grit&Gigs member"}`,
        `${scan.displayName || "A Grit&Gigs member"} listed "${item.title}" as work they did and named you, ${name} (${relation}), as a referee. Confirming takes one tap and needs no account. This link expires in 14 days. If this is not accurate, decline — that is just as useful.`,
        `/gritscore/referee?token=${token}`,
      ).catch((err: unknown) => logger.warn({ err }, "[gritscore] referee email failed"));
    }

    res.status(201).json({
      success: true,
      data: {
        referee: {
          id: referee?.id,
          name: referee?.name,
          relation: referee?.relation,
          email: referee?.email,
          status: referee?.status ?? "PENDING",
          expiresAt: referee?.expiresAt ?? expiresAt,
          link,
        },
        emailSent: Boolean(email),
      },
    });
  } catch (err) {
    logger.error({ err }, "[gritscore] referee invite failed");
    res.status(500).json({ success: false, message: "Could not create the referee link" });
  }
});

router.get("/referee/:token", gritDbGate, async (req: Request, res: Response): Promise<void> => {
  try {
    const token = String(req.params.token || "");
    if (!/^[a-f0-9]{32,64}$/i.test(token)) {
      res.status(404).json({ success: false, message: "This referee link is not valid" });
      return;
    }
    const [referee] = await db.select().from(gritscoreRefereesTable).where(eq(gritscoreRefereesTable.token, token)).limit(1);
    if (!referee) {
      res.status(404).json({ success: false, message: "This referee link is not valid" });
      return;
    }
    if (isRefereeLinkExpired(referee)) {
      res.status(410).json({ success: false, message: "This referee link has expired (links last 14 days). Ask the person who sent it for a new invite." });
      return;
    }
    const scan = await findScanById(referee.scanId);
    const [item] = referee.itemId
      ? await db.select().from(gritscoreItemsTable).where(eq(gritscoreItemsTable.id, referee.itemId)).limit(1)
      : [];
    res.json({
      success: true,
      data: {
        status: referee.status,
        refereeName: referee.name,
        refereeRelation: referee.relation,
        expiresAt: referee.expiresAt,
        ownerName: scan?.displayName ?? "A Grit&Gigs member",
        itemTitle: item?.title ?? "a work item",
        itemDescription: item?.description ?? "",
        itemRole: item?.role ?? null,
        respondedAt: referee.respondedAt,
      },
    });
  } catch (err) {
    logger.error({ err }, "[gritscore] referee read failed");
    res.status(500).json({ success: false, message: "Could not load this request" });
  }
});

router.post("/referee/:token", gritDbGate, reviewLimiter, async (req: Request, res: Response): Promise<void> => {
  try {
    const token = String(req.params.token || "");
    const decision = String(req.body?.decision || "").toUpperCase();
    if (decision !== "CONFIRM" && decision !== "DECLINE") {
      res.status(400).json({ success: false, message: "Choose Confirm or Decline." });
      return;
    }
    const [referee] = await db.select().from(gritscoreRefereesTable).where(eq(gritscoreRefereesTable.token, token)).limit(1);
    if (!referee) {
      res.status(404).json({ success: false, message: "This referee link is not valid" });
      return;
    }
    if (referee.status !== "PENDING") {
      res.status(409).json({ success: false, message: `You already responded (${referee.status.toLowerCase()}).` });
      return;
    }
    if (isRefereeLinkExpired(referee)) {
      res.status(410).json({ success: false, message: "This referee link has expired (links last 14 days). Ask the person who sent it for a new invite." });
      return;
    }
    await db
      .update(gritscoreRefereesTable)
      .set({ status: decision === "CONFIRM" ? "CONFIRMED" : "DECLINED", respondedAt: new Date() })
      .where(eq(gritscoreRefereesTable.id, referee.id));

    const scan = await findScanById(referee.scanId);
    if (scan) {
      const { items } = await recomputeScan(scan);
      const fresh = await findScanById(scan.id);
      await db.insert(notificationsTable).values({
        userId: scan.userId,
        type: decision === "CONFIRM" ? "GRITSCORE_REFEREE_CONFIRMED" : "GRITSCORE_REFEREE_DECLINED",
        title: decision === "CONFIRM" ? "A referee confirmed your work" : "A referee declined to confirm",
        message:
          decision === "CONFIRM"
            ? `Your card is now ${verificationLabel(fresh?.verificationTier ?? "third_party_confirmed")} and the self-reported cap is lifted.`
            : "A referee declined one work item. You can invite someone else from the card.",
        linkUrl: `/gritscore?card=${scan.id}`,
      });
      res.json({
        success: true,
        data: {
          decision,
          verificationTier: fresh?.verificationTier ?? scan.verificationTier,
          itemCount: items.length,
        },
      });
      return;
    }
    res.json({ success: true, data: { decision } });
  } catch (err) {
    logger.error({ err }, "[gritscore] referee response failed");
    res.status(500).json({ success: false, message: "Could not record your response" });
  }
});

// ---- Public card -----------------------------------------------------------

async function publicPayload(scan: GritScoreScan, viewerId: string | null): Promise<Record<string, unknown> | null> {
  if (!scan.isPublic) return null;
  const items = await listItems(scan.id);
  const ownerPro = await isOwnerPro(scan.userId);
  const verifiedItems = items.filter((i) => i.evidenceStatus === "ok").length;
  const showExact = canShowExactScore({ showExactScore: scan.showExactScore, score: scan.score });
  const stats = await reviewStats(scan.id);
  const reviews = await listVisibleReviews(scan.id);
  const referees = await listReferees(scan.id);
  const confirmed = referees.filter((r) => r.status === "CONFIRMED").length;
  return {
    scan: {
      slug: scan.slug,
      displayName: scan.displayName || "Grit&Gigs member",
      headline: scan.headline,
      tier: scan.tier,
      verificationTier: scan.verificationTier,
      verificationLabel: verificationLabel(scan.verificationTier),
      score: showExact ? scan.score : null,
      scoreHidden: !showExact,
      summary: scan.summary,
      skills: topSkills(scan, items).slice(0, 8),
      roles: scan.extracted?.roles?.slice(0, 5) ?? [],
      template: cardTemplate(scan, ownerPro),
      photoUrl: safePhotoUrl(scan.photoUrl),
      isProCard: ownerPro,
      // Hire-me is a Pro feature: only Pro cards expose a message target.
      hireMe: { enabled: ownerPro, ownerId: ownerPro ? scan.userId : null },
      watermark: !ownerPro,
      confirmedReferees: confirmed,
      referees: referees
        .filter((r) => r.status === "CONFIRMED" && r.name)
        .map((r) => ({ name: r.name, relation: r.relation })),
      checkedItems: verifiedItems,
      itemCount: items.length,
      createdAt: scan.createdAt,
      updatedAt: scan.updatedAt,
      publicUrl: `${baseUrl()}/score/${scan.slug}`,
    },
    links: publicLinks(scan, items),
    items: items.slice(0, 8).map((item) => ({
      title: item.title,
      description: item.evidenceStatus === "ok" ? item.description.slice(0, 500) : item.description.slice(0, 260),
      role: item.role,
      startDate: item.startDate,
      endDate: item.endDate,
      createdAt: item.createdAt,
      evidenceType: item.evidenceType,
      evidenceStatus: item.evidenceStatus,
      evidenceNote: item.evidenceNote,
      skills: (item.skills ?? []).slice(0, 8),
      proofUrl: item.evidenceStatus === "ok" || item.evidenceStatus === "blocked" ? item.proofUrl : null,
      proofFileUrl: signedSensitiveUrl(item.proofFileUrl),
      proofFileName: item.proofFileName,
      proofLabel: item.proofUrl ? proofLabel(item.proofUrl) : item.proofFileName ? "Attached file" : null,
    })),
    reviews: {
      count: stats.count,
      average: stats.average,
      items: reviews.map((r) => ({
        id: r.id,
        name: r.reviewerName,
        stars: r.stars,
        comment: r.comment,
        createdAt: r.createdAt,
      })),
      canReview: viewerId !== scan.userId,
    },
    disclaimer: PUBLIC_LABELS.disclaimer,
    license: PUBLIC_LABELS.scoreName,
    pro: {
      priceInr: GRITSCORE_PRO.priceInr,
      days: GRITSCORE_PRO.days,
      watermark: !ownerPro,
      active: ownerPro,
    },
  };
}

router.get("/public/:slug", optionalAuth, gritDbGate, async (req: Request, res: Response): Promise<void> => {
  try {
    const found = await findScanBySlug(String(req.params.slug || ""));
    if (!found) {
      res.status(404).json({ success: false, message: "This scorecard does not exist or is private." });
      return;
    }
    const scan = await ensureFreshScan(found);
    const payload = await publicPayload(scan, req.user?.id ?? null);
    if (!payload) {
      res.status(404).json({ success: false, message: "This scorecard does not exist or is private." });
      return;
    }
    // View tracking (Pro): count non-owner views; notify the Pro owner at
    // most once a day so a shared link cannot spam their notifications.
    if (req.user?.id !== scan.userId) {
      try {
        const viewerHash = req.user?.id ? `user:${req.user.id}` : `ip:${ipHash(req)}`;
        const view = await recordCardView(scan.id, viewerHash);
        if (view.counted && (await isOwnerPro(scan.userId))) {
          const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
          const [recentNote] = await db
            .select({ id: notificationsTable.id })
            .from(notificationsTable)
            .where(
              and(
                eq(notificationsTable.userId, scan.userId),
                eq(notificationsTable.type, "GRITSCORE_CARD_VIEW"),
                gt(notificationsTable.createdAt, since),
              ),
            )
            .limit(1);
          if (!recentNote) {
            await db.insert(notificationsTable).values({
              userId: scan.userId,
              type: "GRITSCORE_CARD_VIEW",
              title: "Someone viewed your GritScore card",
              message: `Your card has ${view.count} view${view.count === 1 ? "" : "s"} so far.`,
              linkUrl: `/gritscore?card=${scan.id}`,
            });
          }
        }
      } catch (err) {
        logger.warn({ err }, "[gritscore] card view tracking failed");
      }
    }
    res.json({ success: true, data: payload });
  } catch (err) {
    logger.error({ err }, "[gritscore] public read failed");
    res.status(500).json({ success: false, message: "Could not load this scorecard" });
  }
});

router.post("/public/:slug/reviews", optionalAuth, gritDbGate, reviewLimiter, async (req: Request, res: Response): Promise<void> => {
  try {
    const scan = await findScanBySlug(String(req.params.slug || ""));
    if (!scan || !scan.isPublic) {
      res.status(404).json({ success: false, message: "This scorecard is not available for reviews." });
      return;
    }
    if (req.user?.id === scan.userId) {
      res.status(403).json({ success: false, message: "You cannot review your own scorecard." });
      return;
    }
    const stars = Number(req.body?.stars);
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
      res.status(400).json({ success: false, message: "Choose a rating from 1 to 5 stars." });
      return;
    }
    const comment = String(req.body?.comment ?? "").trim().slice(0, 800);
    const name = String(req.body?.reviewerName ?? req.body?.name ?? "").trim().slice(0, 120);
    const reviewerName = name || ownerName(req.user, "Anonymous visitor");
    if (!reviewerName) {
      res.status(400).json({ success: false, message: "Add your name with the review." });
      return;
    }
    const email = String(req.body?.reviewerEmail ?? "").trim().toLowerCase().slice(0, 255) || null;
    const hash = ipHash(req);

    if (req.user) {
      const [existing] = await db
        .select({ id: gritscoreReviewsTable.id })
        .from(gritscoreReviewsTable)
        .where(and(eq(gritscoreReviewsTable.scanId, scan.id), eq(gritscoreReviewsTable.reviewerUserId, req.user.id)))
        .limit(1);
      if (existing) {
        res.status(409).json({ success: false, message: "You have already reviewed this scorecard." });
        return;
      }
    } else {
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const [recent] = await db
        .select({ id: gritscoreReviewsTable.id })
        .from(gritscoreReviewsTable)
        .where(and(eq(gritscoreReviewsTable.scanId, scan.id), eq(gritscoreReviewsTable.ipHash, hash), gt(gritscoreReviewsTable.createdAt, since)))
        .limit(1);
      if (recent) {
        res.status(429).json({ success: false, message: "A review from this connection was already added today." });
        return;
      }
    }

    await db.insert(gritscoreReviewsTable).values({
      scanId: scan.id,
      reviewerUserId: req.user?.id ?? null,
      reviewerName,
      reviewerEmail: email,
      stars,
      comment: comment || null,
      status: "VISIBLE",
      ipHash: hash,
    });
    await db.insert(notificationsTable).values({
      userId: scan.userId,
      type: "GRITSCORE_REVIEW",
      title: `${stars}-star review on your scorecard`,
      message: `${reviewerName} rated your card ${stars}/5${comment ? `: "${comment.slice(0, 120)}"` : ""}.`,
      linkUrl: `/gritscore?card=${scan.id}`,
    });
    await recomputeScan(scan).catch((err) => logger.warn({ err }, "[gritscore] review recompute failed"));
    const stats = await reviewStats(scan.id);
    res.status(201).json({ success: true, data: { count: stats.count, average: stats.average } });
  } catch (err) {
    logger.error({ err }, "[gritscore] review create failed");
    res.status(500).json({ success: false, message: "Could not add your review" });
  }
});

// ---- Pro features: hire-me + WhatsApp share --------------------------------

/** Hire-me gate: only Pro cards can be hired from. Returns the message
 *  request URL; the existing message-request rules apply from there. */
router.post("/public/:slug/hire", authenticate, gritDbGate, async (req: Request, res: Response): Promise<void> => {
  try {
    const scan = await findScanBySlug(String(req.params.slug || ""));
    if (!scan || !scan.isPublic) {
      res.status(404).json({ success: false, message: "This scorecard does not exist or is private." });
      return;
    }
    if (req.user!.id === scan.userId) {
      res.status(400).json({ success: false, message: "This is your own card." });
      return;
    }
    if (!(await isOwnerPro(scan.userId))) {
      res.status(402).json({ success: false, code: "PAYWALL", message: "Hire-me is a GritScore Pro feature on this card." });
      return;
    }
    res.json({ success: true, data: { messageUrl: `/messages.html?to=${encodeURIComponent(scan.userId)}` } });
  } catch (err) {
    logger.error({ err }, "[gritscore] hire failed");
    res.status(500).json({ success: false, message: "Could not open messaging" });
  }
});

/** One-tap WhatsApp share payload (Pro only): card image + link + text. */
router.get("/scans/:id/whatsapp-share", authenticate, gritDbGate, async (req: Request, res: Response): Promise<void> => {
  try {
    const owned = await requireOwnScan(req, res);
    if (!owned) return;
    if (!(await isOwnerPro(req.user!.id))) {
      res.status(402).json({ success: false, code: "PAYWALL", message: "WhatsApp card sharing is a GritScore Pro feature." });
      return;
    }
    const scan = await ensureFreshScan(owned);
    const publicUrl = `${baseUrl()}/score/${scan.slug}`;
    const scoreText = scan.score != null ? `My GritScore is ${scan.score}/900. ` : "";
    const text = `${scoreText}Proof, not claims — see my scorecard: ${publicUrl}`;
    res.json({
      success: true,
      data: {
        text,
        publicUrl,
        imageUrl: `${baseUrl()}/api/gritscore/public/${encodeURIComponent(scan.slug)}/card.png`,
        whatsappUrl: `https://wa.me/?text=${encodeURIComponent(text)}`,
      },
    });
  } catch (err) {
    logger.error({ err }, "[gritscore] whatsapp share failed");
    res.status(500).json({ success: false, message: "Could not prepare the share" });
  }
});

// ---- Share images ----------------------------------------------------------

router.get("/public/:slug/card.png", gritDbGate, async (req: Request, res: Response): Promise<void> => {
  try {
    const found = await findScanBySlug(String(req.params.slug || ""));
    if (!found || !found.isPublic) {
      res.status(404).json({ success: false, message: "Card not found" });
      return;
    }
    const scan = await ensureFreshScan(found);
    const items = await listItems(scan.id);
    const pro = await isOwnerPro(scan.userId);
    const png = await renderCardPng(await buildCardData(scan, items, { ownerView: false, isPro: pro }));
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=300, s-maxage=300");
    res.send(png);
  } catch (err) {
    logger.error({ err }, "[gritscore] public png failed");
    res.status(500).json({ success: false, message: "Could not render the card" });
  }
});

router.get("/public/:slug/card.pdf", gritDbGate, async (req: Request, res: Response): Promise<void> => {
  try {
    const found = await findScanBySlug(String(req.params.slug || ""));
    if (!found || !found.isPublic) {
      res.status(404).json({ success: false, message: "Card not found" });
      return;
    }
    const scan = await ensureFreshScan(found);
    const pro = await isOwnerPro(scan.userId);
    if (!pro) {
      res.status(402).json({ success: false, code: "PAYWALL", message: "PDF export is a GritScore Pro feature." });
      return;
    }
    const items = await listItems(scan.id);
    const pdf = await renderCardPdf(await buildCardData(scan, items, { ownerView: false, isPro: true }));
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="gritscore-${scan.slug}.pdf"`);
    res.setHeader("Cache-Control", "public, max-age=300, s-maxage=300");
    res.send(pdf);
  } catch (err) {
    logger.error({ err }, "[gritscore] public pdf failed");
    res.status(500).json({ success: false, message: "Could not render the PDF" });
  }
});

router.get("/scans/:id/card.png", authenticate, gritDbGate, async (req: Request, res: Response): Promise<void> => {
  try {
    const owned = await requireOwnScan(req, res);
    if (!owned) return;
    const scan = await ensureFreshScan(owned);
    const items = await listItems(scan.id);
    const pro = await isOwnerPro(req.user!.id);
    // Download image = the real card, front and back side by side.
    const png = await renderCardDownloadPng(await buildCardData(scan, items, { ownerView: true, isPro: pro }));
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "private, max-age=60");
    res.send(png);
  } catch (err) {
    logger.error({ err }, "[gritscore] owner png failed");
    res.status(500).json({ success: false, message: "Could not render the card" });
  }
});

router.get("/scans/:id/card.pdf", authenticate, gritDbGate, async (req: Request, res: Response): Promise<void> => {
  try {
    const owned = await requireOwnScan(req, res);
    if (!owned) return;
    const scan = await ensureFreshScan(owned);
    const pro = await isOwnerPro(req.user!.id);
    if (!pro) {
      res.status(402).json({ success: false, code: "PAYWALL", message: "PDF export is a GritScore Pro feature." });
      return;
    }
    const items = await listItems(scan.id);
    const pdf = await renderCardPdf(await buildCardData(scan, items, { ownerView: true, isPro: true }));
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="gritscore-${scan.slug}.pdf"`);
    res.send(pdf);
  } catch (err) {
    logger.error({ err }, "[gritscore] owner pdf failed");
    res.status(500).json({ success: false, message: "Could not render the PDF" });
  }
});

// ---- Razorpay: ₹99 / 30 days ----------------------------------------------

function razorpayConfigured(): boolean {
  return Boolean(RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET);
}

router.get("/pro/status", authenticate, gritDbGate, async (req: Request, res: Response): Promise<void> => {
  try {
    const entitlement = await getActiveGritScorePro(req.user!.id);
    res.json({
      success: true,
      data: {
        isPro: isProActive(entitlement),
        expiresAt: entitlement?.expiresAt ?? null,
        priceInr: GRITSCORE_PRO.priceInr,
        days: GRITSCORE_PRO.days,
        name: GRITSCORE_PRO.name,
      },
    });
  } catch (err) {
    logger.error({ err }, "[gritscore] pro status failed");
    res.status(500).json({ success: false, message: "Could not load GritScore Pro status" });
  }
});

router.post("/pro/order", authenticate, gritDbGate, purchaseLimiter, async (req: Request, res: Response): Promise<void> => {
  try {
    if (!razorpayConfigured()) {
      res.status(503).json({ success: false, message: "Payment gateway not configured" });
      return;
    }
    const active = await getActiveGritScorePro(req.user!.id);
    if (isProActive(active)) {
      res.status(409).json({ success: false, message: "GritScore Pro is already active on your account." });
      return;
    }
    const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString("base64");
    const rzResp = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: Math.round(GRITSCORE_PRO.priceInr * 100),
        currency: "INR",
        receipt: `gritscore_${Date.now()}`,
        notes: { purpose: "gritscore_pro" },
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!rzResp.ok) {
      res.status(502).json({ success: false, message: "Could not start checkout" });
      return;
    }
    const order = (await rzResp.json()) as { id: string };
    await createGritScorePendingOrder(req.user!.id, order.id);
    res.json({ success: true, data: { order, key: RAZORPAY_KEY_ID, priceInr: GRITSCORE_PRO.priceInr } });
  } catch (err) {
    logger.error({ err }, "[gritscore] pro order failed");
    const timedOut = (err as { name?: string }).name === "TimeoutError";
    res.status(502).json({ success: false, message: timedOut ? "Payment gateway timed out. Try again." : "Could not start checkout" });
  }
});

router.post("/pro/verify", authenticate, gritDbGate, purchaseLimiter, async (req: Request, res: Response): Promise<void> => {
  try {
    if (!razorpayConfigured()) {
      res.status(503).json({ success: false, message: "Payment gateway not configured" });
      return;
    }
    const { razorpayOrderId, razorpayPaymentId } = (req.body ?? {}) as { razorpayOrderId?: string; razorpayPaymentId?: string };
    if (!razorpayOrderId || !razorpayPaymentId) {
      res.status(400).json({ success: false, message: "Missing payment details" });
      return;
    }
    const txn = await findGritScoreOrder(razorpayOrderId, req.user!.id);
    if (!txn) {
      res.status(404).json({ success: false, message: "Payment order not found" });
      return;
    }
    if (txn.status === "COMPLETED") {
      res.json({ success: true, message: "Already processed" });
      return;
    }
    const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString("base64");
    const pmtResp = await fetch(`https://api.razorpay.com/v1/payments/${razorpayPaymentId}`, {
      headers: { Authorization: `Basic ${auth}` },
      signal: AbortSignal.timeout(15000),
    });
    if (!pmtResp.ok) {
      res.status(502).json({ success: false, message: "Unable to verify payment with Razorpay" });
      return;
    }
    const payment = (await pmtResp.json()) as { status: string; amount: number; order_id: string };
    if (payment.status !== "captured" || payment.order_id !== razorpayOrderId || payment.amount !== Math.round(GRITSCORE_PRO.priceInr * 100)) {
      res.status(400).json({ success: false, message: "Payment could not be confirmed" });
      return;
    }
    const result = await completeGritScoreOrder(req.user!.id, razorpayOrderId, razorpayPaymentId);
    if (result.ok) {
      await notifyGritScorePro(req.user!.id, result.entitlement.expiresAt);
      void trackPurchase({
        eventId: razorpayPaymentId,
        value: GRITSCORE_PRO.priceInr,
        currency: "INR",
        email: req.user!.email,
        clientIp: req.ip,
        userAgent: req.headers["user-agent"] ?? null,
        sourceUrl: `${baseUrl()}/gritscore`,
      });
      res.status(201).json({
        success: true,
        data: { isPro: true, expiresAt: result.entitlement.expiresAt, priceInr: GRITSCORE_PRO.priceInr },
      });
      return;
    }
    if (result.reason === "already-active") {
      res.status(409).json({ success: false, message: "GritScore Pro is already active on your account." });
      return;
    }
    res.json({ success: true, message: "Already processed" });
  } catch (err) {
    logger.error({ err }, "[gritscore] pro verify failed");
    const timedOut = (err as { name?: string }).name === "TimeoutError";
    res.status(502).json({ success: false, message: timedOut ? "Payment gateway timed out. Try again." : "Verification failed" });
  }
});

// ---- Admin -----------------------------------------------------------------

/** One aggregate call for the main /admin overview strip: how many cards
 *  exist, how many are public, how many Pro entitlements are live, how much
 *  Pro revenue has actually been captured, and what needs attention. */
router.get("/admin/overview", adminGuard, gritDbGate, async (_req: Request, res: Response): Promise<void> => {
  try {
    const now = new Date();
    const [scanAgg] = await db
      .select({
        scans: sql<number>`count(*)::int`,
        publicScans: sql<number>`count(*) filter (where ${gritscoreScansTable.isPublic})::int`,
      })
      .from(gritscoreScansTable);
    const [proAgg] = await db
      .select({
        proActive: sql<number>`count(*) filter (where ${gritscoreEntitlementsTable.status} = 'ACTIVE' and ${gritscoreEntitlementsTable.expiresAt} > ${now})::int`,
      })
      .from(gritscoreEntitlementsTable)
      .where(eq(gritscoreEntitlementsTable.kind, "GRITSCORE_PRO"));
    const [refAgg] = await db
      .select({
        refereesPending: sql<number>`count(*) filter (where ${gritscoreRefereesTable.status} = 'PENDING')::int`,
      })
      .from(gritscoreRefereesTable);
    const [orderAgg] = await db
      .select({
        pendingOrders: sql<number>`count(*) filter (where ${transactionsTable.status} = 'PENDING')::int`,
        revenueInr: sql<number>`coalesce(sum(${transactionsTable.amount}) filter (where ${transactionsTable.status} = 'COMPLETED'), 0)::int`,
      })
      .from(transactionsTable)
      .where(and(eq(transactionsTable.type, "SUBSCRIPTION"), ilike(transactionsTable.description, "GRITSCORE_PRO:%")));

    res.json({
      success: true,
      data: {
        scans: Number(scanAgg?.scans ?? 0),
        publicScans: Number(scanAgg?.publicScans ?? 0),
        proActive: Number(proAgg?.proActive ?? 0),
        refereesPending: Number(refAgg?.refereesPending ?? 0),
        pendingOrders: Number(orderAgg?.pendingOrders ?? 0),
        revenueInr: Number(orderAgg?.revenueInr ?? 0),
      },
    });
  } catch (err) {
    logger.error({ err }, "[gritscore] admin overview failed");
    res.status(500).json({ success: false, message: "Could not load overview" });
  }
});

/** Pro oversight: who is active, when it expires, and every GritScore order in
 *  the ledger. Paid activation happens through Razorpay; admins can also
 *  grant/revoke below for testing and support. */
router.get("/admin/pro", adminGuard, gritDbGate, async (_req: Request, res: Response): Promise<void> => {
  try {
    const entitlements = await db
      .select({
        id: gritscoreEntitlementsTable.id,
        userId: gritscoreEntitlementsTable.userId,
        status: gritscoreEntitlementsTable.status,
        pricePaidInr: gritscoreEntitlementsTable.pricePaidInr,
        startedAt: gritscoreEntitlementsTable.startedAt,
        expiresAt: gritscoreEntitlementsTable.expiresAt,
        email: usersTable.email,
        firstName: usersTable.firstName,
        lastName: usersTable.lastName,
      })
      .from(gritscoreEntitlementsTable)
      .leftJoin(usersTable, eq(usersTable.id, gritscoreEntitlementsTable.userId))
      .where(eq(gritscoreEntitlementsTable.kind, "GRITSCORE_PRO"))
      .orderBy(desc(gritscoreEntitlementsTable.startedAt))
      .limit(100);

    const orders = await db
      .select({
        id: transactionsTable.id,
        userId: transactionsTable.userId,
        amount: transactionsTable.amount,
        status: transactionsTable.status,
        description: transactionsTable.description,
        gatewayOrderId: transactionsTable.gatewayOrderId,
        gatewayTxnId: transactionsTable.gatewayTxnId,
        createdAt: transactionsTable.createdAt,
        email: usersTable.email,
        firstName: usersTable.firstName,
        lastName: usersTable.lastName,
      })
      .from(transactionsTable)
      .leftJoin(usersTable, eq(usersTable.id, transactionsTable.userId))
      .where(and(eq(transactionsTable.type, "SUBSCRIPTION"), ilike(transactionsTable.description, "GRITSCORE_PRO:%")))
      .orderBy(desc(transactionsTable.createdAt))
      .limit(100);

    res.json({ success: true, data: { entitlements, orders } });
  } catch (err) {
    logger.error({ err }, "[gritscore] admin pro list failed");
    res.status(500).json({ success: false, message: "Could not load Pro data" });
  }
});

/** Admin grant/revoke for testing and support. Grant creates or extends the
 *  single ACTIVE entitlement (unique index on user+kind where ACTIVE);
 *  pricePaidInr 0 marks it as not a purchase. */
async function findUserByEmail(email: string) {
  const escaped = email.replace(/[%_\\]/g, (c) => "\\" + c);
  const rows = await db
    .select({ id: usersTable.id, email: usersTable.email })
    .from(usersTable)
    .where(ilike(usersTable.email, escaped))
    .limit(1);
  return rows[0] ?? null;
}

router.post("/admin/pro/grant", adminGuard, gritDbGate, async (req: Request, res: Response): Promise<void> => {
  try {
    const email = String(req.body?.email ?? "").trim().toLowerCase();
    const daysRaw = req.body?.days === undefined ? 30 : Number(req.body.days);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ success: false, message: "Enter a valid email" });
      return;
    }
    if (!Number.isFinite(daysRaw) || daysRaw < 1 || daysRaw > 365) {
      res.status(400).json({ success: false, message: "Days must be between 1 and 365" });
      return;
    }
    const days = Math.floor(daysRaw);
    const user = await findUserByEmail(email);
    if (!user) {
      res.status(404).json({ success: false, message: "No account with that email" });
      return;
    }
    const now = new Date();
    const [existing] = await db
      .select()
      .from(gritscoreEntitlementsTable)
      .where(and(
        eq(gritscoreEntitlementsTable.userId, user.id),
        eq(gritscoreEntitlementsTable.kind, "GRITSCORE_PRO"),
        eq(gritscoreEntitlementsTable.status, "ACTIVE"),
      ))
      .limit(1);
    let expiresAt: Date;
    if (existing) {
      const base = existing.expiresAt.getTime() > now.getTime() ? existing.expiresAt : now;
      expiresAt = new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
      await db
        .update(gritscoreEntitlementsTable)
        .set({ expiresAt, pricePaidInr: existing.pricePaidInr })
        .where(eq(gritscoreEntitlementsTable.id, existing.id));
    } else {
      expiresAt = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
      await db.insert(gritscoreEntitlementsTable).values({
        userId: user.id,
        kind: "GRITSCORE_PRO",
        status: "ACTIVE",
        pricePaidInr: 0,
        startedAt: now,
        expiresAt,
      });
    }
    res.json({ success: true, data: { email: user.email, isPro: true, expiresAt } });
  } catch (err) {
    logger.error({ err }, "[gritscore] admin pro grant failed");
    res.status(500).json({ success: false, message: "Could not grant Pro" });
  }
});

router.post("/admin/pro/revoke", adminGuard, gritDbGate, async (req: Request, res: Response): Promise<void> => {
  try {
    const email = String(req.body?.email ?? "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ success: false, message: "Enter a valid email" });
      return;
    }
    const user = await findUserByEmail(email);
    if (!user) {
      res.status(404).json({ success: false, message: "No account with that email" });
      return;
    }
    const now = new Date();
    await db
      .update(gritscoreEntitlementsTable)
      .set({ status: "REVOKED", expiresAt: now })
      .where(and(
        eq(gritscoreEntitlementsTable.userId, user.id),
        eq(gritscoreEntitlementsTable.kind, "GRITSCORE_PRO"),
        eq(gritscoreEntitlementsTable.status, "ACTIVE"),
      ));
    res.json({ success: true, data: { email: user.email, isPro: false, expiresAt: now } });
  } catch (err) {
    logger.error({ err }, "[gritscore] admin pro revoke failed");
    res.status(500).json({ success: false, message: "Could not revoke Pro" });
  }
});

router.get("/admin/scans", adminGuard, gritDbGate, async (req: Request, res: Response): Promise<void> => {
  try {
    const q = String(req.query.q ?? "").trim().slice(0, 80);
    const page = Math.max(1, Number(req.query.page) || 1);
    const perPage = 25;
    const where = q
      ? or(ilike(gritscoreScansTable.displayName, `%${q}%`), ilike(gritscoreScansTable.slug, `%${q}%`))
      : undefined;
    const rows = await db
      .select({
        id: gritscoreScansTable.id,
        slug: gritscoreScansTable.slug,
        displayName: gritscoreScansTable.displayName,
        score: gritscoreScansTable.score,
        rawScore: gritscoreScansTable.rawScore,
        tier: gritscoreScansTable.tier,
        verificationTier: gritscoreScansTable.verificationTier,
        isPublic: gritscoreScansTable.isPublic,
        aiUsed: gritscoreScansTable.aiUsed,
        abused: sql<number>`jsonb_array_length(${gritscoreScansTable.abuseFlags})`,
        createdAt: gritscoreScansTable.createdAt,
      })
      .from(gritscoreScansTable)
      .where(where)
      .orderBy(desc(gritscoreScansTable.createdAt))
      .limit(perPage)
      .offset((page - 1) * perPage);
    res.json({ success: true, data: { scans: rows, page, perPage } });
  } catch (err) {
    logger.error({ err }, "[gritscore] admin list failed");
    res.status(500).json({ success: false, message: "Could not list scans" });
  }
});

router.get("/admin/scans/:id", adminGuard, gritDbGate, async (req: Request, res: Response): Promise<void> => {
  try {
    const found = await findScanById(String(req.params.id || ""));
    if (!found) {
      res.status(404).json({ success: false, message: "Scan not found" });
      return;
    }
    const scan = await ensureFreshScan(found);
    const items = await listItems(scan.id);
    const referees = await listReferees(scan.id);
    const reviews = await db
      .select()
      .from(gritscoreReviewsTable)
      .where(eq(gritscoreReviewsTable.scanId, scan.id))
      .orderBy(desc(gritscoreReviewsTable.createdAt));
    const config = await getScoreConfig();
    const input = await scoreInputWithTrust(scan.id, items.map(scoreInputFor), scan.verificationTier);
    const result = computeScore(input, config);
    res.json({
      success: true,
      data: {
        scan,
        items,
        referees,
        reviews,
        computed: result,
        abuseFlags: scan.abuseFlags ?? [],
        aiUsed: scan.aiUsed,
      },
    });
  } catch (err) {
    logger.error({ err }, "[gritscore] admin detail failed");
    res.status(500).json({ success: false, message: "Could not load scan" });
  }
});

router.post("/admin/scans/:id/recompute", adminGuard, gritDbGate, async (req: Request, res: Response): Promise<void> => {
  try {
    const scan = await findScanById(String(req.params.id || ""));
    if (!scan) {
      res.status(404).json({ success: false, message: "Scan not found" });
      return;
    }
    await recomputeScan(scan);
    const fresh = await findScanById(scan.id);
    res.json({ success: true, data: { scan: fresh } });
  } catch (err) {
    logger.error({ err }, "[gritscore] admin recompute failed");
    res.status(500).json({ success: false, message: "Could not recompute" });
  }
});

router.get("/admin/config", adminGuard, gritDbGate, async (_req: Request, res: Response): Promise<void> => {
  try {
    const config = await getScoreConfig();
    res.json({
      success: true,
      data: {
        weights: config.weights,
        defaults: mergeWeights(null),
        caps: config.caps,
        tiers: config.tiers,
        evidenceValue: config.evidenceValue,
        saturateAfter: config.saturateAfter,
        priceInr: GRITSCORE_PRO.priceInr,
        days: GRITSCORE_PRO.days,
      },
    });
  } catch (err) {
    logger.error({ err }, "[gritscore] admin config failed");
    res.status(500).json({ success: false, message: "Could not load config" });
  }
});

router.patch("/admin/config", adminGuard, gritDbGate, async (req: Request, res: Response): Promise<void> => {
  try {
    const weights = validateWeights(req.body?.weights);
    if (!weights) {
      res.status(400).json({ success: false, message: "Weights must be five non-negative numbers that sum to 1." });
      return;
    }
    const saved = await saveScoreWeights(weights);
    res.json({ success: true, data: { weights: saved } });
  } catch (err) {
    logger.error({ err }, "[gritscore] admin config write failed");
    res.status(500).json({ success: false, message: "Could not save config" });
  }
});

export { router as gritscoreRouter };


