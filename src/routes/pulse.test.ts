import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "fs";
import path from "path";

const root = path.resolve(__dirname, "../..");
const read = (f: string) => readFileSync(path.join(root, f), "utf8");

describe("Grit&Gigs PULSE", () => {
  it("platform palette stays neutral/lime, IG ring/verified/avatar/downvote + reactions are the only colour exceptions, no emoji", () => {
    const css = read("public/pulse/pulse.css");
    const hexes = [...css.matchAll(/#[0-9a-fA-F]{6}\b/g)].map((m) => m[0].toUpperCase());
    // Logo palette (black #111111, lime #BFFF00, light #F6FFDB, bg #F9FAF7,
    // slate #64748B). brand-lime-105 owner order: exact Instagram/Reddit
    // neutral instead of heavy black, so blue/purple appear only as the IG
    // story-ring gradient, IG verified blue, soft avatar pastels, Reddit
    // downvote blue, and message-reaction colours in JS.
    const igRedditExceptions = new Set([
      "#962FBF", "#4F5BD5", // IG story ring
      "#0095F6", // IG verified
      "#93C5FD", "#C4B5FD", "#F9A8D4", // soft avatar pastels
      "#3B5BDB", // Reddit downvote
    ]);
    for (const brand of ["#111111", "#BFFF00"]) expect(hexes, brand).toContain(brand);
    for (const h of hexes) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
      const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
      let hue = 0;
      if (d > 0) hue = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      hue = (hue * 60 + 360) % 360;
      const saturated = h !== "#64748B" && !igRedditExceptions.has(h) && max > 0 && d / max > 0.25; // approved slate + IG/Reddit exceptions
      expect(!(saturated && hue >= 190 && hue <= 330), `${h} hue ${Math.round(hue)}`).toBe(true);
    }
    const all = css + read("public/pulse/pulse.js") + read("public/pulse.html");
    expect(all.toLowerCase()).not.toContain("violet");
    // "purple" is named once, for the Wow reaction colour layer only.
    expect(all.toLowerCase().match(/purple/g)).toHaveLength(1);
    expect(all).not.toMatch(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u);
  });

  it("uses the approved PULSE logo in the header", () => {
    expect(existsSync(path.join(root, "public/pulse/logo.png"))).toBe(true);
    expect(read("public/pulse.html")).toContain("/pulse/logo.png");
  });

  it("never seeds fake communities and cleans the old placeholder rows", () => {
    const routes = read("src/routes/pulse.ts");
    const migration = read("migrations/migrate-pulse.sql");
    const js = read("public/pulse/pulse.js");
    const css = read("public/pulse/pulse.css");
    for (const src of [routes, migration]) {
      expect(src).not.toContain("INSERT INTO pulse_communities (slug,name,title,description) VALUES");
      expect(src).toContain("DELETE FROM pulse_communities");
      expect(src).toContain("creator_id IS NULL");
      expect(src).toContain("r/dealsindia");
    }
    // Frontend renders only API communities; no hardcoded seed names.
    for (const fake of ["r/dealsindia", "r/freelancersindia", "r/studentsindia", "r/indianstartups"])
      expect(js).not.toContain(fake);
    expect(js).toContain("community-card");
    expect(js).toContain("community-actions");
    expect(css).toContain(".community-actions{display:flex");
    expect(css).toContain(".suggest>.avatar{color:#FFFFFF}");
  });

  it("fresh-starts once: fake/PULSE data and wallet money cleared, real users kept", () => {
    const routes = read("src/routes/pulse.ts");
    const migration = read("migrations/migrate-pulse.sql");
    for (const src of [routes, migration]) {
      expect(src).toContain("pulse-fresh-start-2026-12-31");
      expect(src).toContain("pulse_platform_resets");
      expect(src).toContain("pg_advisory_xact_lock");
      expect(src).toContain("DELETE FROM pulse_communities;");
      expect(src).toContain("DELETE FROM pulse_missions;");
      expect(src).toContain("DELETE FROM pulse_ledger;");
      expect(src).toContain("balance=0, bonus_balance=0, total_earned=0, total_spent=0");
      expect(src).toContain("email LIKE 'demo+%@example.invalid'");
      expect(src).toContain("Just closed my first ₹15,000 freelance logo project");
      // The reset must never delete the real user base.
      expect(src).not.toMatch(/DELETE FROM users\s*;/);
      expect(src).not.toContain("DELETE FROM pulse_settings");
    }
    expect(read("src/db/schema/pulse.ts")).toContain("pulsePlatformResetsTable");
  });

  it("has a real backend wired into the API router", () => {
    const routes = read("src/routes/pulse.ts");
    for (const p of ["/pulse/bootstrap", "/pulse/posts", "/pulse/campaigns", "/pulse/missions/:id/accept", "/pulse/missions/:id/submit", "/pulse/wallet/withdraw", "/pulse/search"]) {
      expect(routes).toContain(p);
    }
    expect(read("src/routes/index.ts")).toContain("pulseRouter");
    expect(read("public/pulse/pulse.js")).toContain("/pulse/bootstrap");
  });
  it("wallet Add money: presets, Razorpay credits route, captured verify, ledger", () => {
    const js = read("public/pulse/pulse.js"); const css = read("public/pulse/pulse.css");
    for (const x of ["data-wallet-add", "Add money", "addMoneyModal", "topupForm",
      "data-topup-preset", "[100,500,1000,5000]", '"/credits/create-order"',
      '"/credits/verify-payment"', '"/credits/check-order/"', "payment.failed",
      "ondismiss", "topupError", 'invalidate("me","wallet")', "added to your wallet"])
      expect(js, x).toContain(x);
    for (const x of [".wallet-add-btn", ".topup-preset.active", ".topup-error", ".topup-submit"])
      expect(css, x).toContain(x);
    const credits = read("src/routes/credits.ts");
    expect(credits).toContain("recordWalletTopup");
    expect(credits).toContain('payment.status !== "captured"');
    expect(read("src/lib/wallet-ledger.ts")).toContain("'WALLET_TOPUP'");
    expect(read("src/lib/pulse-core.ts")).toContain("Money added (Razorpay)");
    expect(read("public/pulse.html")).toContain("brand-lime-105");
  });
  it("My Missions cards align title, badge, meta, progress, evidence and actions", () => {
    const js = read("public/pulse/pulse.js"); const css = read("public/pulse/pulse.css");
    for (const x of ["my-mission-card", "my-mission-head", "my-mission-meta",
      "my-mission-progress-row", "my-mission-evidence", "my-mission-actions",
      'role="progressbar"']) expect(js, x).toContain(x);
    for (const x of [".my-mission-body{display:grid;gap:10px",
      ".my-mission-head{display:flex", ".my-mission-progress-row .mission-progress{flex:1;max-width:none",
      ".my-mission-evidence{display:grid;gap:8px", ".my-mission-actions{display:flex"])
      expect(css, x).toContain(x);
  });
  it("custom black/lime calendar replaces native date inputs", () => {
    const js = read("public/pulse/pulse.js"); const css = read("public/pulse/pulse.css");
    expect(js).not.toContain('type="date"');
    for (const x of ["customDate", "data-dpick", "data-date-btn", "data-date-nav",
      "data-date-day", "data-date-today", "data-date-clear", "renderCalendar",
      "setDateValue", 'customDate("deadline"'])
      expect(js, x).toContain(x);
    for (const x of [".dpick-pop", ".dpick-day.selected",
      ".dpick-day.today", ".dpick-nav", ".dpick-foot-btn"])
      expect(css, x).toContain(x);
  });
});

import { computeGritScore, verifyRazorpaySignature } from "../lib/pulse-core";
import crypto from "crypto";
describe("PULSE complete platform", () => {
  it("computes GritScore from real activity within 300-900", () => {
    expect(computeGritScore({approved:0,rejected:0,posts:0,comments:0,likes:0,votes:0}).score).toBe(300);
    expect(computeGritScore({approved:18,rejected:0,posts:10,comments:10,likes:10,votes:10,distinctBusinesses:12,approvedWithEvidence:18,recentApproved:18}).score).toBeLessThan(780);
    expect(computeGritScore({approved:100,rejected:0,posts:100,comments:100,likes:100,votes:100,distinctBusinesses:50,approvedWithEvidence:100,recentApproved:100}).score).toBeLessThan(900);
  });
  it("verifies Razorpay signatures and rejects tampering", () => {
    const sig = crypto.createHmac("sha256","secret").update("order_1|pay_1").digest("hex");
    expect(verifyRazorpaySignature("order_1","pay_1",sig,"secret")).toBe(true);
    expect(verifyRazorpaySignature("order_1","pay_2",sig,"secret")).toBe(false);
  });
  it("wires payment, auth UI, messages, admin and evidence upload", () => {
    const routes = read("src/routes/pulse.ts"); const js = read("public/pulse/pulse.js");
    for (const p of ["/pulse/campaigns/:id/pay","/pulse/payments/verify","/pulse/me","/pulse/messages","/pulse/notifications","/pulse/leaderboard","/pulse/my-missions","/pulse/business/campaigns","/pulse/admin/submissions","/pulse/evidence/upload","wallet_id,user_id,amount,upi_id"]) expect(routes).toContain(p);
    for (const p of ["/auth/login","/auth/register","/auth/verify-signup","checkout.razorpay.com"]) expect(js).toContain(p);
    expect(js.includes("/pulse/evidence/upload") || js.includes("/pulse/uploads")).toBe(true);
    expect(js).not.toContain("742");
  });
});

// ---- PULSE expansion: pure logic (dynamic import so DATABASE_URL can be set
// before src/db loads; no connection is opened by importing the router) ----
describe("PULSE expansion logic", () => {
  it("validates polls, media, communities and reports", async () => {
    process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://pulse:pulse@localhost:5432/pulse_test";
    process.env.JWT_SECRET = process.env.JWT_SECRET || "pulse-test-secret-at-least-32-characters-long";
    const m = await import("./pulse");
    expect(m.validatePollInput(null)).toBeNull();
    expect(m.validatePollInput({ options: ["Yes"] })).toMatch(/2-6/);
    expect(m.validatePollInput({ options: ["Yes", "No"] })).toBeNull();
    expect(m.normalizePoll({ question: "Best city?", options: [" Chennai ", "Madurai"] }))
      .toEqual({ question: "Best city?", options: ["Chennai", "Madurai"], votes: [0, 0] });
    expect(m.validateMediaInput([{ url: "/uploads/pulse-media/a.jpg" }])).toBeNull();
    expect(m.validateMediaInput([{ url: "javascript:alert(1)" }])).toMatch(/valid uploaded url/);
    expect(m.normalizeMedia(["/uploads/pulse-media/clip.mp4"])).toEqual([{ url: "/uploads/pulse-media/clip.mp4", kind: "video" }]);
    expect(m.slugifyCommunity("Chennai Foodies!")).toBe("chennai-foodies");
    expect(m.validateCommunityInput({ name: "ab" })).toMatch(/3-80/);
    expect(m.validateCommunityInput({ name: "Chennai Foodies" })).toBeNull();
    expect(m.validateReportInput({ targetType: "POST", targetId: "x", reason: "spam" })).toBeNull();
    expect(m.validateReportInput({ targetType: "WIDGET", targetId: "x", reason: "spam" })).toMatch(/targetType/);
  });

  it("guards live Razorpay keys, prices subscriptions, verifies webhook HMAC", async () => {
    const m = await import("./pulse");
    expect(m.razorpayKeyBlocked("rzp_live_abc", "development")).toBe(true);
    expect(m.razorpayKeyBlocked("rzp_live_abc", "production")).toBe(false);
    expect(m.razorpayKeyBlocked("rzp_test_abc", "development")).toBe(false);
    expect(m.razorpayKeyBlocked(undefined, "development")).toBe(false);
    expect(m.subscriptionPrice("basic")).toBeNull();
    expect(m.subscriptionPrice("PRO")).toBe(999);
    expect(m.subscriptionPrice("enterprise")).toBeNull();
    const body = Buffer.from(JSON.stringify({ event: "payment.captured" }));
    const sig = crypto.createHmac("sha256", "whsec").update(body).digest("hex");
    expect(m.verifyWebhookHmac(body, sig, "whsec")).toBe(true);
    expect(m.verifyWebhookHmac(body, sig, "wrong")).toBe(false);
    expect(m.verifyWebhookHmac(body, "", "whsec")).toBe(false);
  });

  it("paginates with cursors, matches missions to skills, escapes CSV, gates evidence refs", async () => {
    const m = await import("./pulse");
    const id = "123e4567-e89b-12d3-a456-426614174000";
    const cursor = m.encodeCursor("2026-12-31T00:00:00.000Z", id);
    expect(m.decodeCursor(cursor)).toEqual({ c: "2026-12-31T00:00:00.000Z", i: id });
    expect(m.decodeCursor("not-a-cursor")).toBeNull();
    expect(m.parseLimit("500")).toBe(100);
    expect(m.parseLimit("junk", 20)).toBe(20);
    expect(m.missionMatchScore(["logo design", "video editing"], { title: "Design a logo for our cafe", category: "design" })).toBe(50);
    expect(m.missionMatchScore([], { title: "anything" })).toBe(0);
    expect(m.csvEscape('a,"b"')).toBe('"a,""b"""');
    expect(m.csvEscape("plain")).toBe("plain");
    expect(m.evidenceFileAllowed(`pulse-private:${id}`)).toBe(true);
    expect(m.evidenceFileAllowed("/uploads/pulse/old.jpg")).toBe(true);
    expect(m.evidenceFileAllowed("../../etc/passwd")).toBe(false);
  });

  it("wires every expansion endpoint and table", () => {
    const routes = read("src/routes/pulse.ts");
    for (const p of [
      'router.patch("/pulse/posts/:id"', 'router.delete("/pulse/posts/:id"',
      '"/pulse/posts/:id/save"', '"/pulse/saved"', '"/pulse/users/:id/follow"',
      '"/pulse/users/:id/profile"', 'router.post("/pulse/communities"',
      'router.patch("/pulse/communities/:id"', 'router.delete("/pulse/communities/:id"',
      '"/pulse/communities/:id/leave"', '"/pulse/posts/:id/poll/vote"',
      '"/pulse/reports"', 'router.get("/pulse/missions"', '"/pulse/explore"',
      '"/pulse/uploads"', '"/pulse/me/avatar"', '"/pulse/evidence/:submissionId/:index"',
      '"/pulse/business/profile"', 'router.patch("/pulse/campaigns/:id"',
      '"/pulse/campaigns/:id/close"', '"/pulse/campaigns/:id/analytics"',
      '"/pulse/campaigns/:id/report.csv"', '"/pulse/business/team"',
      '"/pulse/business/billing"', '"/pulse/business/subscription"',
      '"/pulse/admin/users"', '"/pulse/admin/businesses"', '"/pulse/admin/businesses/:id/verify"',
      '"/pulse/admin/missions"', '"/pulse/admin/missions/:id/close"', '"/pulse/admin/payments"',
      '"/pulse/admin/reports"', '"/pulse/admin/reports/:id/resolve"',
      '"/pulse/admin/disputes"', '"/pulse/admin/disputes/:id/resolve"',
      '"/pulse/admin/audit-logs"', 'router.post("/pulse/disputes"',
      '"/pulse/messages/:userId"', '"/pulse/payments/razorpay/webhook"',
      "pulse_ledger", "pulse_follows", "pulse_saves", "pulse_reports", "pulse_disputes",
      "pulse_business_profiles", "pulse_business_team", "pulse_subscriptions",
      "pulse_audit_logs", "pulse_poll_votes", "pulse_uploads", "brand_name_lower",
      "RAZORPAY_WEBHOOK_SECRET", "rzp_live_",
    ]) expect(routes, p).toContain(p);
    const schema = read("src/db/schema/pulse.ts");
    for (const t of ["pulseLedgerTable", "pulseFollowsTable", "pulseSavesTable", "pulseReportsTable",
      "pulseDisputesTable", "pulseBusinessProfilesTable", "pulseBusinessTeamTable",
      "pulseSubscriptionsTable", "pulseAuditLogsTable", "pulsePollVotesTable", "pulseUploadsTable"])
      expect(schema, t).toContain(t);
    const migration = read("migrations/migrate-pulse.sql");
    for (const t of ["pulse_ledger", "pulse_business_profiles", "pulse_audit_logs", "pulse_poll_votes"])
      expect(migration, t).toContain(t);
    // Evidence must not be handed out as a public upload URL any more.
    expect(routes).not.toContain("uploadToSupabase");
    expect(routes).toContain("private-uploads");
  });
});

// ---- Zip-UI screens: tab/filter/settings/metrics logic + endpoint wiring ----
import { notificationCategory, missionTabFilter, myMissionStatuses, deriveSlots,
  ledgerTransaction, gritMetrics, validatePulseSettings, mergePulseSettings,
  campaignBudget, campaignPaymentSplit } from "../lib/pulse-core";
describe("PULSE zip-UI screen support", () => {
  it("buckets notifications into screen tabs", () => {
    expect(notificationCategory("PULSE_APPROVED")).toBe("missions");
    expect(notificationCategory("PULSE_SUBMISSION")).toBe("missions");
    expect(notificationCategory("PULSE_FOLLOW")).toBe("communities");
    expect(notificationCategory("PULSE_BUSINESS_VERIFICATION")).toBe("account");
    expect(notificationCategory("PULSE_MESSAGE")).toBe("messages");
    expect(notificationCategory("SOMETHING_ELSE")).toBe("other");
  });
  it("maps Earn and My Missions tabs to real filters", () => {
    expect(missionTabFilter("online")).toEqual({ location: "online", categories: null });
    expect(missionTabFilter("field-tasks")?.location).toBe("field");
    expect(missionTabFilter("surveys")?.categories).toContain("survey");
    expect(missionTabFilter("app-testing")?.categories).toContain("app-testing");
    expect(missionTabFilter("bogus")).toBeNull();
    expect(myMissionStatuses("in-progress")).toEqual(["ACCEPTED"]);
    expect(myMissionStatuses("submitted")).toEqual(["IN_REVIEW"]);
    expect(myMissionStatuses("all")).toBeNull();
    expect(myMissionStatuses("bogus")).toEqual(["__INVALID__"]);
  });
  it("derives campaign slots from reward + total budget without overspending", () => {
    expect(deriveSlots(200, undefined, 10000)).toBe(50);
    expect(deriveSlots(200, undefined, 1050)).toBe(5);
    expect(deriveSlots(200, 3, 10000)).toBe(3);
    expect(deriveSlots(200, undefined, 100)).toBeNull();
    expect(deriveSlots(200, 0, undefined)).toBeNull();
  });
  it("escrows gross reward and splits wallet-first, Razorpay shortfall only", () => {
    // Tiered service fee on top, paid by owner (budget <=5000: Free 8% /
    // Pro 5%). Contributor always gets the full reward.
    expect(campaignBudget(20, 1, false)).toBe(21.6);
    expect(campaignBudget(20, 1, true)).toBe(21);
    expect(campaignBudget(20, 3, false)).toBe(64.8);
    expect(campaignBudget(100, 1, false)).toBe(108);
    expect(campaignBudget(100, 1, true)).toBe(105);
    expect(campaignBudget(100, 100, false)).toBe(10600);
    expect(campaignBudget(100, 100, true)).toBe(10400);
    // Wallet covers it: no Razorpay checkout at all.
    expect(campaignPaymentSplit(20, 100)).toMatchObject({ walletUse: 20, razorpayDue: 0 });
    // Partial wallet: only the shortfall goes to Razorpay.
    expect(campaignPaymentSplit(20, 6)).toMatchObject({ walletUse: 6, razorpayDue: 14 });
    expect(campaignPaymentSplit(20, 0)).toMatchObject({ walletUse: 0, razorpayDue: 20 });
    // Retry after reserving Rs 6 never debits wallet twice.
    expect(campaignPaymentSplit(20, 100, 6)).toMatchObject({ walletUse: 14, walletTotal: 20, razorpayDue: 0 });
    expect(campaignPaymentSplit(20, 0, 6)).toMatchObject({ walletUse: 0, walletTotal: 6, razorpayDue: 14 });
    const routes = read("src/routes/pulse.ts");
    for (const t of ["campaignPaymentSplit", "wallet_reserved_inr", '"/pulse/campaigns/:id/pay/cancel"',
      "releaseWalletReservation", "teamRoleForBusiness"]) expect(routes, t).toContain(t);
    const js = read("public/pulse/pulse.js");
    for (const t of ["wallet first", "bpRazorpay", "pay/cancel", "Pay remaining"]) expect(js, t).toContain(t);
    expect(read("migrations/migrate-pulse.sql")).toContain("wallet_reserved_inr");
  });
  it("labels wallet transactions honestly", () => {
    expect(ledgerTransaction("MISSION_REWARD")).toEqual({ title: "Mission reward", status: "APPROVED" });
    expect(ledgerTransaction("WITHDRAWAL", "COMPLETED").status).toBe("PAID");
    expect(ledgerTransaction("WITHDRAWAL", "PENDING").status).toBe("PENDING");
    expect(ledgerTransaction("CAMPAIGN_CLOSE_REFUND").status).toBe("COMPLETED");
  });
  it("computes GritScore metrics from counts, null when no data", () => {
    expect(gritMetrics({ approved: 9, rejected: 1, cancelled: 0, inReview: 0, accepted: 0, approvedWithEvidence: 9 }))
      .toEqual({ accuracy: 90, completion: 90, reliability: 100, evidenceQuality: 100 });
    expect(gritMetrics({ approved: 0, rejected: 0, cancelled: 0, inReview: 0, accepted: 0, approvedWithEvidence: 0 }))
      .toEqual({ accuracy: null, completion: null, reliability: null, evidenceQuality: null });
  });
  it("validates and merges settings, legacy flat keys included", () => {
    expect(validatePulseSettings({ notifyMissions: false, theme: "dark" })).toBeNull();
    expect(validatePulseSettings({ notifications: { missions: false }, privacy: { profileVisibility: "private" }, payments: { upiId: "amu@okhdfc" } })).toBeNull();
    expect(validatePulseSettings({ hacker: true })).toMatch(/Unknown setting/);
    expect(validatePulseSettings({ payments: { upiId: "not-upi" } })).toMatch(/UPI/);
    expect(validatePulseSettings({ language: "xx" })).toMatch(/language/);
    const merged = mergePulseSettings({ notifyMissions: false }, { privacy: { showCity: false } });
    expect(merged.notifications.missions).toBe(false);
    expect(merged.notifyMissions).toBe(false);
    expect(merged.privacy.showCity).toBe(false);
    expect(merged.privacy.profileVisibility).toBe("public");
    expect(mergePulseSettings(null, { publicProfile: false }).privacy.profileVisibility).toBe("private");
    expect(mergePulseSettings({ payments: { upiId: "amu@okhdfc" } }).payments.upiId).toBe("amu@okhdfc");
  });
  it("wires every zip-screen endpoint and saved tables", () => {
    const routes = read("src/routes/pulse.ts");
    for (const p of [
      '"/pulse/home"', '"/pulse/wallet"', '"/pulse/wallet/transactions"', '"/pulse/me/gritscore"',
      '"/pulse/me/settings"', '"/pulse/business/dashboard"', '"/pulse/my-missions/summary"',
      '"/pulse/missions/:id/save"', '"/pulse/communities/:slug/save"',
      "pulse_saved_missions", "pulse_saved_communities", "notificationCategory",
      "missionTabFilter", "myMissionStatuses", "deriveSlots", "gritMetrics",
      "validatePulseSettings", "mergePulseSettings", "DISTINCT ON (other_id)",
    ]) expect(routes, p).toContain(p);
    const schema = read("src/db/schema/pulse.ts");
    for (const t of ["pulseSavedMissionsTable", "pulseSavedCommunitiesTable"]) expect(schema, t).toContain(t);
    const migration = read("migrations/migrate-pulse.sql");
    for (const t of ["pulse_saved_missions", "pulse_saved_communities"]) expect(migration, t).toContain(t);
  });
});

describe("PULSE follow requests", () => {
  it("follow is a request until accepted; follow-back is also a request", async () => {
    const m = await import("./pulse");
    expect(m.nextFollowAction(null)).toBe("REQUEST");
    expect(m.nextFollowAction("PENDING")).toBe("CANCEL");
    expect(m.nextFollowAction("ACCEPTED")).toBe("UNFOLLOW");
    expect(m.nextFollowAction("REJECTED")).toBe("REQUEST");
    const routes = read("src/routes/pulse.ts");
    // New follow inserts PENDING + notifies target; no instant following.
    expect(routes).toContain("'PENDING',now(),NULL");
    expect(routes).toContain("PULSE_FOLLOW_REQUEST");
    expect(routes).toContain("wants to follow you");
    expect(routes).not.toContain("started following you on PULSE");
    // Accept/reject + requests list endpoints.
    expect(routes).toContain('"/pulse/users/:id/follow/respond"');
    expect(routes).toContain('"/pulse/me/follow-requests"');
    expect(routes).toContain("PULSE_FOLLOW_ACCEPTED");
    expect(routes).toContain("No pending follow request from this user");
    // Counts/lists are ACCEPTED only; existing rows default ACCEPTED.
    expect(routes).toContain("status TEXT NOT NULL DEFAULT 'ACCEPTED'");
    expect(routes).toContain("f.followee_id=u.id AND f.status='ACCEPTED'");
    expect(routes).toContain("f.status='ACCEPTED'");
    expect(read("migrations/migrate-pulse.sql")).toContain("pulse_follows ADD COLUMN IF NOT EXISTS status");
    expect(read("src/db/schema/pulse.ts")).toContain('status: text("status")');
    const js = read("public/pulse/pulse.js");
    for (const s of ["Follow back", "Requested", "data-follow-respond", "Follow request sent", "request_pending"])
      expect(js, s).toContain(s);
  });
});

describe("PULSE notifications + Business Pro plan gating", () => {
  it("Notifications Unread tab works; mark-all is explicit {all:true}", () => {
    const js = read("public/pulse/pulse.js");
    expect(js).toContain("markAllNotificationsRead");
    expect(js).toContain('post("/pulse/notifications/read",{all:true})');
    expect(js).not.toContain('post("/pulse/notifications/read",{})');
    expect(js).toContain("state.unread.notifications=0");
    // Follow-request actions survive the read-marking.
    expect(js).toContain("data-follow-respond");
    expect(js).toContain("request_pending");
    const routes = read("src/routes/pulse.ts");
    expect(routes).toContain("UPDATE notifications SET is_read=true WHERE user_id=$1`");
    expect(routes).toContain("unreadNotifications:unread.rows[0].n");
  });
  it("gates Free vs Business Pro with existing subscription prices", async () => {
    const m = await import("./pulse");
    expect(m.planTierOf(null)).toBe("free");
    expect(m.planTierOf("basic")).toBe("free");
    expect(m.planTierOf("pro")).toBe("pro");
    expect(m.subscriptionPrice("pro")).toBe(999);
    expect(m.PLAN_LIMITS.free).toEqual({ activeCampaigns: 3, teamMembers: 1, surveyQuestions: 3 });
    expect(m.PLAN_LIMITS.pro).toEqual({ activeCampaigns: 50, teamMembers: 10, surveyQuestions: 50 });
    expect(m.publishLimitReached("free", 2)).toBe(false);
    expect(m.publishLimitReached("free", 3)).toBe(true);
    expect(m.publishLimitReached("pro", 49)).toBe(false);
    expect(m.publishLimitReached("pro", 50)).toBe(true);
    expect(m.teamLimitReached("free", 1)).toBe(true);
    expect(m.teamLimitReached("pro", 9)).toBe(false);
    expect(m.usesAdvancedTargeting({ minGritScore: 500 })).toBe(true);
    expect(m.usesAdvancedTargeting({ audience: "students" })).toBe(true);
    expect(m.usesAdvancedTargeting({ location: "Chennai" })).toBe(false);
    const free = m.planGate("free"), pro = m.planGate("pro");
    expect(free.features).toMatchObject({ createCampaign: true, basicAnalytics: true,
      advancedAnalytics: false, detailedReports: false, exportReports: false,
      audienceTargeting: "basic", prioritySupport: false, platformFee: "Tiered 8% / 6% / 5% / 4%" });
    expect(pro.features).toMatchObject({ advancedAnalytics: true, detailedReports: true,
      exportReports: true, audienceTargeting: "advanced", prioritySupport: true, platformFee: "Tiered 5% / 4% / 3% / 2.5%" });
    expect(free.featureTable).toHaveLength(11);
    const routes = read("src/routes/pulse.ts");
    for (const s of ['"/pulse/business/plan"', "PLAN_LIMIT", "PLAN_REQUIRED", "publishGate",
      "advancedLocked", "Exporting detailed research reports", "featureTable"])
      expect(routes, s).toContain(s);
    const js = read("public/pulse/pulse.js");
    for (const s of ["Free vs Business Pro", "lockedCard", "data-upgrade", "Priority support",
      "Advanced targeting is Business Pro", "brand-lime-105"])
      expect(js + read("public/pulse.html"), s).toContain(s);
  });
  it("profile loads lite + instant stale render; custom dropdowns replace native selects", () => {
    const routes = read("src/routes/pulse.ts"); const js = read("public/pulse/pulse.js");
    expect(routes).toContain('req.query.lite');
    expect(routes).toContain("followers_count");
    expect(routes).toContain("pulse_posts_user_status_created_idx");
    expect(js).toContain("/pulse/me?lite=1");
    expect(js).toContain('load("wallet","/pulse/wallet")'); // identity loads immediately, no idle delay (brand-lime-105)
    expect(js).toContain("customSelect");
    expect(js).toContain("communitySelect");
    expect(js).not.toContain('<select name="community"');
    expect(js).not.toContain('<select name="category"');
    expect(js).toContain("No hubs yet");
    expect(js).toContain("data-create-community");
  });
  it("profile never stuck loading: timeout, own-id route, no undefined incoming", () => {
    const js = read("public/pulse/pulse.js");
    expect(js).toContain("AbortController");
    expect(js).toContain("Request timed out");
    expect(js).toContain("String(id)===String(myId()))return viewProfile()");
    const userProfile = js.slice(js.indexOf("function viewUserProfile"), js.indexOf("function viewSettings"));
    expect(userProfile).not.toContain("incoming.length");
    expect(js).toContain("profile-error");
    expect(js).toContain("statCard(");
    expect(js).toContain("earn-balance-grid");
    expect(read("public/pulse/pulse.css")).toContain(".stat-ico");
  });
  it("live search shows grouped results while typing in topbar and Explore", () => {
    const js = read("public/pulse/pulse.js");
    for (const s of ["liveSearch", "liveDropHtml", "exploreSearch", "exploreSearchBody",
      "Type at least 2 characters", "No results for", "ArrowDown", "Escape", "brand-lime-105"])
      expect(js + read("public/pulse.html"), s).toContain(s);
    expect(js).toContain("},250);");
    expect(read("public/pulse/pulse.css")).toContain(".live-drop");
    for (const s of ["followBackPrompt", "followBackPromptHtml", "Follow back?",
      "data-followback-dismiss", "now follow"])
      expect(js, s).toContain(s);
  });

  it("messages: direct inbox, attachments, reply/copy/forward, custom reactions, save", async () => {
    const m = await import("./pulse");
    expect(m.MESSAGE_REACTIONS).toEqual(["love", "grit", "wow", "respect", "funny", "support"]);
    expect(m.isMessageReaction("grit")).toBe(true);
    expect(m.isMessageReaction("thumbsup")).toBe(false);
    expect(m.validateMessageInput("", null)).toMatch(/required/);
    expect(m.validateMessageInput("hi", null)).toBeNull();
    expect(m.validateMessageInput("", { url: "/uploads/pulse-media/a.jpg", kind: "image" })).toBeNull();
    expect(m.validateMessageInput("", { url: "javascript:alert(1)" })).toMatch(/valid uploaded/);
    expect(m.normalizeMessageAttachment({ url: "/uploads/pulse-media/clip.mp4", originalName: "clip.mp4" }))
      .toMatchObject({ kind: "video", name: "clip.mp4" });
    expect(m.normalizeMessageAttachment({ url: "/uploads/pulse-media/doc.pdf", mimeType: "application/pdf" })?.kind).toBe("file");
    const routes = read("src/routes/pulse.ts");
    for (const x of ['"/pulse/messages/:id/react"', '"/pulse/messages/:id/forward"',
      "pulse_message_reactions", "reply_to_id", "attachment JSONB", "forwarded BOOLEAN",
      '"message"', "Reply message not found in this conversation", "messageForParticipant"])
      expect(routes, x).toContain(x);
    expect(read("migrations/migrate-pulse.sql")).toContain("pulse_message_reactions");
    expect(read("src/db/schema/pulse.ts")).toContain("pulseMessageReactionsTable");
    const js = read("public/pulse/pulse.js");
    // Message buttons open the inbox thread directly; no send-message modal.
    expect(js).toContain("function openThread(userId)");
    expect(js).toContain("openThread(d.messageUser)");
    expect(js).not.toContain("function messageModal");
    expect(js).not.toContain('modalHead("Message","Send message")');
    for (const x of ["MSG_REACTIONS", "Pulse Love", "reactionIcon", "openMsgMenu",
      "contextmenu", "pointerdown", "data-msg-reply", "data-msg-copy", "data-msg-forward",
      "data-msg-save", "Save / Download", "msgFile", "/pulse/uploads?purpose=message",
      "brand-lime-105"])
      expect(js + read("public/pulse.html"), x).toContain(x);
    const css = read("public/pulse/pulse.css");
    for (const x of [".msg-menu", ".msg-reaction-bar", ".msg-media", ".msg-reply-bar", ".msg-attach-btn"])
      expect(css, x).toContain(x);
  });
  it("reactions carry their own colours and icon buttons are clearly visible", () => {
    const js = read("public/pulse/pulse.js"); const css = read("public/pulse/pulse.css");
    for (const x of ["reactionStyle", "--rc:", "--rc-soft:", "#E11D48",
      "#BFFF00", "#9333EA", "#F59E0B", "#F97316", "#2563EB", "react-${r[0]}"])
      expect(js, x).toContain(x);
    for (const x of [".msg-reaction-btn{background:var(--rc-soft)",
      ".msg-reaction-btn.mine{background:linear-gradient(135deg,var(--rc),var(--rc2))",
      ".msg-reaction-chip.mine{background:linear-gradient(135deg,var(--rc),var(--rc2))",
      ".msg-actions-btn{width:34px;height:34px;background:#111111;color:#FFFFFF",
      "border:2px solid #111111;opacity:1", ".menu-wrap .iconbtn",
      ".topactions [data-iconbtn]", ".modal-head .iconbtn{background:#111111"])
      expect(css, x).toContain(x);
  });
  it("stat cards are clean premium with no side strip or glow blob", () => {
    const js = read("public/pulse/pulse.js"); const css = read("public/pulse/pulse.css");
    expect(js).toContain('<div class="stat-top"><span class="stat-ico">');
    for (const x of [".stat-top{", ".stat{position:relative;overflow:hidden;min-height:138px",
      "border:1.5px solid #E5E7EB", "background-image:radial-gradient(rgba(217,164,0,.55)"])
      expect(css, x).toContain(x);
    expect(css).not.toContain("inset:0 auto 0 0;width:5px");
    expect(css).not.toContain("left:0;top:0;bottom:0;width:5px");
    expect(css).not.toContain("right:-26px;top:-26px");
  });
  it("hero is a 3-slide swipe carousel with real features, no fake numbers", () => {
    const js = read("public/pulse/pulse.js"); const css = read("public/pulse/pulse.css");
    for (const x of ["HERO_SLIDES", "Hubs", "Earn missions", "GritScore proof",
      "initHeroCarousel", "data-hero-dot", "pointerdown", "pointermove", "pointerup",
      "heroAuto", "prefers-reduced-motion", "ArrowRight"])
      expect(js, x).toContain(x);
    for (const x of [".hero-carousel", ".hero-track", ".hero-slide", ".hero-dot.on i",
      "touch-action:pan-y"])
      expect(css, x).toContain(x);
  });
  it("profile page: clean cover, avatar ring, clickable stats, Posts/Missions/About tabs", () => {
    const js = read("public/pulse/pulse.js"); const css = read("public/pulse/pulse.css");
    const routes = read("src/routes/pulse.ts");
    for (const x of ["profile-shell", "profile-avatar-wrap", "profile-name", "profile-meta",
      "profile-bio", "profile-actions", "profileTabs", "profileAbout", "profileListModal",
      "data-profile-list", "data-share-profile", "Edit profile", "Report",
      'profile:"posts"', 'userprofile:"posts"', "brand-lime-105"])
      expect(js + read("public/pulse.html"), x).toContain(x);
    for (const x of [".profile-cover{height:152px", ".profile-avatar-wrap{margin-top:-54px}",
      ".profile-ring{", ".profile-stats{grid-column:1/-1", "button.profile-stat:hover",
      "html body .profile-tabs button.active{color:#111111!important;box-shadow:inset 0 -3px #BFFF00!important}",
      ".profile-about::before,.profile-missions::before{display:none}",
      "@media(max-width:760px)"])
      expect(css, x).toContain(x);
    // Cover logo fully inside (not clipped at the bottom edge).
    expect(css).toContain(".profile-cover .cover-mark{position:absolute;right:26px;bottom:18px;height:78px");
    expect(css).not.toContain("bottom:-14px;height:150px");
    // Followers/following lists are real accepted follows for any profile.
    expect(routes).toContain('"/pulse/users/:id/followers"');
    expect(routes).toContain('"/pulse/users/:id/following"');
    expect(routes).toContain("f.followee_id=$2 AND f.status='ACCEPTED'");
  });
  it("locked cards readable; Free vs Business Pro clear in locked area and Billing", () => {
    const js = read("public/pulse/pulse.js"); const css = read("public/pulse/pulse.css");
    for (const x of ["PLAN_FEATURES", "planSummaryHtml", "Current plan",
      "3 active campaigns", "50 active campaigns", "Advanced analytics + detailed reports",
      "CSV report export", "Advanced audience targeting", "10 team members",
      "Priority support", "Lower tiered PULSE Campaign Service Fee on top of rewards (5% / 4% / 3% / 2.5%, paid by you)", "plan-current-cell",
      "You are on the Free plan", "Upgrade to Business Pro"])
      expect(js, x).toContain(x);
    // Exact 10-row comparison from the plan table.
    for (const x of ['"Create campaign","Yes","Yes"', '"Publish campaigns","Limited (3 active)","More campaigns (50 active)"',
      '"Advanced analytics","No","Yes"', '"Detailed research reports","No","Yes"',
      '"Audience targeting","Basic","Advanced"', '"Export reports","No","Yes"',
      '"Team members","Limited (1)","Multiple (10)"', '"Priority support","No","Yes"',
      '"PULSE Campaign Service Fee (on top of rewards)","Tiered 8% / 6% / 5% / 4% by reward budget","Tiered 5% / 4% / 3% / 2.5% by reward budget"'])
      expect(js, x).toContain(x);
    // Dark locked card wins over the rich-card light background; text readable.
    for (const x of [".card.locked-card{display:block;background:linear-gradient(135deg,#111111",
      ".card.locked-card h3{color:#FFFFFF", ".card.locked-card p{color:#F3F4F6",
      ".plan-option{background:#FFFFFF;color:#111111",
      ".plan-option.current{border-color:#111111!important;box-shadow:0 0 0 3px #E5E5E5!important",
      ".plan-table td.plan-current-cell{background:#F3F4F6!important",
      ".plan-intro{margin:0;color:#2B2B2B"])
      expect(css, x).toContain(x);
  });
  it("cards are rich black/lime, not plain boring white", () => {
    const css = read("public/pulse/pulse.css");
    for (const x of [".post-card,.community-card,.mission-card", "cardIn", ".stat::after", "No top accent strip anywhere", ".card::before,.post-card::before", "content:none!important", "subtle lime corner glow + dot pattern", "radial-gradient(220px 150px at 100% 0%"])
      expect(css, x).toContain(x);
  });
  it("loading is branded animated loader + skeleton shimmer, no plain clock", () => {
    const js = read("public/pulse/pulse.js"); const css = read("public/pulse/pulse.css");
    const html = read("public/pulse.html");
    for (const x of ["pulseLoader", "pl-orbit", "pl-ring", "pl-arrows", "pl-core",
      "pl-dots", "skeletonHtml", "loadingKind", 'loadingState("Loading the real PULSE feed","feed")',
      'loadingState(label,loadingKind(key))', 'pulseLoader("Loading conversation")',
      'pulseLoader("Searching","pl-small")', "brand-lime-105"])
      expect(js, x).toContain(x);
    // Plain clock loading card is gone (clock icon only for Joined date).
    expect(js).not.toContain('card empty">${icon("clock")}');
    expect(js).not.toContain("Loading comments...</p>");
    expect(js).not.toContain("Loading people...</p>");
    for (const x of [".pulse-loader{", ".pl-ring{", "conic-gradient(from 0deg,#111111",
      "@keyframes plSpin", "@keyframes plSpinRev", "@keyframes plPulse", "@keyframes plDot",
      "@keyframes skShimmer", ".sk-card{", ".sk-profile", ".sk-feed", ".sk-stats-grid",
      "@media(prefers-reduced-motion:reduce)"])
      expect(css, x).toContain(x);
    // First paint boot loader inside #app.
    expect(html).toContain("boot-loading");
    expect(html).toContain("Loading Grit&amp;Gigs PULSE");
    expect(html).toContain("brand-lime-105");
    expect(html).not.toContain("brand-yellow-10");
  });
  it("contrast: no light text on light plan/billing cards", () => {
    const css = read("public/pulse/pulse.css"); const html = read("public/pulse.html");
    for (const x of [".card.locked-card .plan-option .plan-option-sub{",
      "color:#2B2B2B;font-weight:600}",
      ".plan-option .plan-list li,.card.locked-card .plan-option .plan-list li{",
      ".pro-badge,.plan-option .pro-badge", "background:#111111;color:#FFFFFF;padding:5px 10px",
      ".card.plan-card,.card.plan-card h3", ".plan-table thead th.plan-current",
      ".page-head .eyebrow,.flair,.act-chip,.status-pill,.textlink,.crumbs button,",
      "color:#404040}", ".cat-chips button.active,.type-pill input:checked+span,"])
      expect(css, x).toContain(x);
    expect(html).toContain("brand-lime-105");
  });
  it("no native select dropdowns anywhere in PULSE; custom black/lime only", () => {
    const js = read("public/pulse/pulse.js"); const css = read("public/pulse/pulse.css");
    const html = read("public/pulse.html");
    expect(js).not.toContain("<select");
    expect(js).not.toContain("<option");
    for (const x of ['customSelect("sort"', 'customSelect("language"', 'customSelect("appearance"',
      'customSelect("role"', 'customSelect("reason"', 'customSelect("status"',
      '"MEMBER",label:"Member"', '"ADMIN",label:"Admin"', '"REVIEWER",label:"Reviewer"',
      "cselect-chev", "cselect-check", "data-cselect-text", '"Home"', '"End"',
      "closeCSelects", "brand-lime-105"])
      expect(js + html, x).toContain(x);
    for (const x of [".cselect-chev{", ".cselect-check{", ".cselect-opt.selected{",
      "background:linear-gradient(135deg,#111111,#737373)",
      ".cselect.open .cselect-btn{border-color:#111111!important;box-shadow:0 0 0 3px #E5E5E5!important",
      "@keyframes cselectIn"])
      expect(css, x).toContain(x);
    expect(html).toContain("brand-lime-105");
    expect(html).not.toContain("brand-yellow-11");
  });

  it("business team: email invite, pending seats, secure accept/decline", async () => {
    const m = await import("./pulse");
    expect(m.normalizeTeamRole("reviewer")).toBe("REVIEWER");
    expect(m.normalizeTeamRole("owner")).toBeNull();
    expect(m.validateTeamInviteInput({ email: "Teammate@Company.com", role: "ADMIN" })).toBeNull();
    expect(m.validateTeamInviteInput({ email: "not-an-email", role: "MEMBER" })).toContain("valid");
    expect(m.normalizeInviteEmail("  A@B.COM ")).toBe("a@b.com");
    expect(m.teamInviteTokenHash("secret-token")).toMatch(/^[0-9a-f]{64}$/);
    expect(m.teamInviteTokenHash("secret-token")).not.toContain("secret-token");
    expect(m.teamInviteExpired(new Date(Date.now() - 1000))).toBe(true);
    expect(m.teamInviteExpired(new Date(Date.now() + 86400000))).toBe(false);
    expect(m.TEAM_INVITE_EXPIRY_DAYS).toBe(7);

    const routes = read("src/routes/pulse.ts");
    for (const x of ["pulse_business_team_invites", "token_hash TEXT NOT NULL UNIQUE",
      "pulse_team_invites_pending_uidx", '"/pulse/business/team/invites/:id/resend"',
      '"/pulse/business/team/invite/:token"', '"/pulse/business/team/invite/:token/respond"',
      "INVITE_PENDING", "INVITE_EMAIL_MISMATCH", "INVITE_EXPIRED", "seatsUsed",
      "including pending invites", "sendPulseTeamInviteEmail", "Team invite accepted",
      "crypto.randomBytes(32)", "FOR UPDATE OF i"])
      expect(routes, x).toContain(x);
    // Direct add is gone: creating a team entry only creates a pending invite.
    expect(routes).not.toContain("Added to a business team");
    expect(read("migrations/migrate-pulse.sql")).toContain("pulse_business_team_invites");
    expect(read("src/db/schema/pulse.ts")).toContain("pulseBusinessTeamInvitesTable");

    const email = await import("../lib/email");
    const html = email.pulseTeamInviteEmailHtml({
      brandName: "Acme <Research>", inviterName: "Amu", role: "REVIEWER",
      inviteUrl: "https://www.gritandgigs.in/?team_invite=abc123",
      expiresAt: new Date("2027-01-07T00:00:00Z"),
    });
    for (const x of ["/pulse/logo-black.png?v=brand-lime-105", 'alt="Grit&amp;Gigs PULSE"',
      "Grit&amp;Gigs", "PULSE", "TEAM INVITATION", "Join Acme &lt;Research&gt; on PULSE",
      "Reviewer", "Review and approve submissions", "Accept invitation",
      "team_invite=abc123", "#111111", "#BFFF00", "#F6FFDB"])
      expect(html, x).toContain(x);
    expect(html).not.toContain("#6C3FE8");

    const js = read("public/pulse/pulse.js"); const css = read("public/pulse/pulse.css");
    for (const x of ["Pending invites", "Send email invite", "data-resend-invite",
      "data-cancel-invite", "openTeamInvite", "team_invite", "pulse_team_invite",
      "data-team-invite-respond", "Accept and join", "Different account signed in",
      "Log in to accept", "Create account", "brand-lime-105"])
      expect(js, x).toContain(x);
    for (const x of [".team-shell{", ".team-seat-ring{", ".invite-row{",
      ".modal-invite{", ".invite-hero{", ".invite-role{", ".invite-actions{"])
      expect(css, x).toContain(x);
    expect(read("public/pulse.html")).toContain("brand-lime-105");
    expect(read("public/pulse.html")).not.toContain("brand-yellow-12");
  });

  it("leaderboard rows are premium, building score is a small chip", () => {
    const js = read("public/pulse/pulse.js"); const css = read("public/pulse/pulse.css");
    for (const x of ["leaderboardRowHtml", "leaderboardScoreHtml", "rank-medal", "Champion",
      "Runner-up", "rank-avatar", "rank-meta", "approved mission", "First mission pending",
      "rank-building-chip", "Building score", "Complete a mission to rise", "rank-title",
      "rank-score-panel scored", "rank-follow", "leaderboard-list", "brand-lime-105"])
      expect(js, x).toContain(x);
    // The old repeated giant Inter score on the right is gone.
    expect(js).not.toContain('<strong class="rank-score">');
    for (const x of [".leaderboard-list{", ".rank-row{display:grid",
      "grid-template-columns:64px 56px minmax(0,1fr) 196px 112px",
      "Leaderboard clean premium rows", ".rank-title{", ".rank-medal small{display:none}",
      ".rank-medal-1{", ".rank-top-1{", ".rank-top-2{", ".rank-top-3{",
      ".rank-building-chip{", ".rank-score-track{", ".rank-actions{",
      "@media(max-width:900px)", "@media(max-width:560px)",
      ".rank-score-panel{grid-column:1/4;grid-row:3"])
      expect(css, x).toContain(x);
    expect(read("public/pulse.html")).toContain("brand-lime-105");
    expect(read("public/pulse.html")).not.toContain("brand-yellow-14");
  });

  it("My City: normalized profile city, honest empty state, community city saved", async () => {
    const m = await import("./pulse");
    expect(m.normalizeCity("  chennai ")).toBe("chennai");
    expect(m.normalizeCity("New   Delhi")).toBe("New Delhi");
    expect(m.normalizeCity("   ")).toBeNull();
    expect(m.normalizeCity(null)).toBeNull();
    const routes = read("src/routes/pulse.ts");
    for (const x of ['"city", "joined"', "cityMissing:true", "cityMissing: true",
      "normalizeCity(req.user?.city)", "invalidateUserCache(req.user!.id)",
      "ALTER TABLE pulse_communities ADD COLUMN IF NOT EXISTS city TEXT",
      "ALTER TABLE pulse_communities ADD COLUMN IF NOT EXISTS category TEXT",
      "INSERT INTO pulse_communities (slug,name,title,description,category,city,creator_id,avatar_url,banner_url)",
      "city=CASE WHEN $9 THEN $5 ELSE city END",
      "regexp_replace(COALESCE(${cityExpr('u','$3::uuid')},''),'\\\\s+',' ','g')",
      "regexp_replace(COALESCE(c.city,''),'\\\\s+',' ','g')"])
      expect(routes + read("src/lib/pulse-core.ts"), x).toContain(x);
    expect(routes).not.toContain('message:"Add your city to your profile or pass ?city="');
    const js = read("public/pulse/pulse.js");
    for (const x of ['["city","My City"]', "Set your city first", "Set your city",
      "Showing hubs for", "No ${city||\"city\"} hubs yet",
      'invalidatePrefix("leaderboard:city")', 'invalidatePrefix("communities:")',
      'name="city"', "city:String(d.get(\"city\")"])
      expect(js, x).toContain(x);
    expect(read("migrations/migrate-pulse.sql")).toContain("pulse_communities_city_idx");
    expect(read("src/db/schema/pulse.ts")).toContain('city: text("city")');
  });

  it("Google buttons never overflow: icon + label fit every container", () => {
    const js = read("public/pulse/pulse.js");
    expect(js).toContain('<span class="google-label">Continue with Google</span>');
    expect(js).toContain('width="20" height="20"');
    const css = read("public/pulse/pulse.css");
    for (const x of [".google-btn{box-sizing:border-box;max-width:100%;min-width:0",
      ".google-btn svg{width:20px;height:20px;flex:0 0 20px",
      ".google-label{white-space:nowrap;min-width:0",
      ".side-login{padding:16px 14px;overflow:hidden}",
      ".side-login .side-google,.side-login .side-login-btn{width:100%;height:48px",
      "font-size:12.5px;padding:0 8px;gap:8px",
      ".auth-google,.invite-google,.pc-btn{width:100%"])
      expect(css, x).toContain(x);
    expect(read("public/pulse.html")).toContain("brand-lime-105");
    expect(read("public/pulse.html")).not.toContain("brand-yellow-14");
  });

  it("Preferences use premium toggles, no blue native checkboxes anywhere", () => {
    const js = read("public/pulse/pulse.js");
    for (const x of ["function prefToggle(", 'class="pref-row"', 'class="pref-switch"',
      'class="pref-track"', "Notifications", "Privacy",
      'prefToggle("notifyMissions","briefcase","Mission updates"',
      'prefToggle("notifyCommunities","users","Hub updates"',
      'prefToggle("notifyMessages","message","Messages"',
      'prefToggle("notifyAccount","wallet","Account & payments"',
      'prefToggle("publicProfile","user","Public profile"',
      'prefToggle("showCity","pin","Show my city"',
      'prefToggle("showGritScore","trophy","Show my GritScore"',
      'class="check-row"', 'class="check-box"',
      'notifications:{missions:!!d.get("notifyMissions")',
      'showCity:!!d.get("showCity")'])
      expect(js, x).toContain(x);
    // every checkbox is wrapped in a custom control, never bare native
    const boxes = js.match(/<input type="checkbox"[^>]*>/g) || [];
    expect(boxes.length).toBe(7); // + approve checklist + hub pic/banner remove (custom check-row)
    expect(js).not.toContain("Notify me about missions</label>");
    const css = read("public/pulse/pulse.css");
    for (const x of ['input[type="checkbox"]{accent-color:#111111}',
      ".pref-switch input:checked+.pref-track{background:linear-gradient(90deg,#111111",
      ".pref-row:has(input:checked)", ".check-row input:checked+.check-box",
      ".pref-switch input:focus-visible+.pref-track"])
      expect(css, x).toContain(x);
    expect(read("public/pulse.html")).toContain("brand-lime-105");
    expect(read("public/pulse.html")).not.toContain("brand-yellow-15");
  });

  it("Hub terminology everywhere user-facing, internal routes unchanged", () => {
    const js = read("public/pulse/pulse.js");
    const html = read("public/pulse.html");
    for (const x of ['"Hubs"', '"Join Hubs"', '"Create hub"', '"h/Hubs"', '"My Hubs"',
      'Suggested hubs', '"No hubs yet"', '"Hub updates"', '"Search hubs"',
      'Handle (h/...)', 'replace(/^r\\//,"h/")'])
      expect(js, x).toContain(x);
    for (const x of ['"Communities"', "Create community", "Join Communities", "r/Communities",
      "Suggested communities", "No communities yet", "Community updates", "Search communities"])
      expect(js, x).not.toContain(x);
    expect(html).toContain("people join hubs");
    expect(html).toContain("brand-lime-105");
    // internal API/DB names stay for compatibility
    const src = read("src/routes/pulse.ts");
    expect(src).toContain('router.post("/pulse/communities"');
    expect(src).toContain("pulse_communities");
    expect(src).toContain("`h/${slug}`");
    expect(src).toContain('"Hub not found"');
    const css = read("public/pulse/pulse.css");
    expect(css).toContain(".pref-group-ico,.ntf-ico{width:46px");
    expect(css).toContain(".pref-group-ico svg,.ntf-ico svg{width:23px");
    expect(css).toContain(".ntf-ico svg,.statico svg");
    expect(css).toContain(".btn.google-btn,.side-login .btn.google-btn.side-google");
    expect(css).toContain("justify-content:center!important");
    expect(read("public/pulse.html")).toContain("brand-lime-105");
  });

  it("Inter everywhere: no Syne font in public, long profile names wrap cleanly", () => {
    const html = read("public/pulse.html");
    const css = read("public/pulse/pulse.css");
    const js = read("public/pulse/pulse.js");
    for (const text of [html, css, js]) expect(text).not.toContain("Syne");
    expect(html).toContain("family=Inter:wght@400;500;600;700;800");
    expect(html).toContain("brand-lime-105");
    expect(html).not.toContain("brand-yellow-18");
    for (const x of ["Inter everywhere, long-name wrap (brand-lime-105)",
      "font-family:Inter,system-ui",
      ".profile-name{font-size:clamp(24px,3vw,30px)",
      "overflow-wrap:break-word;word-break:normal;hyphens:none;text-wrap:balance"])
      expect(css, x).toContain(x);
    expect(read("src/lib/email.ts")).not.toContain("Syne");
  });

  it("Join card buttons clear of edges, premium avatar fallback letter", () => {
    const css = read("public/pulse/pulse.css");
    for (const x of ["Join card spacing + premium avatar fallback (brand-lime-105)",
      ".side-login{padding:18px;gap:11px;box-sizing:border-box}",
      "width:calc(100% - 4px);max-width:calc(100% - 4px);margin:0 2px",
      ".avatar.grad-a,.avatar.grad-b,.avatar.grad-c,.avatar.grad-d,.avatar.grad-e",
      "radial-gradient(circle at 50% 40%,#2B2B2B 0%,#111111 62%,#111111 150%)",
      "color:#111111;font-weight:800",
      "inset 0 0 0 2px rgba(17,17,17,.55)",
      ".avatar:has(img){background:#111111",
      "#topAvatar{color:#FFFFFF!important}"])
      expect(css, x).toContain(x);
    expect(read("public/pulse.html")).toContain("brand-lime-105");
    expect(read("public/pulse.html")).not.toContain("brand-yellow-19");
  });

  it("Google label definitively fits the 248px sidebar Join card", () => {
    const css = read("public/pulse/pulse.css");
    for (const x of ["Google label definitive fit (brand-lime-105)",
      ".side-login{padding:12px;gap:10px;box-sizing:border-box;overflow:visible}",
      "padding:0 6px;gap:6px;font-size:11.5px",
      ".side-login .btn.google-btn.side-google>svg{width:18px;height:18px;flex:0 0 18px}",
      ".btn.google-btn>.google-label{flex:0 0 auto}",
      ".btn.google-btn.auth-google,.btn.google-btn.invite-google{",
      "padding:0 12px;gap:8px;font-size:14px;overflow:visible}"])
      expect(css, x).toContain(x);
    expect(read("public/pulse.html")).toContain("brand-lime-105");
    expect(read("public/pulse.html")).not.toContain("brand-yellow-20");
  });

  it("auth and all field inputs have visible borders and readable placeholders", () => {
    const css = read("public/pulse/pulse.css");
    for (const x of ["Visible input borders (brand-lime-105)",
      ".modal-auth .field input,",
      "border:1.5px solid #525252;background:#FAFAFA;color:#111111",
      "box-shadow:0 0 0 4px rgba(17,17,17,.45)",
      ".modal-auth .field input::placeholder",
      "color:#525252;opacity:1",
      ".searchbox,.msg-search{border:1.5px solid #525252"])
      expect(css, x).toContain(x);
    expect(read("public/pulse.html")).toContain("brand-lime-105");
    expect(read("public/pulse.html")).not.toContain("brand-yellow-21");
  });
  it("tiered service fee on top: owner pays, contributor full reward, admin + badge audit", async () => {
    const m = await import("./pulse");
    expect(m.commissionFor(1000, false)).toEqual({ pct: 8, fee: 80, net: 1000, total: 1080 });
    expect(m.commissionFor(1000, true)).toEqual({ pct: 5, fee: 50, net: 1000, total: 1050 });
    const routes = read("src/routes/pulse.ts");
    for (const x of ["PLATFORM_FEE", "platform_fee_pct", "feeBasis", "owner_on_top",
      '"/pulse/admin/overview"', '"/pulse/admin/hubs"', '"/pulse/admin/posts"',
      '"/pulse/admin/campaigns"', '"/pulse/admin/plans"', '"/pulse/admin/withdrawals"',
      '"/pulse/admin/withdrawals/:id/confirm"', '"/pulse/admin/withdrawals/:id/reject"',
      "WITHDRAWAL_REFUND", "commission: commission.rows[0]"])
      expect(routes, x).toContain(x);
    const js = read("public/pulse/pulse.js"); const css = read("public/pulse/pulse.css");
    for (const x of ["Manual payout queue", "Confirm paid", "Copy UPI", "Commission earned",
      "Tiered PULSE Campaign Service Fee on top of rewards (8% / 6% / 5% / 4%, paid by you)", "Lower tiered PULSE Campaign Service Fee on top of rewards (5% / 4% / 3% / 2.5%, paid by you)", "You always receive the full reward",
      "Contributor receives per approval", "bpFeeLabel", "wallet-fee-note", "adminDashboard"])
      expect(js, x).toContain(x);
    for (const x of [".plan-current-tag",
      "padding:6px 12px", "line-height:1.35", ".admin-upi code", ".payout-row"])
      expect(css, x).toContain(x);
  });

  it("all PULSE textareas are fixed-height with counter clear of text", () => {
    const css = read("public/pulse/pulse.css");
    expect(css).not.toContain("resize:vertical");
    expect(css).not.toContain("resize:both");
    for (const x of ["Fixed textarea boxes + counter (brand-lime-105)",
      "textarea{resize:none!important;box-sizing:border-box}",
      ".field textarea,.modal .field textarea,.share-form textarea{",
      "height:124px;min-height:124px;max-height:124px",
      '.field textarea[rows="3"]',
      '.field textarea[rows="4"]',
      ".camp-objective textarea{",
      "padding:14px 16px 42px",
      ".char-count{",
      "right:14px;bottom:12px;z-index:1;pointer-events:none",
      ".msg-composer textarea{",
      "height:50px;min-height:50px;max-height:50px;overflow-y:auto",
      "box-shadow:0 0 0 4px rgba(17,17,17,.45)"])
      expect(css, x).toContain(x);
    expect(read("public/pulse.html")).toContain("brand-lime-105");
    expect(read("public/pulse.html")).not.toContain("brand-yellow-24");
  });

  it("primary buttons are lime with black text, black buttons keep white letters", () => {
    const css = read("public/pulse/pulse.css");
    for (const x of ["Primary buttons lime, black-button contrast audit (brand-lime-105)",
      ".btn,.btn.dark,.btn.cm-btn,.btn.composer-post,.btn.people-search-btn,",
      "background:#111111;color:#FFFFFF;border:1.5px solid #111111;",
      "min-height:46px;padding:11px 22px;line-height:1.25;font-weight:800;",
      ".btn:hover,.btn.dark:hover",
      "background:#111111;color:#FFFFFF;border-color:#111111}",
      ".btn.small{min-height:40px;padding:9px 18px;line-height:1.25}",
      ".btn svg,.btn.dark svg{stroke:#111111}",
      ".dpick-foot-btn,.topup-preset.active,.msg-send,.readall:hover,",
      "background:#111111;color:#FFFFFF;border-color:#111111}",
      ".dpick-foot-btn{min-height:46px;padding:11px 20px;line-height:1.25;font-weight:800}",
      ".cat-chips button.active,.feed-tabs button.active,.sortbar button.active,"])
      expect(css, x).toContain(x);
    expect(read("public/pulse.html")).toContain("brand-lime-105");
    expect(read("public/pulse.html")).not.toContain("brand-yellow-25");
  });

  it("button contrast final audit: no black pill hides its word (brand-lime-105)", () => {
    const sheets = ["public/pulse/pulse.css", "public/css/pulse-info.css",
      "public/css/blog.css", "public/css/main.css", "public/assets/feed.css",
      "public/assets/gritscore.css", "public/assets/insta-home.css"];
    for (const f of sheets) {
      const css = read(f);
      expect(css, f).toContain("Button contrast final audit (brand-lime-105)");
      expect(css, f).toContain("html body .btn,html body .btn.dark,html body a.btn,html body button.btn,");
      if (f === "public/pulse/pulse.css") {
        // brand-lime-105: generic buttons neutral black/white, lime only on named CTAs
        expect(css, f).toContain("html body .btn,html body .btn.dark,html body a.btn,html body button.btn{background:#111111!important;color:#FFFFFF!important;");
        expect(css, f).toContain("background:#BFFF00!important;color:#111111!important;border-color:#BFFF00!important}");
      } else {
        expect(css, f).toContain("background:#BFFF00!important;color:#111111!important;");
        expect(css, f).toContain("html body .btn.hero-ghost{background:#111111!important;color:#BFFF00!important;");
      }
      expect(css, f).toContain("html body .btn *,html body a.btn *,html body button.btn *,");
      expect(css, f).toContain("html body .pulse-links a,html body .links a");
    }
    expect(read("public/admin.html")).toContain("Button contrast final audit (brand-lime-105)");
    expect(read("public/pulse.html")).toContain("brand-lime-105");
    expect(read("public/pulse.html")).not.toContain("brand-yellow-41");
    const pulseCss = read("public/pulse/pulse.css");
    expect(pulseCss).toContain("html body .topactions #topGoogle[hidden]");
    expect(pulseCss).toContain("html body .topactions .btn.top-google[hidden]");
    const pulseJs = read("public/pulse/pulse.js");
    expect(pulseJs).toContain('tg.hidden=authed;tg.style.display=authed?"none":""');
    expect(pulseJs).toContain('loginBtn.hidden=authed;loginBtn.style.display=authed?"none":""');
  });

  it("badge contrast final audit: Current plan lime/black, no hidden badge word (brand-lime-105)", () => {
    const css = read("public/pulse/pulse.css");
    for (const x of ["Badge contrast final audit (brand-lime-105)",
      "html body .plan-current-tag,html body .plan-option .plan-current-tag,",
      "html body .card.locked-card .plan-option .plan-current-tag{",
      "background:#111111!important;color:#FFFFFF!important;",
      "html body .type-badge,html body .sidebar .navitem.active .nav-badge,",
      "background:#111111!important;color:#FFFFFF!important;border:1.5px solid #111111!important}",
      "html body .admin-chip,html body .chip,html body .flair,html body .tag,",
      "html body .badge,html body .sidebar .nav-badge,html body .topactions .badge{",
      "html body .tx-status{color:#404040!important}"])
      expect(css, x).toContain(x);
    expect(read("public/pulse/pulse.js")).toContain('<span class="plan-current-tag">Current plan</span>');
    expect(read("public/pulse.html")).toContain("brand-lime-105");
    expect(read("public/pulse.html")).not.toContain("brand-yellow-42");
  });

  it("uses the new black/lime logo-mark favicon at every size", () => {
    const html = read("public/pulse.html");
    for (const x of [
      '<link rel="icon" href="/favicon.ico?v=brand-lime-105" sizes="16x16 32x32 48x48 64x64">',
      '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16.png?v=brand-lime-105">',
      '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png?v=brand-lime-105">',
      '<link rel="icon" type="image/png" sizes="48x48" href="/favicon-48.png?v=brand-lime-105">',
      '<link rel="icon" type="image/png" sizes="64x64" href="/favicon-64.png?v=brand-lime-105">',
      '<link rel="icon" type="image/png" sizes="96x96" href="/favicon-96.png?v=brand-lime-105">',
      '<link rel="icon" type="image/png" sizes="192x192" href="/favicon-192.png?v=brand-lime-105">',
      '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=brand-lime-105">',
    ]) expect(html, x).toContain(x);
    expect(html).not.toContain('rel="icon" href="/pulse/logo-mark.png');
    expect(html).not.toContain("brand-yellow-26");
    const pngSize = (f: string) => {
      const b = readFileSync(path.join(root, f));
      expect(b.subarray(1, 4).toString()).toBe("PNG");
      return [b.readUInt32BE(16), b.readUInt32BE(20)];
    };
    for (const size of [16, 32, 48, 64, 96, 192])
      expect(pngSize(`public/favicon-${size}.png`)).toEqual([size, size]);
    expect(pngSize("public/apple-touch-icon.png")).toEqual([180, 180]);
    const ico = readFileSync(path.join(root, "public/favicon.ico"));
    expect(ico.readUInt16LE(4)).toBe(4); // 16/32/48/64 entries
    expect(read("public/favicon.svg")).toContain("data:image/png;base64,");
    expect(read("public/favicon.svg")).not.toContain("#6C3FE8");
  });


  it("withdraw form never has min greater than max", () => {
    const js = read("public/pulse/pulse.js");
    expect(js).toContain("Minimum withdrawal is");
    expect(js).toContain('max="${Math.max(bal,minW)}"');
    expect(js).not.toContain('max="${Number(w.withdrawableBalance||0)}"');
    expect(js).toContain('min="1" max="1000" step="1"');
    expect(js).toContain('min="10" max="100000" step="1"');
    expect(read("public/pulse.html")).toContain("brand-lime-105");
  });


  it("admin page is PULSE black/lime PULSE-only tabs, notif icons per type", () => {
    const admin = read("public/admin.html");
    expect(admin).toContain("PULSE Admin");
    expect(admin).toContain("/pulse/logo.png?v=brand-lime-105");
    expect(admin.toLowerCase()).not.toContain("violet");
    expect(admin).not.toContain("#6C3FE8");
    for (const tab of ["users","reports","kyc",
      "pulse-dashboard","pulse-hubs","pulse-posts","pulse-campaigns","pulse-submissions",
      "pulse-payments","pulse-withdrawals","pulse-business","pulse-disputes","pulse-audit"])
      expect(admin, tab).toContain('data-p="' + tab + '"');
    for (const x of ["loadPulseAdmin","Confirm paid","Reject and refund","tiered Free 8%","Business Pro","pulseAdminAuth" ])
      if (x !== "pulseAdminAuth") expect(admin, x).toContain(x);
    expect(read("src/routes/pulse.ts")).toContain("pulseAdminAuth");
    expect(read("src/middlewares/adminAuth.ts")).toContain("x-admin-key");
    const js = read("public/pulse/pulse.js");
    for (const x of ["function notifIcon","ntf-follow","ntf-like","ntf-comment","ntf-mission",
      "ntf-payment","ntf-hub","ntf-message","ntf-team","ntf-dispute","ntf-system",
      'ic="heart"','"target"','ic="wallet"','ic="hub"','ic="shield"','ic="bell"'])
      expect(js + read("public/pulse/pulse.css"), x).toContain(x);
    expect(read("public/pulse.html")).toContain("brand-lime-105");
  });


  it("live unread badges poll and clear on thread open", () => {
    const js = read("public/pulse/pulse.js");
    for (const x of ["pollUnread","startUnreadPoll","/pulse/unread","99+","bottom-ico","setInterval(pollUnread,15000)"])
      expect(js + read("public/pulse/pulse.css"), x).toContain(x);
    expect(read("src/routes/pulse.ts")).toContain('"/pulse/unread"');
  });


  it("withdraw minimum is ₹100", () => {
    expect(read("src/routes/pulse.ts")).toContain("whole rupee amount (minimum ₹100)");
    expect(read("src/routes/pulse.ts")).toContain("minWithdrawal: MIN_WITHDRAWAL_INR");
    expect(read("public/pulse/pulse.js")).toContain("w.minWithdrawal||100");
  });


  it("preferences icons aligned and KYC submit/admin review flow (brand-lime-105)", () => {
    const js = read("public/pulse/pulse.js"), css = read("public/pulse/pulse.css");
    for (const x of ["function kycCard", 'load("kyc","/kyc/status")', 'id="kycForm"', 'name="fullName"',
      'name="idNumber"', 'fileDrop("file"', '"/kyc/submit"', "Submit KYC for review", "KYC under review"])
      expect(js, x).toContain(x);
    for (const x of [".pref-group-head,.pref-row{display:grid;grid-template-columns:46px",
      ".pref-group-ico,.pref-ico{width:46px!important;height:46px!important", "place-items:center!important"])
      expect(css, x).toContain(x);
    const kyc = read("src/routes/kyc.ts");
    for (const x of ["idNumberMasked", "only the masked tail is stored", "allowedDocTypes",
      "A rejection reason is required", "kycVerified: status === \"APPROVED\""])
      expect(kyc, x).toContain(x);
    const admin = read("public/admin.html");
    for (const x of ["reviewKycInline", "View ID", "Reject reason", "idNumberMasked"])
      expect(admin, x).toContain(x);
    expect(read("public/pulse.html")).toContain("brand-lime-105");
  });


  it("premium design pass + custom file dropzone everywhere (brand-lime-105)", () => {
    const js = read("public/pulse/pulse.js"), css = read("public/pulse/pulse.css");
    for (const x of ["function fileDrop", "function renderFileDrop", "data-file-drop",
      "data-file-remove", "data-file-required", "Drop your ID here or browse",
      "Drop evidence here or browse", "Add photos or video", "URL.createObjectURL"])
      expect(js, x).toContain(x);
    // No visible native file input: only dropzone + hidden avatar/message inputs
    const fileInputs = js.match(/<input[^>]*type="file"[^>]*>/g) || [];
    for (const tag of fileInputs)
      expect(tag, tag).toMatch(/file-drop-input|data-avatar-upload|id="msgFile"/);
    for (const x of [".file-drop{", ".file-drop-ico{", ".file-item{", ".file-remove{",
      ".kyc-form{display:grid;grid-template-columns:1fr 1fr",
      "#prefsForm{display:grid;grid-template-columns:1fr 1fr", "brand-lime-105"])
      expect(css, x).toContain(x);
    const admin = read("public/admin.html");
    for (const x of ["Premium design pass (brand-lime-105)", "select.fi{appearance:none",
      ".ni svg{width:34px;height:34px", ".tbl{min-width:640px}"])
      expect(admin, x).toContain(x);
    expect(read("public/pulse.html")).toContain("brand-lime-105");
  });


  it("withdraw reflect note on card/UI/admin/email (brand-lime-105)", () => {
    const js = read("public/pulse/pulse.js"), css = read("public/pulse/pulse.css");
    const note = "Money will reflect within 42 hours after approval.";
    for (const x of ['const WITHDRAW_REFLECT_NOTE="' + note + '"',
      "isWithdraw?WITHDRAW_REFLECT_NOTE", "withdraw-reflect-note",
      'toast("Withdrawal requested. "+WITHDRAW_REFLECT_NOTE)'])
      expect(js, x).toContain(x);
    // card + withdraw form + withdrawals list + admin queue + toast
    expect(js.split("WITHDRAW_REFLECT_NOTE").length - 1).toBeGreaterThanOrEqual(6);
    expect(css).toContain(".withdraw-reflect-note{");
    expect(css).toContain("brand-lime-105");
    const admin = read("public/admin.html");
    expect(admin.split(note).length - 1).toBeGreaterThanOrEqual(3);
    const email = read("src/lib/email.ts");
    for (const x of ['WITHDRAWAL_REFLECT_NOTE = "' + note + '"',
      "withdrawalEmailHtml", "sendWithdrawalEmail"])
      expect(email, x).toContain(x);
    const route = read("src/routes/pulse.ts");
    for (const x of ["sendWithdrawalEmail", "WITHDRAWAL_REFLECT_NOTE", "reflectNote"])
      expect(route, x).toContain(x);
    expect(read("src/routes/admin.ts")).toContain("WITHDRAWAL_REFLECT_NOTE");
    expect(read("public/pulse.html")).toContain("brand-lime-105");
  });

  it("withdraw double-spend audit: integer amount, strict UPI, idempotency, atomic admin claim (brand-lime-105)", () => {
    const lib = read("src/lib/withdrawals.ts");
    for (const x of ["parseWithdrawAmount", "Number.isInteger", "isValidUpiId", "normalizeIdempotencyKey"])
      expect(lib, x).toContain(x);
    const route = read("src/routes/pulse.ts");
    for (const x of ["parseWithdrawAmount(req.body?.amount)", "isValidUpiId(upi)",
      "idempotency_key", "withdrawal_requests_user_idem_uidx",
      "balance-COALESCE(bonus_balance,0)>=$2", "AND balance>=$2",
      "SELECT kyc_verified FROM users WHERE id=$1 FOR UPDATE"])
      expect(route, x).toContain(x);
    const users = read("src/routes/users.ts");
    for (const x of ["parseWithdrawAmount(req.body?.amount)", "isValidUpiId(upiId)", "DUPLICATE_REQUEST"])
      expect(users, x).toContain(x);
    const admin = read("src/routes/admin.ts");
    expect(admin).toContain("status = 'PENDING' RETURNING id");
    expect(admin).toContain("ALREADY_PROCESSED");
    expect(read("public/pulse/pulse.js")).toContain("idempotencyKey:f.dataset.idem");
  });

  it("campaign types have type-specific create/submit/approve flows (brand-lime-105)", async () => {
    const m = await import("./pulse");
    // Create config validation per type
    expect(m.normalizeCampaignType("field")).toBe("Field (On-site)");
    expect(m.normalizeCampaignConfig("Online", { websiteUrl: "https://x.in/p", checkItems: "Price" }).config)
      .toMatchObject({ websiteUrl: "https://x.in/p", checkItems: ["Price"] });
    expect(m.normalizeCampaignConfig("Online", { checkItems: "Price" }).error).toMatch(/link/);
    expect(m.normalizeCampaignConfig("Field (On-site)", { placeName: "Shop", area: "Chennai", checkItems: "Rice price" }).config)
      .toMatchObject({ placeName: "Shop", area: "Chennai" });
    expect(m.normalizeCampaignConfig("Field (On-site)", { placeName: "Shop" }).error).toBeTruthy();
    expect(m.normalizeCampaignConfig("Survey", { question: "Which brand?", options: "A\nB\nC" }).config)
      .toMatchObject({ question: "Which brand?", options: ["A", "B", "C"] });
    expect(m.normalizeCampaignConfig("Survey", { question: "Which brand?", options: "Only one" }).error).toMatch(/at least 2 options/);
    expect(m.normalizeCampaignConfig("Survey", { options: "A\nB" }).error).toMatch(/poll question/);
    expect(m.normalizeCampaignConfig("App Testing", { appName: "App", appLink: "https://play.google.com/x", testSteps: "Sign up" }).config)
      .toMatchObject({ appName: "App", platform: "Android" });
    expect(m.normalizeCampaignConfig("App Testing", { appName: "App" }).error).toMatch(/link/);
    // Submit evidence validation per type
    const photo = ["pulse-private:123e4567-e89b-12d3-a456-426614174000"];
    expect(m.validateSubmissionEvidence("Online", {}, { summary: "Checked the price today" }, []).error).toMatch(/link or a screenshot/);
    expect(m.validateSubmissionEvidence("Online", {}, { summary: "Checked the price today", link: "https://x.in/p" }, []).evidence)
      .toMatchObject({ type: "Online", link: "https://x.in/p" });
    expect(m.validateSubmissionEvidence("Field (On-site)", {}, { summary: "Visited and checked", visitedPlace: "Shop" }, []).error).toMatch(/photo/);
    expect(m.validateSubmissionEvidence("Field (On-site)", {}, { summary: "Visited and checked", visitedPlace: "Shop" }, photo).evidence)
      .toMatchObject({ visitedPlace: "Shop" });
    const pollCfg = { question: "Which brand?", options: ["A", "B"] };
    expect(m.validateSubmissionEvidence("Survey", pollCfg, {}, []).error).toMatch(/Select one/);
    expect(m.validateSubmissionEvidence("Survey", pollCfg, { selectedOption: "Nope" }, []).error).toMatch(/Select one/);
    expect(m.validateSubmissionEvidence("Survey", pollCfg, { selectedOption: "B", optionalText: "Cheaper" }, []).evidence)
      .toMatchObject({ selectedOption: "B", optionIndex: 1, optionalText: "Cheaper" });
    expect(m.surveyResults(pollCfg, [{ selectedOption: "A" }, { selectedOption: "B" }, { selectedOption: "B" }, { selectedOption: "junk" }]))
      .toMatchObject({ total: 3, options: [{ option: "A", count: 1, pct: 33 }, { option: "B", count: 2, pct: 67 }] });
    // Legacy text-question survey still validates
    expect(m.validateSubmissionEvidence("Survey", { questions: ["Q1?"] }, { answers: ["A1"] }, []).evidence)
      .toMatchObject({ answers: [{ question: "Q1?", answer: "A1" }] });
    expect(m.validateSubmissionEvidence("App Testing", {}, { summary: "Signup worked fine", device: "Redmi Note 13" }, []).error).toMatch(/screenshot/);
    expect(m.validateSubmissionEvidence("App Testing", {}, { summary: "Signup worked fine", device: "Redmi Note 13", rating: 4 }, photo).evidence)
      .toMatchObject({ device: "Redmi Note 13", rating: 4 });
    // Approve checklist must be fully ticked
    for (const t of m.CAMPAIGN_TYPES) {
      const keys = m.APPROVAL_CHECKLISTS[t].map(([k]) => k);
      expect(m.validateApprovalChecklist(t, keys)).toBeNull();
      expect(m.validateApprovalChecklist(t, keys.slice(1))).toMatch(/Tick every/);
      expect(m.validateApprovalChecklist(t, [])).toMatch(/Tick every/);
    }
    // Wiring: stored type/config, routes, frontend fields, dropdown flip
    const route = read("src/routes/pulse.ts");
    for (const x of ["campaign_type TEXT", "type_config JSONB", "normalizeCampaignConfig(campaignType",
      "validateSubmissionEvidence(normalizeCampaignType", "validateApprovalChecklist(normalizeCampaignType",
      "approvalChecklist"]) expect(route, x).toContain(x);
    const js = read("public/pulse/pulse.js");
    for (const x of ["campaignTypeFieldsHtml", "syncCampaignType", "typeConfig", "data-approve-check",
      "positionCSelect", "positionDatePick", "flip-up", "portalPop", "anchorPop", "visualViewport", "repositionPops", "popOwner", "visitedPlace", "answers=", "surveyQuestion", "surveyOption", "selectedOption", "optionalText", "surveyResultsHtml", "Survey results"])
      expect(js, x).toContain(x);
    const css = read("public/pulse/pulse.css");
    for (const x of [".type-fields{", ".approve-box{", ".cselect-menu,.dpick-pop{z-index:9999}"])
      expect(css, x).toContain(x);
    expect(read("public/pulse.html")).toContain("brand-lime-105");
  });

  it("field simple check items (no builder/plan limit), legacy questions still submit (brand-lime-105)", async () => {
    const m = await import("./pulse");
    const base = { placeName: "Saravana Stores", area: "T. Nagar, Chennai" };
    // Create: simple check items, one per line, no Free/Pro question limit
    const cfg = m.normalizeCampaignConfig("Field (On-site)",
      { ...base, checkItems: "Rice 5kg price\nIs the offer available?\nIs the product in stock?" });
    expect(cfg.error).toBeUndefined();
    expect(cfg.config).toEqual({ ...base,
      checkItems: ["Rice 5kg price", "Is the offer available?", "Is the product in stock?"] });
    const many = Array.from({ length: 10 }, (_, i) => `Check ${i + 1}`).join("\n");
    expect(m.normalizeCampaignConfig("Field (On-site)", { ...base, checkItems: many }).error).toBeUndefined();
    expect(m.normalizeCampaignConfig("Field (On-site)", { ...base, checkItems: many }, { isPro: true }).error)
      .toBeUndefined();
    expect(m.normalizeCampaignConfig("Field (On-site)", { ...base }).error).toMatch(/one per line/);
    expect(m.normalizeCampaignConfig("Field (On-site)", { ...base, checkItems: "  \n " }).error)
      .toMatch(/one per line/);
    // No field-question plan gating anymore; survey gating remains
    expect((m as any).FIELD_QUESTION_LIMITS).toBeUndefined();
    expect((m.planGate("free").features as any).fieldQuestions).toBeUndefined();
    expect(m.PLAN_FEATURES.map(([f]) => f)).not.toContain("Field check questions");
    expect(m.PLAN_FEATURES.map(([f]) => f)).toContain("Survey poll questions");
    // Submit: visited place + price + photo, no choose answers needed
    const photo = ["pulse-private:123e4567-e89b-12d3-a456-426614174000"];
    const sub = { summary: "Visited Saravana Stores today", visitedPlace: "Saravana Stores" };
    expect(m.validateSubmissionEvidence("Field (On-site)", cfg.config, sub, photo).evidence)
      .toMatchObject({ visitedPlace: "Saravana Stores" });
    expect(m.validateSubmissionEvidence("Field (On-site)", cfg.config, sub, []).error).toMatch(/photo/);
    // Legacy builder campaigns already created still submit + results
    const legacyCfg = { ...base, checkItems: ["Check item 1?", "Check item 2?"],
      questions: [{ question: "Check item 1?", options: ["Yes", "No", "Few left", "Not shown"] },
        { question: "Check item 2?", options: ["Yes", "No", "Few left", "Not shown"] }] };
    expect(m.validateSubmissionEvidence("Field (On-site)", legacyCfg, sub, photo).error)
      .toMatch(/Answer every field question/);
    const okEv = m.validateSubmissionEvidence("Field (On-site)", legacyCfg,
      { ...sub, fieldAnswers: [{ selectedOption: "Yes" }, { selectedOption: "Few left" }] }, photo);
    expect(okEv.error).toBeUndefined();
    const results = m.fieldResults(legacyCfg, [okEv.evidence,
      { fieldAnswers: [{ selectedOption: "Yes", optionIndex: 0 }, { selectedOption: "Yes", optionIndex: 0 }] }]);
    expect(results?.total).toBe(2);
    expect(results?.questions[1].options[2]).toMatchObject({ option: "Few left", count: 1, pct: 50 });
    expect(m.fieldResults(cfg.config, [])).toBeNull();
    expect(m.APPROVAL_CHECKLISTS["Field (On-site)"].map(([k]) => k)).toContain("answersMatch");
    // Wiring: builder gone, simple textarea in; Business Pro Rs 999/month everywhere
    const routes = read("src/routes/pulse.ts"), js = read("public/pulse/pulse.js");
    for (const x of ["fieldResults", "field_results", "fieldResults:",
      "{ isPro: plan.isPro }", "pro: 999", "₹999/month",
      "Simple check items, one per line"]) expect(routes, x).toContain(x);
    for (const x of ["normalizeFieldQuestions", "FIELD_QUESTION_LIMITS", "Field check questions"])
      expect(routes, x).not.toContain(x);
    for (const x of ["What must they check? One per line", 'name="checkItems"',
      "Rice 5kg price", "fieldAnswers", "fieldResultsHtml", "₹999/month",
      "plan-price", "₹0<small>/month</small>", "₹999<small>/month</small>", "Free · ₹0/month"])
      expect(js, x).toContain(x);
    for (const x of ["fieldQuestionCardHtml", "data-fq-add", "data-fq-remove", "syncFieldBuilder",
      "Field check questions", "fieldQuestions"])
      expect(js, x).not.toContain(x);
    for (const f of ["public/faq.html", "public/terms.html", "public/answers.html"])
      expect(read(f), f).toContain("₹999/month");
    for (const f of ["src/routes/pulse.ts", "public/pulse/pulse.js", "public/faq.html", "public/terms.html",
      "public/blog-how-squads-earn-2026.html", "public/blog-my-circle-squad.html"])
      expect(read(f), f).not.toMatch(/1,?499/);
    expect(read("public/pulse.html")).toContain("brand-lime-105");
    expect(read("public/pulse/pulse.css")).toContain(".fq-card{");
  });

  it("survey multi-question poll builder: 4 options each, Free 3 / Pro unlimited, submit + results %", async () => {
    const m = await import("./pulse");
    const q = (n: number) => ({ question: `Survey question ${n}?`, options: ["A", "B", "C", "Other"] });
    // Create: builder config stored, question/options mirror Q1 for legacy clients
    const cfg = m.normalizeCampaignConfig("Survey", { questions: [q(1), q(2)] });
    expect(cfg.error).toBeUndefined();
    expect((cfg.config as any).questions).toHaveLength(2);
    expect(cfg.config).toMatchObject({ question: "Survey question 1?", options: ["A", "B", "C", "Other"] });
    // Exactly 4 distinct options per question
    expect(m.normalizeCampaignConfig("Survey", { questions: [{ question: "Brand?", options: ["A", "B", "C"] }] }).error)
      .toMatch(/exactly 4 options/);
    expect(m.normalizeCampaignConfig("Survey", { questions: [{ question: "Brand?", options: ["A", "A", "B", "C"] }] }).error)
      .toMatch(/different/);
    expect(m.normalizeCampaignConfig("Survey", { questions: [] }).error).toMatch(/poll question/);
    // Free limited to 3 with PLAN_REQUIRED, Pro unlimited (safe cap 50)
    const free4 = m.normalizeCampaignConfig("Survey", { questions: [q(1), q(2), q(3), q(4)] });
    expect(free4.error).toMatch(/Free plan allows up to 3 survey questions.*Business Pro for up to 50/);
    expect(free4.code).toBe("PLAN_REQUIRED");
    expect(m.normalizeCampaignConfig("Survey", { questions: [q(1), q(2), q(3), q(4)] }, { isPro: true }).error)
      .toBeUndefined();
    expect(m.normalizeCampaignConfig("Survey",
      { questions: Array.from({ length: 51 }, (_, i) => q(i + 1)) }, { isPro: true }).error)
      .toMatch(/up to 50 questions/);
    expect(m.SURVEY_QUESTION_LIMITS).toEqual({ free: 3, pro: 50 });
    expect(m.planGate("free").features.surveyQuestions).toBe(3);
    expect(m.planGate("pro").features.surveyQuestions).toBe("unlimited");
    expect(m.PLAN_FEATURES.map(([f]) => f)).toContain("Survey poll questions");
    // Submit: every question must be answered with one of its 4 options
    expect(m.validateSubmissionEvidence("Survey", cfg.config, {}, []).error)
      .toMatch(/Answer every survey question/);
    expect(m.validateSubmissionEvidence("Survey", cfg.config,
      { surveyAnswers: [{ selectedOption: "A" }] }, []).error)
      .toMatch(/Answer every survey question/);
    expect(m.validateSubmissionEvidence("Survey", cfg.config,
      { surveyAnswers: [{ selectedOption: "A" }, { selectedOption: "Nope" }] }, []).error)
      .toMatch(/question 2/);
    const okEv = m.validateSubmissionEvidence("Survey", cfg.config,
      { surveyAnswers: [{ selectedOption: "B" }, { selectedOption: "Other" }], optionalText: "Taste" }, []);
    expect(okEv.error).toBeUndefined();
    expect((okEv.evidence as any).surveyAnswers).toEqual([
      { question: "Survey question 1?", selectedOption: "B", optionIndex: 1 },
      { question: "Survey question 2?", selectedOption: "Other", optionIndex: 3 }]);
    expect(okEv.evidence).toMatchObject({ selectedOption: "B", optionIndex: 1, optionalText: "Taste" });
    // Results: % per question
    const results = m.surveyResults(cfg.config, [okEv.evidence,
      { surveyAnswers: [{ selectedOption: "B", optionIndex: 1 }, { selectedOption: "A", optionIndex: 0 }] },
      { surveyAnswers: [] }, {}]);
    expect(results?.total).toBe(2);
    expect(results?.questions[0]).toMatchObject({ total: 2, options: [
      { option: "A", count: 0, pct: 0 }, { option: "B", count: 2, pct: 100 },
      { option: "C", count: 0, pct: 0 }, { option: "Other", count: 0, pct: 0 }] });
    expect(results?.questions[1].options[3]).toMatchObject({ option: "Other", count: 1, pct: 50 });
    expect(results?.options).toEqual(results?.questions[0].options);
    // Legacy single poll: create + submit + results still work
    const legacy = m.normalizeCampaignConfig("Survey", { question: "Which brand?", options: "A\nB\nC" });
    expect(legacy.config).toMatchObject({ question: "Which brand?", options: ["A", "B", "C"] });
    expect(m.validateSubmissionEvidence("Survey", legacy.config, { selectedOption: "C" }, []).evidence)
      .toMatchObject({ selectedOption: "C", optionIndex: 2 });
    const legacyResults = m.surveyResults(legacy.config,
      [{ selectedOption: "A" }, { selectedOption: "C" }, { selectedOption: "C" }]);
    expect(legacyResults).toMatchObject({ total: 3, options: [
      { option: "A", count: 1, pct: 33 }, { option: "B", count: 0, pct: 0 },
      { option: "C", count: 2, pct: 67 }] });
    expect(legacyResults?.questions).toHaveLength(1);
    // Legacy text-question survey still validates
    expect(m.validateSubmissionEvidence("Survey", { questions: ["Q1?"] }, { answers: ["A1"] }, []).evidence)
      .toMatchObject({ answers: [{ question: "Q1?", answer: "A1" }] });
    // Wiring
    const routes = read("src/routes/pulse.ts"), js = read("public/pulse/pulse.js");
    for (const x of ["normalizeSurveyQuestions", "SURVEY_QUESTION_LIMITS", "surveyAnswers",
      "Answer every survey question", "Survey poll questions"]) expect(routes, x).toContain(x);
    for (const x of ["surveyQuestionCardHtml", "data-sq-add", "data-sq-remove", "syncSurveyBuilder",
      "surveyAnswers", "surveyAnswer", "surveyQuestions", "Survey poll questions",
      "3 survey poll questions", "Up to 50 survey poll questions",
      "Free plan allows up to 3 survey questions"]) expect(js, x).toContain(x);
    expect(js).not.toContain('name="pollOptions"');
    expect(read("public/pulse.html")).toContain("brand-lime-105");
  });
});

describe("PULSE hub join requests", () => {
  it("join is a request until owner/admin accepts; only then member + post access", async () => {
    const m = await import("./pulse");
    expect(m.nextHubJoinAction(false, null, false)).toBe("REQUEST");
    expect(m.nextHubJoinAction(false, "PENDING", false)).toBe("CANCEL");
    expect(m.nextHubJoinAction(false, "REJECTED", false)).toBe("REQUEST");
    expect(m.nextHubJoinAction(true, null, false)).toBe("LEAVE");
    expect(m.nextHubJoinAction(false, null, true)).toBe("JOIN");
    const routes = read("src/routes/pulse.ts");
    for (const x of ["pulse_community_join_requests", "PULSE_HUB_JOIN_REQUEST",
      "PULSE_HUB_JOIN_ACCEPTED", "PULSE_HUB_JOIN_REJECTED",
      '"/pulse/me/hub-join-requests"', '"/pulse/communities/:id/join-requests"',
      '"/pulse/communities/:slug/join-requests/:userId/respond"',
      "Only the hub owner or an admin can accept join requests",
      "No pending join request from this user for this hub",
      "HUB_MEMBERSHIP_REQUIRED", "isHubMember", "requestedHubs", "pending_requests",
      "wants to join h/", "wait for the hub owner to accept"])
      expect(routes, x).toContain(x);
    // Accept claims the pending row atomically, then inserts the member.
    expect(routes).toContain("AND status='PENDING' RETURNING id");
    expect(read("migrations/migrate-pulse.sql")).toContain("pulse_community_join_requests");
    expect(read("src/db/schema/pulse.ts")).toContain("pulseCommunityJoinRequestsTable");
    const js = read("public/pulse/pulse.js"), css = read("public/pulse/pulse.css");
    for (const x of ["hubJoinBtn", "hubJoinState", "hubRequested", '"Requested"',
      "data-hub-respond", "Join requests for your hubs", "Join request sent",
      "No joined hubs yet", "hub_slug", "brand-lime-105"])
      expect(js, x).toContain(x);
    expect(css).toContain(".hub-request-row");
    expect(read("public/pulse.html")).toContain("brand-lime-105");
  });
  it("leaderboard rank-1 name/chips stay black, medal never clips", () => {
    const css = read("public/pulse/pulse.css"), js = read("public/pulse/pulse.js");
    expect(css).not.toContain(".rank-top-1 .namelink{color:#FFFFFF}");
    expect(css).not.toContain(".rank-top-1 .rank-meta span{background:rgba(255,255,255,.10)");
    for (const x of [".rank-row.rank-top-1 .rank-identity .namelink{color:#111111!important",
      ".rank-row .rank-meta span{background:#F3F4F6!important",
      "color:#111111!important;opacity:1!important",
      ".rank-medal{overflow:visible!important",
      ".rank-medal small{display:none!important}"])
      expect(css, x).toContain(x);
    // Medal holds trophy + number only; Champion is a chip beside the name.
    expect(js).toContain('rank-title">${medalLabel}');
    expect(js).not.toContain("<small>${medalLabel}</small>");
    expect(css).toContain(".rank-medal{overflow:visible!important;white-space:nowrap;flex:none}");
    expect(css).toContain("html body .rank-title");
  });

  it("shares a post inside Messages as a card the receiver can open", async () => {
    const m: any = await import("./pulse");
    const id = "123e4567-e89b-12d3-a456-426614174000";
    const other = "123e4567-e89b-12d3-a456-426614174001";
    const card = m.buildPostShareAttachment({ id, title: "Rice price check", body: "  Saravana Stores T. Nagar  ",
      author: "Ayush Raj", author_avatar: null, community: "chennai",
      media: [{ url: "/uploads/pulse-media/rice.jpg" }] });
    expect(card).toMatchObject({ kind: "post", postId: id, title: "Rice price check",
      excerpt: "Saravana Stores T. Nagar", author: "Ayush Raj", community: "chennai",
      mediaUrl: "/uploads/pulse-media/rice.jpg", link: "/#post-" + id });
    // Unsafe media URLs never ride along on the card.
    expect(m.buildPostShareAttachment({ id, title: "x", media: [{ url: "javascript:alert(1)" }] }).mediaUrl).toBeNull();
    expect(m.validateShareRecipients([other, other], id)).toEqual([other]);
    expect(m.validateShareRecipients([], id)).toBeNull();
    expect(m.validateShareRecipients([id], id)).toBeNull();
    expect(m.validateShareRecipients(Array.from({ length: 11 }, (_, i) =>
      `123e4567-e89b-12d3-a456-4266141740${String(i + 10)}`), id)).toBeNull();
    const routes = read("src/routes/pulse.ts");
    for (const x of ['"/pulse/share-targets"', '"/pulse/posts/:id/share"', "buildPostShareAttachment(post.rows[0])",
      "Post shared with you", "f.status='ACCEPTED'"])
      expect(routes, x).toContain(x);
    const js = read("public/pulse/pulse.js"), css = read("public/pulse/pulse.css");
    for (const x of ["function shareSheet", "data-share-to", "data-share-send", "data-share-copy",
      "/pulse/share-targets", "/share`", "msg-post-card", "Shared a post", "openPostById", "brand-lime-105"])
      expect(js, x).toContain(x);
    expect(css).toContain(".msg-post-card");
    expect(css).toContain(".share-sheet .share-actions");
    expect(read("public/pulse.html")).toContain("brand-lime-105");
  });

  it("OG share preview v2 keeps the full logo in the square-crop safe zone (brand-lime-105)", () => {
    const og = path.join(root, "public/pulse/og-image-v2.png");
    expect(existsSync(og)).toBe(true);
    const buf = readFileSync(og);
    // PNG IHDR width/height
    expect(buf.readUInt32BE(16)).toBe(1200);
    expect(buf.readUInt32BE(20)).toBe(630);
    const { execSync } = require("child_process");
    const pages = execSync("git grep -l 'property=\"og:image\"' -- public", { cwd: root, encoding: "utf8" })
      .trim().split("\n").filter((f: string) => f.endsWith(".html"));
    expect(pages.length).toBeGreaterThan(50);
    for (const f of pages) {
      const html = read(f);
      if (html.includes("/api/gritscore/")) continue; // per-card proof image
      expect(html, f).toContain('property="og:image" content="https://www.gritandgigs.in/pulse/og-image-v2.png?v=brand-lime-105"');
      expect(html, f).not.toContain("/pulse/og-image.png");
      expect(html, f).not.toMatch(/og:image" content="[^"]*logo(-black)?\.png/);
      if (html.includes('name="twitter:image"'))
        expect(html, f).toContain('name="twitter:image" content="https://www.gritandgigs.in/pulse/og-image-v2.png?v=brand-lime-105"');
    }
  });
  it("auto-link URLs lime in posts/comments/messages/submissions/hubs", () => {
    const js = read("public/pulse/pulse.js"); const css = read("public/pulse/pulse.css");
    for (const x of ["function linkify", 'class="text-link"', 'target="_blank"',
      'rel="noopener noreferrer"', "linkify(p.body)", "linkify(c.content",
      "linkify(m.body||m.content", "linkify(c.description", "linkify(ev.summary)",
      "linkify(a.answer)", "linkify(m.desc", "linkify(u.bio"])
      expect(js, x).toContain(x);
    expect(css).toContain(".text-link{background:#F5F5F5!important;color:#111111!important");
    expect(read("public/pulse.html")).toContain("brand-lime-105");
  });
  it("evidence submit shows visible errors above the modal", () => {
    const js = read("public/pulse/pulse.js"); const css = read("public/pulse/pulse.css");
    for (const x of ['id="evidenceForm" novalidate', 'name="genuine"',
      '<button type="submit" class="btn ev-submit">',
      "Tick 'This evidence is genuine' to submit",
      "Write what you found (at least 10 characters)",
      "Add your result link or a screenshot", 'normalizePublicLink(rawLink)',
      "toast(msg,true)", "err._shown=true"])
      expect(js, x).toContain(x);
    expect(css).toContain("#toast{z-index:9999");
    expect(css).toContain("#toast.toast-error");
    expect(css).toContain(".ev-error{");
  });
  it("mission cards aligned, field common observe/answer no price field (brand-lime-105)", async () => {
    const m = await import("./pulse");
    const photo = ["pulse-private:123e4567-e89b-12d3-a456-426614174000"];
    const base = { summary: "Shop was crowded, offer board was displayed", visitedPlace: "Saravana Stores" };
    const ev = m.validateSubmissionEvidence("Field (On-site)", {}, base, photo).evidence;
    expect(ev).toMatchObject({ visitedPlace: "Saravana Stores", summary: base.summary });
    expect(ev).not.toHaveProperty("price");
    // Legacy clients sending price: ignored, never blocks, never stored
    const ev2 = m.validateSubmissionEvidence("Field (On-site)", {}, { ...base, price: "abc" }, photo).evidence;
    expect(ev2).toBeTruthy(); expect(ev2).not.toHaveProperty("price");
    expect(m.validateSubmissionEvidence("Field (On-site)", {}, base, []).error).toMatch(/photo/);
    expect(m.validateSubmissionEvidence("Field (On-site)", {}, { ...base, summary: "hi" }, photo).error)
      .toMatch(/summary/);
    const js = read("public/pulse/pulse.js"); const css = read("public/pulse/pulse.css");
    for (const x of ["mission-card2", "mission-body", "mission-side", "mission-actions", "mission-chip",
      "What did you observe / Answer",
      "Visit a place, submit photo + what you observed"])
      expect(js, x).toContain(x);
    expect(js).not.toContain("Price you saw");
    expect(js).not.toContain('name="price"');
    expect(css).toContain(".mission-card2{display:grid");
    expect(css).toContain("@media(max-width:680px){.mission-card2");
  });
  it("earn/picks hide own, slots-full and already-taken missions; GG ID click copies (brand-lime-105)", () => {
    const ts = read("src/routes/pulse.ts"); const js = read("public/pulse/pulse.js");
    const admin = read("public/admin.html");
    for (const x of ["availableMissionSql", "slots_filled<", "business_user_id IS DISTINCT FROM",
      "avs.status<>'REJECTED'", "availableMissionSql('m','$8')",
      "availableMissionSql('pulse_missions','$1')", "availableMissionSql('pulse_missions','$2')",
      "availableMissionSql('pulse_missions','$3')"])
      expect(ts, x).toContain(x);
    for (const x of ["function availableMissions", "m.slotsLeft>0", "m.business_user_id", "!m.joined_by_me",
      "availableMissions(state.missions)", "data-copy-gg", "GG ID copied: ", "function ggChip"])
      expect(js, x).toContain(x);
    expect(admin).toContain("copyGgId");
    expect(admin).toContain("GG ID copied: ");
    for (const x of ["function pulseConfirm", "function pulsePrompt", "pulse-confirm-back",
      'pulseConfirm("Close this campaign?', 'pulseConfirm("Cancel this pending invite?',
      "coverImage", "mission-cover", "mission-detail-cover", "Campaign cover image"])
      expect(js, x).toContain(x);
    expect(js).not.toMatch(/(?<![A-Za-z])confirm\(/);
    expect(js).not.toMatch(/(?<![A-Za-z])prompt\(/);
    expect(js).not.toMatch(/(?<![A-Za-z])alert\(/);
    expect(ts).toContain("cover_url");
    expect(ts).toContain("normalizeCoverUrl");
    expect(read("src/lib/withdrawals.ts")).toContain("WITHDRAW_FEE_PCT = 0");
    expect(js).toContain("No withdrawal fee is charged");
    expect(js).not.toContain("5% withdrawal fee");
    expect(read("public/pulse.html")).toContain("brand-lime-105");
    expect(js).not.toContain("brand-yellow-57");
  });
});
