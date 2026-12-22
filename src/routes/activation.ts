import { Router, type IRouter, type Request, type Response } from "express";
import { sql } from "drizzle-orm";
import { db, pool } from "../db";
import { authenticate, optionalAuth } from "../middlewares/authenticate";
import { logger } from "../lib/logger";

const router: IRouter = Router();

const ALLOWED = new Set([
  "feed_view",
  "compose_open",
  "barter_post_submit",
  "barter_post_success",
  "barter_match_view",
  "barter_offer_sent",
]);

// In-app nudge only: counts stale pending work for the signed-in user. No
// emails, no recipient lists, no names — just two numbers for the banner.
router.get("/activation/pending-work", authenticate, async (req: Request, res: Response): Promise<void> => {
  try {
    const r = await pool.query<{ exchanges: number; offers: number; barter_posts: number }>(
      `SELECT
         (SELECT count(*)::int FROM barter_matches
           WHERE status = 'PENDING' AND (user1_id = $1 OR user2_id = $1)
             AND created_at < NOW() - INTERVAL '24 hours') AS exchanges,
         (SELECT count(*)::int FROM community_orders
           WHERE status = 'PENDING' AND (seller_id = $1 OR buyer_id = $1)
             AND created_at < NOW() - INTERVAL '24 hours') AS offers,
         (SELECT count(*)::int FROM community_posts
           WHERE user_id = $1 AND kind = 'BARTER') AS barter_posts`,
      [req.user!.id],
    );
    const row = r.rows[0] ?? { exchanges: 0, offers: 0, barter_posts: 0 };
    res.json({
      success: true,
      data: {
        exchanges: Number(row.exchanges) || 0,
        offers: Number(row.offers) || 0,
        hasBarterPost: Number(row.barter_posts) > 0,
      },
    });
  } catch (err) {
    logger.warn({ err }, "pending-work nudge skipped");
    res.json({ success: true, data: { exchanges: 0, offers: 0, hasBarterPost: false } });
  }
});

// Best-effort funnel telemetry. Failures never block the UI. A browser session
// can only record one event per event+sessionKey (client supplies a random key).
router.post("/activation/event", optionalAuth, async (req: Request, res: Response): Promise<void> => {
  const event = String(req.body?.event || "");
  if (!ALLOWED.has(event)) {
    res.status(400).json({ success: false, message: "Unknown event" });
    return;
  }
  const rawSessionKey = req.body?.sessionKey ? String(req.body.sessionKey).slice(0, 120) : null;
  const sessionKey = rawSessionKey && /^[A-Za-z0-9:_-]{1,120}$/.test(rawSessionKey) ? rawSessionKey : null;
  const rawRefId = req.body?.refId ? String(req.body.refId).slice(0, 80) : null;
  const refId = rawRefId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawRefId) ? rawRefId : null;
  const rawMetadata = req.body?.metadata && typeof req.body.metadata === "object" ? req.body.metadata : {};
  const metadata: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(rawMetadata).slice(0, 8)) {
    if (!/^[A-Za-z][A-Za-z0-9_]{0,30}$/.test(key)) continue;
    if (typeof value === "string") metadata[key] = value.slice(0, 60);
    else if (typeof value === "number" && Number.isFinite(value)) metadata[key] = value;
    else if (typeof value === "boolean") metadata[key] = value;
  }
  try {
    await db.execute(sql`
      INSERT INTO activation_events (user_id, event, session_key, ref_id, metadata, created_at)
      VALUES (${req.user?.id || null}::uuid, ${event}, ${sessionKey}, ${refId}::uuid, ${JSON.stringify(metadata)}::jsonb, NOW())
      ON CONFLICT (event, session_key) DO NOTHING
    `);
  } catch (err) {
    logger.warn({ err, event }, "activation event skipped");
  }
  res.status(200).json({ success: true });
});

export default router;
