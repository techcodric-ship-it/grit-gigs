import type { Request } from "express";
import { eq } from "drizzle-orm";
import { db, loginEventsTable, usersTable } from "../db";
import { logger } from "./logger";

/**
 * Record a successful login for the admin "Daily Logins" dashboard.
 *
 * This is best-effort: a logging failure must never break sign-in, so errors
 * are swallowed after being logged. We also refresh `users.last_login_at`
 * here because every auth method (password, Google, Supabase, signup) lands
 * in this helper.
 */
export async function recordLogin(
  req: Request,
  userId: string,
  method: string,
): Promise<void> {
  try {
    const forwarded = req.headers["x-forwarded-for"];
    const rawIp = Array.isArray(forwarded)
      ? forwarded[0]
      : typeof forwarded === "string"
        ? forwarded.split(",")[0]
        : req.ip;
    const ip = rawIp?.trim().slice(0, 64) || null;
    const userAgent = String(req.headers["user-agent"] || "").slice(0, 400) || null;

    await db.insert(loginEventsTable).values({
      userId,
      method: method.slice(0, 32),
      ip,
      userAgent,
    });
    await db
      .update(usersTable)
      .set({ lastLoginAt: new Date() })
      .where(eq(usersTable.id, userId));
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err), userId },
      "login event not recorded",
    );
  }
}
