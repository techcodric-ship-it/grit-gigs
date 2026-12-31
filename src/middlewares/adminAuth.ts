import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import { pool } from "../db";
import { verifyAccessToken } from "../lib/auth";

export function isAdminKeyValid(key: string | undefined): boolean {
  if (!key) return false;
  // Backward compat: allow the raw ADMIN_API_KEY (constant-time compare)
  const apiKey = process.env.ADMIN_API_KEY;
  if (apiKey && key.length === apiKey.length && crypto.timingSafeEqual(Buffer.from(key), Buffer.from(apiKey))) {
    return true;
  }
  // New flow: verify as JWT
  const rawSecret = process.env["JWT_SECRET"];
  if (!rawSecret) return false;
  try {
    const payload = jwt.verify(key, rawSecret, { algorithms: ["HS256"] }) as { role?: string; type?: string };
    return payload.role === "admin" && payload.type !== "access";
  } catch {
    return false;
  }
}

export function adminAuth(req: Request, res: Response, next: NextFunction): void {
  const key = req.headers["x-admin-key"] as string | undefined;
  if (!key) {
    res.status(401).json({ success: false, message: "Invalid or missing admin key" });
    return;
  }
  if (!process.env.ADMIN_API_KEY && !process.env["JWT_SECRET"]) {
    res.status(500).json({ success: false, message: "JWT_SECRET not configured" });
    return;
  }
  if (!isAdminKeyValid(key)) {
    res.status(401).json({ success: false, message: "Invalid or missing admin key" });
    return;
  }
  next();
}

/** PULSE admin routes accept EITHER a normal access token whose user is
 *  ADMIN (in-app admin) OR the /admin panel token (X-Admin-Key header,
 *  admin-login JWT or raw ADMIN_API_KEY). Sets req.user either way so
 *  audit/payout code has the acting admin. */
export async function pulseAdminAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    let userId: string | null = null;
    // A valid /admin login token (X-Admin-Key) is itself proof of admin:
    // /admin/login only issues it to the founder account, whose DB role
    // may still be USER. Check it first so a stale Bearer token in the
    // same request cannot shadow it into a 403.
    let viaAdminKey = false;
    const adminKey = req.headers["x-admin-key"] as string | undefined;
    if (adminKey && isAdminKeyValid(adminKey)) viaAdminKey = true;
    const authHeader = req.headers.authorization;
    if (!viaAdminKey && authHeader?.startsWith("Bearer ")) {
      try { userId = verifyAccessToken(authHeader.split(" ")[1]).userId; } catch { userId = null; }
    }
    if (!userId) {
      const key = req.headers["x-admin-key"] as string | undefined;
      if (!key || !isAdminKeyValid(key)) {
        res.status(401).json({ success: false, message: "Admin authentication required" });
        return;
      }
      const rawSecret = process.env["JWT_SECRET"];
      if (rawSecret) {
        try {
          const payload = jwt.verify(key, rawSecret, { algorithms: ["HS256"] }) as { userId?: string };
          userId = payload.userId ?? null;
        } catch { userId = null; }
      }
      if (!userId) {
        // Raw ADMIN_API_KEY: act as the platform admin account.
        const r = await pool.query(
          `SELECT id FROM users WHERE email='amuthavananfl@gmail.com' LIMIT 1`);
        userId = r.rows[0]?.id ?? null;
      }
    }
    if (!userId) {
      res.status(401).json({ success: false, message: "Admin authentication required" });
      return;
    }
    const r = await pool.query(
      `SELECT id,first_name,last_name,email,role,profile_photo,city,reputation_score,is_active
       FROM users WHERE id=$1`, [userId]);
    const u = r.rows[0];
    if (!u || !u.is_active) {
      res.status(401).json({ success: false, message: "Admin user not found" });
      return;
    }
    if (!viaAdminKey && u.role !== "ADMIN") {
      res.status(403).json({ success: false, message: "Admin access required" });
      return;
    }
    req.user = {
      id: u.id, firstName: u.first_name, lastName: u.last_name, email: u.email,
      role: "ADMIN", profilePhoto: u.profile_photo, city: u.city,
      reputationScore: u.reputation_score, isActive: u.is_active,
      ggId: "G&G-" + String(u.id).replace(/-/g, "").slice(0, 8).toUpperCase(),
    };
    next();
  } catch {
    res.status(401).json({ success: false, message: "Admin authentication required" });
  }
}
