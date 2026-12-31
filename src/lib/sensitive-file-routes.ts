import type { Request, Response, NextFunction } from "express";
import path from "node:path";
import fs from "node:fs";
import jwt from "jsonwebtoken";
import { eq } from "drizzle-orm";
import { db, kycDocumentsTable, usersTable } from "../db";
import { gritscoreItemsTable, gritscoreScansTable } from "../gritscore/schema";
import { PROJECT_ROOT } from "./root";
import { isAdminKeyValid } from "../middlewares/adminAuth";
import { sensitiveKindOf, verifySensitiveToken } from "./sensitive-files";

// Serves sensitive files (KYC / resumes / GritScore proof) only to people
// allowed to see them:
//  - signed short-lived URLs handed out by API responses (/api/files/view)
//  - old /uploads/<kind>/<file> links, auth-checked against the DB:
//      kyc       -> document owner or admin
//      resumes   -> resume owner or admin (public profile gets a fresh
//                   signed URL from the profile API instead)
//      gritscore -> proof file: card owner, admin, or anyone when the card
//                   is public; files not attached as proof (card photos)
//                   stay public; unknown/orphan files fail closed.

const MIME: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".txt": "text/plain; charset=utf-8",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".odt": "application/vnd.oasis.opendocument.text",
  ".rtf": "application/rtf",
};

function setFileHeaders(res: Response, name: string): void {
  res.set("X-Robots-Tag", "noindex");
  res.set("Content-Security-Policy", "default-src 'none'; sandbox");
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Cache-Control", "private, no-store");
  res.set("Content-Type", MIME[path.extname(name).toLowerCase()] || "application/octet-stream");
  res.set("Content-Disposition", `inline; filename="${path.basename(name).replace(/"/g, "")}"`);
}

async function serveStored(res: Response, stored: string): Promise<void> {
  if (stored.startsWith("/uploads/")) {
    const rel = stored.replace(/^\/uploads\//, "");
    const abs = path.join(PROJECT_ROOT, "uploads", rel);
    if (!abs.startsWith(path.join(PROJECT_ROOT, "uploads") + path.sep) || !fs.existsSync(abs)) {
      res.status(404).json({ success: false, message: "File not found" });
      return;
    }
    setFileHeaders(res, abs);
    res.sendFile(abs);
    return;
  }
  // Supabase-stored sensitive file: proxy server-side so the public bucket
  // URL is never handed out. Only our sensitive folders are proxied.
  if (!sensitiveKindOf(stored)) {
    res.status(403).json({ success: false, message: "Forbidden" });
    return;
  }
  try {
    const upstream = await fetch(stored);
    if (!upstream.ok) {
      res.status(404).json({ success: false, message: "File not found" });
      return;
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    setFileHeaders(res, new URL(stored).pathname);
    res.send(buf);
  } catch {
    res.status(502).json({ success: false, message: "Could not load file" });
  }
}

/** GET /api/files/view?t=<signed> — the signed URL API responses hand out. */
export async function signedFileHandler(req: Request, res: Response): Promise<void> {
  const stored = verifySensitiveToken(typeof req.query.t === "string" ? req.query.t : null);
  if (!stored) {
    res.status(403).json({ success: false, message: "This file link has expired. Open it again from the app." });
    return;
  }
  await serveStored(res, stored);
}

interface Viewer {
  userId: string | null;
  isAdmin: boolean;
}

async function viewerOf(req: Request): Promise<Viewer> {
  const adminKey = req.headers["x-admin-key"];
  if (typeof adminKey === "string" && isAdminKeyValid(adminKey)) {
    return { userId: null, isAdmin: true };
  }
  const auth = req.headers.authorization;
  if (auth?.startsWith("Bearer ") && process.env.JWT_SECRET) {
    try {
      const decoded = jwt.verify(auth.slice(7), process.env.JWT_SECRET, {
        algorithms: ["HS256"],
      }) as { userId?: string; type?: string };
      if (decoded.type === "access" && decoded.userId) {
        const [user] = await db
          .select({ id: usersTable.id, role: usersTable.role, isActive: usersTable.isActive })
          .from(usersTable)
          .where(eq(usersTable.id, decoded.userId))
          .limit(1);
        if (user?.isActive) {
          return { userId: user.id, isAdmin: user.role === "ADMIN" || user.role === "MODERATOR" };
        }
      }
    } catch {
      /* treated as logged out */
    }
  }
  return { userId: null, isAdmin: false };
}

function deny(res: Response, viewer: Viewer): void {
  res.status(viewer.userId || viewer.isAdmin ? 403 : 401).json({
    success: false,
    message: "This file is private. Log in as its owner (or admin) to view it.",
  });
}

/** Guard mounted before express.static("/uploads"): intercepts only the
 *  sensitive folders; everything else falls through to static serving. */
export async function sensitiveUploadsGuard(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  let decoded = req.path;
  for (let i = 0; i < 3; i++) { try { const d = decodeURIComponent(decoded); if (d === decoded) break; decoded = d; } catch { break; } }
  const normalized = ("/" + decoded.replace(/\\/g, "/").split("/").filter(Boolean).join("/")).toLowerCase();
  const match = /^\/(kyc|resumes|gritscore)\/([A-Za-z0-9._-]+)$/.exec(normalized);
  if (!match) {
    if (/^\/(kyc|resumes|gritscore)(\/|$)/.test(normalized)) { deny(res, await viewerOf(req)); return; }
    next();
    return;
  }
  const kind = match[1]; const name = decoded.replace(/\\/g, "/").split("/").filter(Boolean)[1] || match[2];
  const stored = `/uploads/${kind}/${name}`;
  try {
    const viewer = await viewerOf(req);
    if (kind === "kyc") {
      const [doc] = await db
        .select({ userId: kycDocumentsTable.userId })
        .from(kycDocumentsTable)
        .where(eq(kycDocumentsTable.fileUrl, stored))
        .limit(1);
      if (doc && (viewer.isAdmin || viewer.userId === doc.userId)) {
        await serveStored(res, stored);
        return;
      }
      deny(res, viewer);
      return;
    }
    if (kind === "resumes") {
      const [owner] = await db
        .select({ id: usersTable.id })
        .from(usersTable)
        .where(eq(usersTable.resumeUrl, stored))
        .limit(1);
      if (owner && (viewer.isAdmin || viewer.userId === owner.id)) {
        await serveStored(res, stored);
        return;
      }
      deny(res, viewer);
      return;
    }
    // gritscore: proof files are private unless their card is public;
    // card photos (not attached to any item as proof) stay public.
    const [item] = await db
      .select({ scanId: gritscoreItemsTable.scanId })
      .from(gritscoreItemsTable)
      .where(eq(gritscoreItemsTable.proofFileUrl, stored))
      .limit(1);
    if (!item) {
      // Not proof. Only a file the DB knows as a card photo stays public;
      // anything else (orphaned proof after card deletion, unknown upload)
      // fails closed instead of falling through to static serving.
      const [photo] = await db
        .select({ id: gritscoreScansTable.id })
        .from(gritscoreScansTable)
        .where(eq(gritscoreScansTable.photoUrl, stored))
        .limit(1);
      if (photo) {
        next(); // card photo (DB-known, stays public)
        return;
      }
      deny(res, viewer);
      return;
    }
    const [scan] = await db
      .select({ userId: gritscoreScansTable.userId, isPublic: gritscoreScansTable.isPublic })
      .from(gritscoreScansTable)
      .where(eq(gritscoreScansTable.id, item.scanId))
      .limit(1);
    if (scan && (scan.isPublic || viewer.isAdmin || viewer.userId === scan.userId)) {
      await serveStored(res, stored);
      return;
    }
    deny(res, viewer);
  } catch {
    res.status(500).json({ success: false, message: "Could not load file" });
  }
}
