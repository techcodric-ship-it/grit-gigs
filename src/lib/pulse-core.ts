import crypto from "node:crypto";

/** Strict GritScore (brand-lime-104): verified approved missions are the
 *  score. Posts/comments/likes/votes earn nothing on their own and only a
 *  tiny capped community bonus after real approvals, so social farming
 *  cannot buy trust. Diminishing mission returns, distinct-business
 *  diversity, evidence/approval quality, rejection + cancellation
 *  penalties, age decay and approved-count caps make high scores slow:
 *  ~336 for 1 approval, ~614 for 10 diverse approvals, 830+ needs 40+. */
export interface GritScoreInput {
  approved:number; rejected:number; posts:number; comments:number; likes:number; votes:number;
  cancelled?:number; distinctBusinesses?:number; distinct_businesses?:number;
  approvedWithEvidence?:number; approved_with_evidence?:number;
  recentApproved?:number; recent_approved?:number;
  staleApproved?:number; stale_approved?:number;
}
export function computeGritScore(x:GritScoreInput):{score:number;breakdown:Record<string,number>}{
  const n=(v:unknown)=>Math.max(0,Number(v)||0);
  const approved=n(x.approved), rejected=n(x.rejected), cancelled=n(x.cancelled);
  const distinct=Math.min(approved,Math.max(approved>0?1:0,n(x.distinctBusinesses??x.distinct_businesses)));
  const withEvidence=Math.min(approved,n(x.approvedWithEvidence??x.approved_with_evidence));
  const recent=Math.min(approved,n(x.recentApproved??x.recent_approved));
  const stale=Math.min(Math.max(0,approved-recent),n(x.staleApproved??x.stale_approved));
  const midAge=Math.max(0,approved-recent-stale);
  // Decay: approvals older than a year count at 45%, 6-12 months at 75%.
  // Unknown age (no recent/stale supplied) is treated as mid-age, never fresh.
  const ageKnown=x.recentApproved!=null||x.recent_approved!=null||x.staleApproved!=null||x.stale_approved!=null;
  const effective=ageKnown?recent+midAge*0.75+stale*0.45:approved*0.85;
  const missionPoints=(v:number)=>420*(1-Math.exp(-v/18));
  const approvedMissions=Math.round(missionPoints(approved));
  const decay=Math.round(missionPoints(effective))-approvedMissions;
  const diversity=Math.round(80*(1-Math.exp(-distinct/10)));
  const evidenceQuality=approved>=3?Math.round(30*Math.pow(withEvidence/approved,2)):0;
  const decided=approved+rejected;
  const approvalQuality=decided>=3?Math.round(Math.max(-80,Math.min(30,(approved/decided-0.75)*120))):0;
  const communityRaw=Math.min(8,n(x.posts))+Math.min(5,n(x.comments)*0.25)+Math.min(7,Math.max(0,Number(x.likes)||0)*0.1)+Math.min(5,Math.max(0,Number(x.votes)||0)*0.1);
  const community=approved>=3?Math.round(Math.min(25,communityRaw)*Math.min(1,(approved-2)/8)):0;
  const breakdown:Record<string,number>={base:300,approved_missions:approvedMissions,decay,business_diversity:diversity,
    evidence_quality:evidenceQuality,approval_quality:approvalQuality,community,
    rejections:-Math.min(90,Math.round(rejected*12)),cancellations:-Math.min(40,Math.round(cancelled*5))};
  const raw=Object.values(breakdown).reduce((a,b)=>a+b,0);
  const cap=effective<1?300:effective<2?420:effective<3?490:effective<5?570:effective<8?640:effective<12?710:effective<20?780:effective<35?840:effective<60?880:900;
  const score=Math.max(300,Math.min(cap,raw));
  if(score!==raw)breakdown.strict_cap=score-raw;
  return {score,breakdown};
}
export function verifyRazorpaySignature(orderId:string,paymentId:string,signature:string,secret:string):boolean{
  if(!orderId||!paymentId||!signature||!secret)return false;
  const expected=crypto.createHmac("sha256",secret).update(`${orderId}|${paymentId}`).digest("hex");
  return expected.length===signature.length&&crypto.timingSafeEqual(Buffer.from(expected),Buffer.from(signature));
}

// ---- Zip-UI screen support: pure filter / settings / metrics logic ----
// Kept here (not in the router) so every mapping is unit-testable without a DB.

export type NotificationCategory = "missions" | "communities" | "account" | "messages" | "other";
/** Bucket a stored notification type into the Notifications screen tabs
 *  (All / Missions / Communities / Account / Unread). Unknown types stay
 *  visible under All as "other" instead of being silently dropped. */
export function notificationCategory(type: unknown): NotificationCategory {
  const t = String(type ?? "").toUpperCase();
  if (/(HUB|COMMUNITY)/.test(t)) return "communities";
  if (/(MISSION|SUBMISSION|APPROVED|REJECTED|DISPUTE|CAMPAIGN)/.test(t)) return "missions";
  if (/(MESSAGE|CHAT)/.test(t)) return "messages";
  if (/(FOLLOW|COMMUNITY|POST|COMMENT|LIKE|VOTE)/.test(t)) return "communities";
  if (/(BUSINESS|TEAM|VERIFICATION|WALLET|WITHDRAW|PAYMENT|ACCOUNT|KYC|SUBSCRIPTION|GRITSCORE|SCORE)/.test(t)) return "account";
  return "other";
}
export const NOTIFICATION_FILTERS = ["all", "missions", "communities", "account", "messages", "unread"] as const;

/** Earn screen tabs -> mission query constraints. Categories are stored
 *  free-form by businesses, so survey/app-testing match their common spellings. */
export function missionTabFilter(tab: unknown): { location: "online" | "field" | null; categories: string[] | null } | null {
  switch (String(tab ?? "all").toLowerCase().replace(/_/g, "-")) {
    case "all": case "": return { location: null, categories: null };
    case "online": return { location: "online", categories: null };
    case "field": case "field-tasks": case "local": return { location: "field", categories: null };
    case "surveys": case "survey": return { location: null, categories: ["survey", "surveys"] };
    case "app-testing": case "app-test": case "testing": return { location: null, categories: ["app-testing", "app_testing", "app test", "testing", "usability"] };
    default: return null;
  }
}

/** My Missions tabs -> stored submission statuses. */
export function myMissionStatuses(filter: unknown): string[] | null {
  switch (String(filter ?? "all").toLowerCase().replace(/[\s_]+/g, "-")) {
    case "all": case "": return null;
    case "in-progress": case "accepted": case "active": return ["ACCEPTED"];
    case "submitted": case "in-review": case "under-review": return ["IN_REVIEW"];
    case "approved": return ["APPROVED"];
    case "rejected": return ["REJECTED"];
    case "cancelled": case "canceled": return ["CANCELLED"];
    default: return ["__INVALID__"];
  }
}

export const COMMUNITY_TABS = ["discover", "city", "joined", "popular", "new"] as const;
/** City names are user-typed (" chennai ", "New  Delhi"): trim, collapse
 *  inner spaces, empty becomes null so My City never matches on blanks. */
export function normalizeCity(v: unknown): string | null {
  const city = String(v ?? "").trim().replace(/\s+/g, " ").slice(0, 100);
  return city ? city : null;
}
export const EXPLORE_TABS = ["foryou", "posts", "people", "communities", "missions"] as const;
export const ASK_SORTS = ["recent", "unanswered", "popular"] as const;
export const LEADERBOARD_PERIODS = ["overall", "month"] as const;
export const LEADERBOARD_SCOPES = ["overall", "city", "friends"] as const;
export const SAVED_TYPES = ["all", "posts", "missions", "communities"] as const;
export const SEARCH_TYPES = ["all", "posts", "people", "communities", "missions"] as const;

/** Campaign-create modal sends reward + total budget; the mission model needs
 *  slots. Derive whole slots that fit the budget (never overspend it). */
export function deriveSlots(reward: unknown, slots: unknown, budget: unknown): number | null {
  const s = Number(slots);
  if (slots != null && slots !== "" && Number.isInteger(s) && s >= 1) return s;
  const r = Number(reward), b = Number(budget);
  if (budget != null && budget !== "" && Number.isFinite(b)) {
    if (!Number.isFinite(r) || r <= 0 || b < r) return null;
    return Math.floor(b / r);
  }
  return slots == null || slots === "" ? 1 : null;
}

/** PULSE Campaign Service Fee (brand-lime-104): tiered by the TOTAL
 *  contributor reward budget (reward x slots) and the campaign owner's
 *  plan (Free / Business Pro only). The fee is charged ON TOP of the
 *  rewards, to the campaign owner; contributors always receive the full
 *  advertised reward. Escrow holds rewards + fee. Percentages are
 *  admin-configurable (pulse_platform_settings); these are the defaults.
 *  All money rounding is to two decimal places (paise). */
export interface CampaignFeeTier { upTo: number | null; freePct: number; proPct: number }
export const DEFAULT_CAMPAIGN_FEE_TIERS: CampaignFeeTier[] = [
  { upTo: 5000, freePct: 8, proPct: 5 },
  { upTo: 10000, freePct: 6, proPct: 4 },
  { upTo: 25000, freePct: 5, proPct: 3 },
  { upTo: null, freePct: 4, proPct: 2.5 },
];
export const CAMPAIGN_FEE_LABEL = "PULSE Campaign Service Fee";
export const CAMPAIGN_FEE_NOTE =
  "This fee covers campaign publishing, contributor discovery, submission management and campaign tracking.";
export const round2 = (v: number): number => Math.round((Number(v) || 0) * 100) / 100;
/** Validate admin-supplied tiers. Returns null when invalid: 1-8 tiers,
 *  strictly ascending budget caps, only the last tier may be open-ended
 *  (upTo null) and it must be, percentages 0-50 with <=2 decimals. */
export function normalizeCampaignFeeTiers(input: unknown): CampaignFeeTier[] | null {
  if (!Array.isArray(input) || input.length < 1 || input.length > 8) return null;
  const tiers: CampaignFeeTier[] = [];
  let prevCap = 0;
  for (let i = 0; i < input.length; i++) {
    const t = input[i] as Record<string, unknown>;
    if (!t || typeof t !== "object") return null;
    const last = i === input.length - 1;
    const upTo = t.upTo === null || t.upTo === undefined || t.upTo === "" ? null : Number(t.upTo);
    const freePct = Number(t.freePct), proPct = Number(t.proPct);
    if (last !== (upTo === null)) return null;
    if (upTo !== null && (!Number.isFinite(upTo) || upTo <= prevCap || upTo > 100000000)) return null;
    for (const pct of [freePct, proPct])
      if (!Number.isFinite(pct) || pct < 0 || pct > 50 || round2(pct) !== pct) return null;
    if (upTo !== null) prevCap = upTo;
    tiers.push({ upTo, freePct, proPct });
  }
  return tiers;
}
/** Fee percentage for a total contributor reward budget + owner plan. */
export function feePctForBudget(totalRewardBudget: unknown, ownerIsPro: boolean,
  tiers: CampaignFeeTier[] = DEFAULT_CAMPAIGN_FEE_TIERS): number {
  const budget = Math.max(0, Number(totalRewardBudget) || 0);
  const list = normalizeCampaignFeeTiers(tiers) ?? DEFAULT_CAMPAIGN_FEE_TIERS;
  const tier = list.find((t) => t.upTo === null || budget <= t.upTo) ?? list[list.length - 1];
  return ownerIsPro ? tier.proPct : tier.freePct;
}
/** Full campaign pricing: rewards, tiered service fee on top, total payable. */
export function campaignPricing(reward: unknown, slots: unknown, ownerIsPro: boolean,
  tiers: CampaignFeeTier[] = DEFAULT_CAMPAIGN_FEE_TIERS) {
  const r = Number(reward), n = Number(slots);
  const rewardTotal = Number.isFinite(r) && Number.isFinite(n) && r > 0 && n > 0 ? round2(r * n) : 0;
  const pct = feePctForBudget(rewardTotal, ownerIsPro, tiers);
  const fee = round2((rewardTotal * pct) / 100);
  return { rewardTotal, pct, fee, total: round2(rewardTotal + fee),
    feePerSlot: n > 0 ? round2((Math.max(0, r) * pct) / 100) : 0 };
}
/** Fee released from escrow for one approved submission (snapshotted pct). */
export function feePerApproval(rewardInr: unknown, pct: unknown): number {
  return round2((Math.max(0, Number(rewardInr) || 0) * Math.max(0, Number(pct) || 0)) / 100);
}
/** Single-reward pricing (reward treated as the whole reward budget). */
export function commissionFor(rewardInr: number, ownerIsPro: boolean,
  tiers: CampaignFeeTier[] = DEFAULT_CAMPAIGN_FEE_TIERS): { pct: number; fee: number; net: number; total: number } {
  const reward = Math.max(0, round2(Number(rewardInr) || 0));
  const p = campaignPricing(reward, 1, ownerIsPro, tiers);
  return { pct: p.pct, fee: p.fee, net: reward, total: p.total };
}
/** Total PULSE Campaign Service Fee for a whole campaign. */
export function campaignFee(reward: unknown, slots: unknown, ownerIsPro: boolean,
  tiers: CampaignFeeTier[] = DEFAULT_CAMPAIGN_FEE_TIERS): number {
  return campaignPricing(reward, slots, ownerIsPro, tiers).fee;
}
/** Campaign escrow budget = contributor rewards + service fee on top. */
export function campaignBudget(reward: unknown, slots: unknown, ownerIsPro: boolean,
  tiers: CampaignFeeTier[] = DEFAULT_CAMPAIGN_FEE_TIERS): number {
  return campaignPricing(reward, slots, ownerIsPro, tiers).total;
}

/** Wallet-first campaign payment split, in paise to avoid float drift.
 * Wallet balance covers as much of the remaining escrow as it can; Razorpay
 * is opened only for the shortfall. `walletReservedInr` is money already
 * debited into this campaign on an earlier partial attempt, so a retry never
 * debits the wallet twice: total 20, wallet 6 -> wallet 6 + Razorpay 14;
 * total 20, wallet 100 -> wallet 20 + Razorpay 0 (no checkout). */
export function campaignPaymentSplit(totalInr: unknown, walletBalanceInr: unknown, walletReservedInr: unknown = 0) {
  const paise = (v: unknown) => Math.max(0, Math.round((Number(v) || 0) * 100));
  const total = paise(totalInr);
  const reserved = Math.min(total, paise(walletReservedInr));
  const remaining = total - reserved;
  const walletUse = Math.min(paise(walletBalanceInr), remaining);
  const razorpayDue = remaining - walletUse;
  return {
    total: total / 100,
    walletReserved: reserved / 100,
    walletUse: walletUse / 100,
    walletTotal: (reserved + walletUse) / 100,
    razorpayDue: razorpayDue / 100,
    remaining: remaining / 100,
  };
}

/** Wallet transaction-history row for a ledger entry. Status is honest:
 *  withdrawals reflect their withdrawal_request status, rewards are already
 *  credited (APPROVED), escrow movements are COMPLETED movements. */
export function ledgerTransaction(kind: unknown, withdrawalStatus?: unknown): { title: string; status: string } {
  const k = String(kind ?? "").toUpperCase();
  const titles: Record<string, string> = {
    MISSION_REWARD: "Mission reward", ESCROW_RELEASE: "Escrow released to contributor",
    WITHDRAWAL: "UPI withdrawal", CAMPAIGN_ESCROW_IN: "Campaign escrow funded",
    RAZORPAY_ESCROW_IN: "Campaign escrow funded (Razorpay)", CAMPAIGN_WALLET_PAY: "Campaign paid from wallet",
    CAMPAIGN_CLOSE_REFUND: "Unused escrow refund", CAMPAIGN_WALLET_REFUND: "Campaign wallet payment returned", SUBSCRIPTION: "Business subscription",
    DISPUTE_REFUND: "Dispute refund", RAZORPAY_REFUND_EVENT: "Razorpay refund",
    PLATFORM_FEE: "Platform fee", WITHDRAWAL_FEE: "Withdrawal fee",
    WITHDRAWAL_REFUND: "Withdrawal returned to wallet", WALLET_TOPUP: "Money added (Razorpay)",
  };
  if (k === "WITHDRAWAL") {
    const s = String(withdrawalStatus ?? "PENDING").toUpperCase();
    return { title: titles[k], status: s === "COMPLETED" ? "PAID" : s };
  }
  return { title: titles[k] ?? k.replace(/_/g, " ").toLowerCase(), status: k === "MISSION_REWARD" || k === "DISPUTE_REFUND" ? "APPROVED" : "COMPLETED" };
}

const pct = (num: number, den: number): number | null => (den > 0 ? Math.round((num / den) * 100) : null);
/** GritScore screen breakdown percentages, each from real submission counts.
 *  null (not 0 or a made-up number) when there is no data yet. */
export function gritMetrics(x: { approved: number; rejected: number; cancelled: number; inReview: number; accepted: number; approvedWithEvidence: number }) {
  const decided = x.approved + x.rejected;
  const finished = decided + x.cancelled;
  const submitted = decided + x.inReview;
  return {
    accuracy: pct(x.approved, decided),               // approved / decided
    completion: pct(x.approved, finished),            // approved / finished (incl. cancelled)
    reliability: pct(submitted, submitted + x.accepted), // followed through to submit / accepted
    evidenceQuality: pct(x.approvedWithEvidence, x.approved), // approved with file/link evidence
  };
}

// ---- Settings (Settings screen sections) ----
export interface PulseSettings {
  notifications: { missions: boolean; communities: boolean; messages: boolean; account: boolean };
  language: string;
  appearance: "light" | "dark" | "system";
  theme: "light" | "dark" | "system";
  privacy: { profileVisibility: "public" | "members" | "private"; showCity: boolean; showGritScore: boolean; showOnlineStatus: boolean; showReadReceipts: boolean };
  publicProfile: boolean;
  notifyMissions: boolean; notifyMessages: boolean; notifyCommunities: boolean; notifyAccount: boolean;
  payments: { upiId: string | null };
}
export const SETTINGS_LANGUAGES = ["en", "hi", "ta", "te", "kn", "ml", "mr", "bn"] as const;
export function defaultPulseSettings(): PulseSettings {
  return {
    notifications: { missions: true, communities: true, messages: true, account: true },
    language: "en", appearance: "light", theme: "light",
    privacy: { profileVisibility: "public", showCity: true, showGritScore: true, showOnlineStatus: true, showReadReceipts: true },
    publicProfile: true, notifyMissions: true, notifyMessages: true, notifyCommunities: true, notifyAccount: true,
    payments: { upiId: null },
  };
}
const isBool = (v: unknown) => typeof v === "boolean";
/** Validate a settings patch. Accepts the structured shape and the legacy
 *  flat keys the current frontend sends (notifyMissions, publicProfile, theme).
 *  Unknown keys are rejected so prefs can never become an arbitrary JSON dump. */
export function validatePulseSettings(b: Record<string, unknown>): string | null {
  if (!b || typeof b !== "object" || Array.isArray(b)) return "Settings must be an object";
  const allowed = new Set(["notifications", "language", "appearance", "theme", "privacy", "payments",
    "publicProfile", "notifyMissions", "notifyMessages", "notifyCommunities", "notifyAccount"]);
  for (const k of Object.keys(b)) if (!allowed.has(k)) return `Unknown setting: ${k}`;
  for (const k of ["publicProfile", "notifyMissions", "notifyMessages", "notifyCommunities", "notifyAccount"])
    if (b[k] !== undefined && !isBool(b[k])) return `${k} must be true or false`;
  if (b.language !== undefined && !(SETTINGS_LANGUAGES as readonly string[]).includes(String(b.language))) return `language must be one of ${SETTINGS_LANGUAGES.join(", ")}`;
  for (const k of ["appearance", "theme"])
    if (b[k] !== undefined && !["light", "dark", "system"].includes(String(b[k]))) return `${k} must be light, dark or system`;
  const n = b.notifications as Record<string, unknown> | undefined;
  if (n !== undefined) {
    if (!n || typeof n !== "object" || Array.isArray(n)) return "notifications must be an object";
    for (const [k, v] of Object.entries(n)) {
      if (!["missions", "communities", "messages", "account"].includes(k)) return `Unknown notification setting: ${k}`;
      if (!isBool(v)) return `notifications.${k} must be true or false`;
    }
  }
  const p = b.privacy as Record<string, unknown> | undefined;
  if (p !== undefined) {
    if (!p || typeof p !== "object" || Array.isArray(p)) return "privacy must be an object";
    for (const k of Object.keys(p)) if (!["profileVisibility", "showCity", "showGritScore", "showOnlineStatus", "showReadReceipts"].includes(k)) return `Unknown privacy setting: ${k}`;
    if (p.profileVisibility !== undefined && !["public", "members", "private"].includes(String(p.profileVisibility))) return "privacy.profileVisibility must be public, members or private";
    for (const k of ["showCity", "showGritScore", "showOnlineStatus", "showReadReceipts"]) if (p[k] !== undefined && !isBool(p[k])) return `privacy.${k} must be true or false`;
  }
  const pay = b.payments as Record<string, unknown> | undefined;
  if (pay !== undefined) {
    if (!pay || typeof pay !== "object" || Array.isArray(pay)) return "payments must be an object";
    for (const k of Object.keys(pay)) if (k !== "upiId") return `Unknown payments setting: ${k}`;
    if (pay.upiId !== undefined && pay.upiId !== null && !/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(String(pay.upiId).trim())) return "payments.upiId must be a valid UPI id";
  }
  return null;
}
/** Merge a validated patch onto stored prefs (either shape) and return the
 *  full normalized settings, with legacy flat mirrors kept in sync. */
export function mergePulseSettings(existing: unknown, patch: Record<string, unknown> = {}): PulseSettings {
  const s = defaultPulseSettings();
  const apply = (src: Record<string, unknown>) => {
    const n = (src.notifications ?? {}) as Record<string, unknown>;
    if (isBool(n.missions)) s.notifications.missions = n.missions as boolean;
    if (isBool(n.communities)) s.notifications.communities = n.communities as boolean;
    if (isBool(n.messages)) s.notifications.messages = n.messages as boolean;
    if (isBool(n.account)) s.notifications.account = n.account as boolean;
    if (isBool(src.notifyMissions)) s.notifications.missions = src.notifyMissions as boolean;
    if (isBool(src.notifyCommunities)) s.notifications.communities = src.notifyCommunities as boolean;
    if (isBool(src.notifyMessages)) s.notifications.messages = src.notifyMessages as boolean;
    if (isBool(src.notifyAccount)) s.notifications.account = src.notifyAccount as boolean;
    if (typeof src.language === "string" && (SETTINGS_LANGUAGES as readonly string[]).includes(src.language)) s.language = src.language;
    const appearance = src.appearance ?? src.theme;
    if (appearance === "light" || appearance === "dark" || appearance === "system") s.appearance = appearance;
    const p = (src.privacy ?? {}) as Record<string, unknown>;
    if (p.profileVisibility === "public" || p.profileVisibility === "members" || p.profileVisibility === "private") s.privacy.profileVisibility = p.profileVisibility;
    if (isBool(p.showCity)) s.privacy.showCity = p.showCity as boolean;
    if (isBool(p.showGritScore)) s.privacy.showGritScore = p.showGritScore as boolean;
    if (isBool(p.showOnlineStatus)) s.privacy.showOnlineStatus = p.showOnlineStatus as boolean;
    if (isBool(p.showReadReceipts)) s.privacy.showReadReceipts = p.showReadReceipts as boolean;
    if (isBool(src.publicProfile)) s.privacy.profileVisibility = src.publicProfile ? "public" : "private";
    const pay = (src.payments ?? {}) as Record<string, unknown>;
    if (pay.upiId === null) s.payments.upiId = null;
    else if (typeof pay.upiId === "string" && /^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(pay.upiId.trim())) s.payments.upiId = pay.upiId.trim();
  };
  if (existing && typeof existing === "object" && !Array.isArray(existing)) apply(existing as Record<string, unknown>);
  apply(patch);
  s.theme = s.appearance;
  s.publicProfile = s.privacy.profileVisibility !== "private";
  s.notifyMissions = s.notifications.missions; s.notifyCommunities = s.notifications.communities;
  s.notifyMessages = s.notifications.messages; s.notifyAccount = s.notifications.account;
  return s;
}

/** Approval rate is null (not 0/100) when nothing has been decided yet. */
export function pctOrNull(approved: number, rejected: number): number | null {
  const a = Number(approved) || 0, b = Number(rejected) || 0;
  return a + b > 0 ? Math.round((a / (a + b)) * 100) : null;
}
/** People rows dedupe by every identity key present (id / GG id / email),
 *  plus a normalized name fingerprint so duplicate accounts for the
 *  same person (e.g. "Ajith Kumar" twice, city hidden or different)
 *  collapse to the highest-ranked row, matching the frontend dedupe. */
export function dedupePeopleRows<T extends Record<string, any>>(rows: T[]): T[] {
  const seen = new Set<string>();
  const norm = (v: unknown) => String(v ?? "").normalize("NFKD").replace(/[\u0300-\u036f\u200b-\u200d\ufeff]/g, "")
    .toLowerCase().replace(/\b(approved|verified)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
  return rows.filter((x) => {
    const name = norm(x.name || `${x.first_name ?? x.firstName ?? ""} ${x.last_name ?? x.lastName ?? ""}`);
    const keys = [
      x.id ? "id:" + x.id : "",
      (x.gg_id || x.ggId) ? "gg:" + String(x.gg_id || x.ggId).toUpperCase() : "",
      x.email ? "em:" + String(x.email).toLowerCase() : "",
      name ? "nm:" + name : "",
    ].filter(Boolean);
    if (!keys.length) return true;
    if (keys.some((k) => seen.has(k))) return false;
    keys.forEach((k) => seen.add(k)); return true;
  });
}
/** Escrow still held for a campaign. Closed/refunded campaigns hold none,
 *  even if the stored mission escrow is stale; unpaid campaigns hold none
 *  until payment lands. Paid: budget minus approved (reward + owner fee)
 *  minus refunds, never above the stored escrow when that is lower
 *  (dispute payouts already left escrow without an approval). Legacy
 *  campaigns without a fee snapshot release reward only. */
export function escrowRemaining(c: { status?: string; payment_status?: string; budget_inr?: number; reward_inr?: number; escrow_inr?: number; refunded_inr?: number; platform_fee_pct?: number | null }, approved: number): number {
  if (String(c.status ?? "").toUpperCase() === "CLOSED") return 0;
  if (String(c.payment_status ?? "").toUpperCase() !== "PAID") return 0;
  const feePer = c.platform_fee_pct == null ? 0 : feePerApproval(c.reward_inr, c.platform_fee_pct);
  const derived = Number(c.budget_inr || 0) - approved * (Number(c.reward_inr || 0) + feePer) - Number(c.refunded_inr || 0);
  const stored = Number(c.escrow_inr ?? derived);
  return Math.max(0, Math.min(stored, derived));
}
