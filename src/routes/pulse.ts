import { Router, type Request, type Response } from "express";
import { pool } from "../db";
import { authenticate, optionalAuth, invalidateUserCache } from "../middlewares/authenticate";
import { pulseAdminAuth } from "../middlewares/adminAuth";
import { logger } from "../lib/logger";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import { computeGritScore, verifyRazorpaySignature, notificationCategory, NOTIFICATION_FILTERS,
  missionTabFilter, myMissionStatuses, COMMUNITY_TABS, EXPLORE_TABS, ASK_SORTS, LEADERBOARD_PERIODS,
  LEADERBOARD_SCOPES, SAVED_TYPES, SEARCH_TYPES, deriveSlots, ledgerTransaction, gritMetrics,
  validatePulseSettings, mergePulseSettings, normalizeCity, commissionFor, campaignBudget, campaignFee, campaignPaymentSplit,
  campaignPricing, feePerApproval, feePctForBudget, normalizeCampaignFeeTiers, DEFAULT_CAMPAIGN_FEE_TIERS,
  CAMPAIGN_FEE_LABEL, CAMPAIGN_FEE_NOTE, round2, type CampaignFeeTier,
  pctOrNull, dedupePeopleRows, escrowRemaining } from "../lib/pulse-core";
import { barterBonusFor } from "../gritscore/score";
import { sendPulseTeamInviteEmail, sendWithdrawalEmail, WITHDRAWAL_REFLECT_NOTE } from "../lib/email";
import { calcWithdrawFee, MIN_WITHDRAWAL_INR, parseWithdrawAmount, isValidUpiId, normalizeIdempotencyKey } from "../lib/withdrawals";
import { ggId, ggIdSearchTerm } from "../lib/gg-id";
import { cleanNotificationText, cleanNotificationRow } from "../lib/notification-text";
import { normalizePublicUrl } from "../lib/public-url";
export { normalizePublicUrl };
export { computeGritScore, verifyRazorpaySignature, notificationCategory, missionTabFilter,
  myMissionStatuses, deriveSlots, ledgerTransaction, gritMetrics, validatePulseSettings, mergePulseSettings, normalizeCity, commissionFor, campaignBudget, campaignFee, campaignPaymentSplit,
  campaignPricing, feePerApproval, feePctForBudget, normalizeCampaignFeeTiers, DEFAULT_CAMPAIGN_FEE_TIERS,
  CAMPAIGN_FEE_LABEL, CAMPAIGN_FEE_NOTE,
  pctOrNull, dedupePeopleRows, escrowRemaining };

// Grit&Gigs PULSE backend: communities, posts, votes, comments, missions,
// submissions, business campaigns, wallet withdrawal. Tables are created
// idempotently on first use (same pattern as GritScore) so a deploy never
// depends on a manual migration. Auth reuses the existing user accounts;
// wallet reuses freelance_wallets / withdrawal_requests.

const router = Router();

export const PULSE_PALETTE = ["#111111", "#BFFF00", "#F6FFDB", "#FFFFFF", "#64748B", "#F9FAF7"] as const;

export function validatePostInput(b: Record<string, unknown>): string | null {
  if (!b.title || String(b.title).trim().length < 3) return "Title is required";
  if (String(b.title).length > 140) return "Title is too long";
  if (b.body && String(b.body).length > 5000) return "Body is too long";
  if (!b.community || !/^[a-z0-9-]{2,40}$/.test(String(b.community))) return "Valid hub is required";
  return null;
}
export function validateMissionInput(b: Record<string, unknown>): string | null {
  if (!b.title || String(b.title).trim().length < 5) return "Mission title is required";
  const reward = Number(b.reward);
  if (!Number.isInteger(reward) || reward < 10 || reward > 100000) return "Reward must be between ₹10 and ₹100000";
  const slots = Number(b.slots ?? 1);
  if (!Number.isInteger(slots) || slots < 1 || slots > 1000) return "Slots must be 1-1000";
  return null;
}

/* ---- Campaign types: Online / Field / Survey / App Testing ---- */
export const CAMPAIGN_TYPES = ["Online", "Field (On-site)", "Survey", "App Testing"] as const;
export type CampaignType = typeof CAMPAIGN_TYPES[number];
export function normalizeCampaignType(v: unknown): CampaignType {
  const s = String(v ?? "").trim().toLowerCase();
  if (s.startsWith("field")) return "Field (On-site)";
  if (s.startsWith("survey")) return "Survey";
  if (s.startsWith("app")) return "App Testing";
  return "Online";
}
const typeLines = (v: unknown, max = 10): string[] =>
  (Array.isArray(v) ? v : String(v ?? "").split(/\n+/)).map((x) => String(x).trim()).filter(Boolean).slice(0, max);
// Any public link form works: example.in, www.example.com/path,
// http://example.co.in — stored normalized to https (SSRF-guarded).
const typeUrl = (v: unknown): string | null => normalizePublicUrl(v);
const typeText = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);
/** Survey poll questions: Free limited, Business Pro unlimited (safe cap).
 *  Field campaigns use simple free-text check items (no question builder). */
export const SURVEY_QUESTION_LIMITS = { free: 3, pro: 50 } as const;
export interface FieldQuestion { question: string; options: string[] }
export type PollQuestion = FieldQuestion;
export function normalizePollQuestions(raw: unknown, isPro = false, kind: "survey" = "survey"):
  { questions?: FieldQuestion[]; error?: string; code?: string } {
  const list = Array.isArray(raw) ? raw : [];
  if (!list.length) return { error: `Add at least one ${kind} question with 4 options` };
  const limit = isPro ? SURVEY_QUESTION_LIMITS.pro : SURVEY_QUESTION_LIMITS.free;
  if (list.length > limit) return { code: isPro ? undefined : "PLAN_REQUIRED", error: isPro
    ? `Survey campaigns support up to ${SURVEY_QUESTION_LIMITS.pro} questions`
    : `Free plan allows up to ${SURVEY_QUESTION_LIMITS.free} survey questions. Upgrade to Business Pro for up to 50 questions.` };
  const questions: FieldQuestion[] = [];
  for (let i = 0; i < list.length; i++) {
    const item: any = list[i] && typeof list[i] === "object" ? list[i] : {};
    const question = typeText(item.question ?? item.q ?? item.text, 300);
    if (question.length < 3) return { error: `Question ${i + 1} needs a clear question` };
    const rawOptions = Array.isArray(item.options) ? item.options
      : [item.option1, item.option2, item.option3, item.option4];
    const options = rawOptions.map((o: unknown) => typeText(o, 120));
    if (options.length !== 4 || options.some((o) => !o))
      return { error: `Question ${i + 1} needs exactly 4 options` };
    if (new Set(options.map((o) => o.toLowerCase())).size !== 4)
      return { error: `Question ${i + 1} options must all be different` };
    questions.push({ question, options });
  }
  return { questions };
}
export const normalizeSurveyQuestions = (raw: unknown, isPro = false) => normalizePollQuestions(raw, isPro, "survey");
/** Type-specific campaign setup. Returns {config} or {error}. */
export function normalizeCampaignConfig(type: CampaignType, raw: any, opts: { isPro?: boolean } = {}): { config?: Record<string, unknown>; error?: string; code?: string } {
  const b = (raw && typeof raw === "object") ? raw : {};
  if (type === "Online") {
    const websiteUrl = typeUrl(b.websiteUrl ?? b.taskUrl ?? b.url);
    if (!websiteUrl) return { error: "Online campaign needs a valid website/task link" };
    const checkItems = typeLines(b.checkItems ?? b.checklist);
    if (!checkItems.length) return { error: "Add at least one thing contributors must check (one per line)" };
    return { config: { websiteUrl, checkItems } };
  }
  if (type === "Field (On-site)") {
    const placeName = typeText(b.placeName ?? b.place, 160), area = typeText(b.area ?? b.city, 160);
    if (placeName.length < 2) return { error: "Field campaign needs the shop/place name" };
    if (area.length < 2) return { error: "Field campaign needs the area/city" };
    // Simple check items, one per line. No question builder / plan limit for Field.
    const checkItems = typeLines(b.checkItems ?? b.checklist, 50);
    if (!checkItems.length) return { error: "Add at least one thing contributors must check (one per line)" };
    return { config: { placeName, area, checkItems } };
  }
  if (type === "Survey") {
    // Multi-question poll builder: each question has exactly 4 choose options.
    const rawQuestions = b.questions ?? b.surveyQuestions;
    if (Array.isArray(rawQuestions) && rawQuestions.some((q: any) => q && typeof q === "object")) {
      const parsed = normalizeSurveyQuestions(rawQuestions, !!opts.isPro);
      if (parsed.error) return { error: parsed.error, code: parsed.code };
      const questions = parsed.questions!;
      // question/options mirror question 1 for legacy clients + results.
      return { config: { questions, question: questions[0].question, options: questions[0].options } };
    }
    // Legacy single poll: one question + 2-6 options contributors pick from.
    const question = typeText(b.question ?? b.pollQuestion, 300);
    const options = [...new Set(typeLines(b.options ?? b.pollOptions, 6).map((o) => o.slice(0, 120)))];
    if (question.length < 5) return { error: "Survey needs one clear poll question" };
    if (options.length < 2) return { error: "Survey needs at least 2 options (one per line, up to 6)" };
    return { config: { question, options } };
  }
  const appName = typeText(b.appName, 120), appLink = typeUrl(b.appLink ?? b.appUrl);
  if (appName.length < 2) return { error: "App Testing campaign needs the app name" };
  if (!appLink) return { error: "App Testing campaign needs a valid app/store link" };
  const platform = ["Android", "iOS", "Web", "Android + iOS"].includes(String(b.platform)) ? String(b.platform) : "Android";
  const testSteps = typeLines(b.testSteps ?? b.steps);
  if (!testSteps.length) return { error: "Add at least one test step (one per line)" };
  return { config: { appName, appLink, platform, testSteps } };
}
/** Type-specific evidence. Returns {evidence} or {error}. */
export function validateSubmissionEvidence(type: CampaignType, config: any, body: any, files: string[]):
  { evidence?: Record<string, unknown>; error?: string } {
  const summary = typeText(body?.summary, 2000);
  const base: Record<string, unknown> = { type, summary, files };
  if (type === "Survey") {
    const pollQuestions: FieldQuestion[] = Array.isArray(config?.questions)
      ? config.questions.filter((q: any) => q && typeof q === "object" && Array.isArray(q.options)) : [];
    if (pollQuestions.length) {
      const rawAnswers = Array.isArray(body?.surveyAnswers) ? body.surveyAnswers
        : Array.isArray(body?.answers) ? body.answers : [];
      if (rawAnswers.length !== pollQuestions.length)
        return { error: "Answer every survey question before submitting" };
      const surveyAnswers: { question: string; selectedOption: string; optionIndex: number }[] = [];
      for (let i = 0; i < pollQuestions.length; i++) {
        const a: any = rawAnswers[i];
        const selected = typeText(typeof a === "string" ? a : a?.selectedOption ?? a?.option ?? a?.answer, 120);
        const optionIndex = pollQuestions[i].options.indexOf(selected);
        if (optionIndex < 0) return { error: `Select one option for question ${i + 1}` };
        surveyAnswers.push({ question: pollQuestions[i].question, selectedOption: selected, optionIndex });
      }
      const optionalText = typeText(body?.optionalText ?? body?.note, 1000);
      return { evidence: { ...base, surveyAnswers,
        answers: surveyAnswers.map((a) => ({ question: a.question, answer: a.selectedOption })),
        question: surveyAnswers[0].question, selectedOption: surveyAnswers[0].selectedOption,
        optionIndex: surveyAnswers[0].optionIndex, optionalText: optionalText || null,
        summary: summary || surveyAnswers.map((a) => a.selectedOption).join(" | ").slice(0, 2000) } };
    }
    const options: string[] = Array.isArray(config?.options) ? config.options : [];
    if (options.length >= 2) {
      const selectedOption = typeText(body?.selectedOption ?? body?.option, 120);
      const optionIndex = options.indexOf(selectedOption);
      if (optionIndex < 0) return { error: "Select one survey option before submitting" };
      const optionalText = typeText(body?.optionalText ?? body?.note, 1000);
      return { evidence: { ...base, question: typeText(config?.question, 300),
        selectedOption, optionIndex, optionalText: optionalText || null,
        summary: summary || (selectedOption + (optionalText ? " — " + optionalText : "")).slice(0, 2000) } };
    }
    // Legacy text-question surveys created before poll surveys.
    const questions: string[] = Array.isArray(config?.questions) ? config.questions : [];
    const answers = Array.isArray(body?.answers) ? body.answers.map((a: unknown) => typeText(a, 1000)) : [];
    if (!questions.length) return { error: "This survey has no question set" };
    if (answers.length !== questions.length || answers.some((a) => !a))
      return { error: "Answer every survey question before submitting" };
    return { evidence: { ...base, summary: summary || answers.join(" | ").slice(0, 2000),
      answers: questions.map((q, i) => ({ question: q, answer: answers[i] })) } };
  }
  if (summary.length < 10) return { error: "Write a short summary of what you found (at least 10 characters)" };
  if (type === "Online") {
    const link = body?.link ? typeUrl(body.link) : null;
    if (body?.link && !link) return { error: "Evidence link must be a valid link, like example.in/result" };
    if (!link && !files.length) return { error: "Online mission: add your result link or a screenshot" };
    return { evidence: { ...base, link } };
  }
  if (type === "Field (On-site)") {
    const visitedPlace = typeText(body?.visitedPlace ?? body?.place, 200);
    const fieldLink = body?.link ? typeUrl(body.link) : null;
    if (body?.link && !fieldLink) return { error: "Evidence link must be a valid link, like example.in/result" };
    // No price field: field work is any observation, answered in the common
    // "What did you observe / Answer" summary. body.price is ignored.
    if (visitedPlace.length < 2) return { error: "Enter the place/shop you visited" };
    if (!files.length) return { error: "Field mission: upload a clear photo from the place" };
    const questions: FieldQuestion[] = Array.isArray(config?.questions) ? config.questions : [];
    if (!questions.length)
      return { evidence: { ...base, visitedPlace, link: fieldLink } };
    const rawAnswers = Array.isArray(body?.fieldAnswers) ? body.fieldAnswers
      : Array.isArray(body?.answers) ? body.answers : [];
    if (rawAnswers.length !== questions.length)
      return { error: "Answer every field question before submitting" };
    const fieldAnswers: { question: string; selectedOption: string; optionIndex: number }[] = [];
    for (let i = 0; i < questions.length; i++) {
      const a: any = rawAnswers[i];
      const selected = typeText(typeof a === "string" ? a : a?.selectedOption ?? a?.option, 120);
      const optionIndex = questions[i].options.indexOf(selected);
      if (optionIndex < 0) return { error: `Select one option for question ${i + 1}` };
      fieldAnswers.push({ question: questions[i].question, selectedOption: selected, optionIndex });
    }
    return { evidence: { ...base, visitedPlace, fieldAnswers,
      answers: fieldAnswers.map((a) => ({ question: a.question, answer: a.selectedOption })),
      link: fieldLink } };
  }
  const device = typeText(body?.device, 120);
  if (device.length < 2) return { error: "Enter your device model (example: Redmi Note 13)" };
  const rating = body?.rating == null || body.rating === "" ? null : Number(body.rating);
  if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) return { error: "Rating must be 1-5" };
  if (!files.length) return { error: "App Testing mission: upload a screenshot or screen recording" };
  return { evidence: { ...base, device, osVersion: typeText(body?.osVersion, 60) || null,
    rating, bugFound: body?.bugFound === true || body?.bugFound === "yes" } };
}
export const APPROVAL_CHECKLISTS: Record<CampaignType, [string, string][]> = {
  "Online": [["linkOrScreenshot", "Result link / screenshot opens and matches the task"],
    ["matchesTask", "Every check item is covered"], ["findingsClear", "Findings are clear and believable"]],
  "Field (On-site)": [["placeMatches", "Visited place matches the campaign place/area"],
    ["photoClear", "Photo is clear and taken on-site"], ["priceVisible", "Photo/detail matches the submitted observation"],
    ["answersMatch", "Every check item is covered and matches the photo/evidence"]],
  "Survey": [["allAnswered", "Every poll question answered with one option"], ["answersRelevant", "Optional note is relevant, not copy-paste"],
    ["noSpam", "No spam / fake-looking response"]],
  "App Testing": [["deviceGiven", "Device model is given"], ["stepsDone", "All test steps were completed"],
    ["feedbackClear", "Feedback/bugs are clear"], ["screenshotClear", "Screenshot/recording shows the app"]],
};
export function validateApprovalChecklist(type: CampaignType, checklist: unknown): string | null {
  const done = new Set(Array.isArray(checklist) ? checklist.map(String) : []);
  const missing = APPROVAL_CHECKLISTS[type].filter(([k]) => !done.has(k));
  return missing.length ? `Tick every approval check first: ${missing.map(([, l]) => l).join("; ")}` : null;
}

/** Poll survey results: per-question option count + % from stored evidence.
 *  Legacy single-poll config/evidence returns the same shape plus questions[]. */
export function surveyResults(config: any, evidences: any[]):
  { question: string; total: number; options: { option: string; count: number; pct: number }[];
    questions: { question: string; total: number; options: { option: string; count: number; pct: number }[] }[] } | null {
  const pollQuestions: FieldQuestion[] = Array.isArray(config?.questions)
    ? config.questions.filter((q: any) => q && typeof q === "object" && Array.isArray(q.options) && q.options.length >= 2) : [];
  const questions: FieldQuestion[] = pollQuestions.length ? pollQuestions
    : (Array.isArray(config?.options) && config.options.length >= 2
      ? [{ question: typeText(config?.question, 300), options: config.options }] : []);
  if (!questions.length) return null;
  const counts = questions.map((q) => q.options.map(() => 0));
  let total = 0;
  for (const ev of evidences || []) {
    const e = typeof ev === "string" ? (() => { try { return JSON.parse(ev); } catch { return {}; } })() : (ev || {});
    const answers = Array.isArray(e.surveyAnswers) ? e.surveyAnswers : null;
    if (answers?.length) {
      total++;
      answers.forEach((a: any, qi: number) => {
        if (qi >= questions.length) return;
        const idx = Number.isInteger(a?.optionIndex) ? a.optionIndex
          : questions[qi].options.indexOf(a?.selectedOption ?? a?.answer);
        if (idx >= 0 && idx < questions[qi].options.length) counts[qi][idx]++;
      });
      continue;
    }
    // Legacy single-poll evidence counts toward question 1.
    const idx = Number.isInteger(e.optionIndex) ? e.optionIndex : questions[0].options.indexOf(e.selectedOption);
    if (idx >= 0 && idx < questions[0].options.length) { counts[0][idx]++; total++; }
  }
  const perQuestion = questions.map((q, qi) => {
    const qTotal = counts[qi].reduce((a, b) => a + b, 0);
    return { question: q.question, total: qTotal,
      options: q.options.map((option, i) => ({ option, count: counts[qi][i],
        pct: qTotal ? Math.round((counts[qi][i] / qTotal) * 100) : 0 })) };
  });
  return { question: perQuestion[0].question, total, options: perQuestion[0].options, questions: perQuestion };
}

/** Field question results: per-question option count + % from evidence. */
export function fieldResults(config: any, evidences: any[]):
  { total: number; questions: { question: string; total: number; options: { option: string; count: number; pct: number }[] }[] } | null {
  const questions: FieldQuestion[] = Array.isArray(config?.questions) ? config.questions : [];
  if (!questions.length) return null;
  const counts = questions.map((q) => q.options.map(() => 0));
  let total = 0;
  for (const ev of evidences || []) {
    const e = typeof ev === "string" ? (() => { try { return JSON.parse(ev); } catch { return {}; } })() : (ev || {});
    const answers = Array.isArray(e.fieldAnswers) ? e.fieldAnswers : [];
    if (!answers.length) continue;
    total++;
    answers.forEach((a: any, qi: number) => {
      if (qi >= questions.length) return;
      const idx = Number.isInteger(a?.optionIndex) ? a.optionIndex
        : questions[qi].options.indexOf(a?.selectedOption);
      if (idx >= 0 && idx < questions[qi].options.length) counts[qi][idx]++;
    });
  }
  return { total, questions: questions.map((q, qi) => {
    const qTotal = counts[qi].reduce((a, b) => a + b, 0);
    return { question: q.question, total: qTotal,
      options: q.options.map((option, i) => ({ option, count: counts[qi][i],
        pct: qTotal ? Math.round((counts[qi][i] / qTotal) * 100) : 0 })) };
  }) };
}

export const SUBSCRIPTION_PLANS: Record<string, number> = { pro: 999 };
export function subscriptionPrice(plan: unknown): number | null {
  const p = SUBSCRIPTION_PLANS[String(plan ?? "").toLowerCase()];
  return p ?? null;
}
/** Free vs Business Pro gating. Only the pro subscription counts as
 *  Business Pro; no subscription (or a legacy basic row) = Free. */
export const PLAN_LIMITS = {
  free: { activeCampaigns: 3, teamMembers: 1, surveyQuestions: SURVEY_QUESTION_LIMITS.free },
  pro: { activeCampaigns: 50, teamMembers: 10, surveyQuestions: SURVEY_QUESTION_LIMITS.pro },
} as const;
export type PlanTier = keyof typeof PLAN_LIMITS;
export function planTierOf(plan: unknown): PlanTier {
  return plan && SUBSCRIPTION_PLANS[String(plan).toLowerCase()] ? "pro" : "free";
}
export const PLAN_FEATURES: [string, string, string][] = [
  ["Create campaign", "Yes", "Yes"],
  ["Publish campaigns", "Limited (3 active)", "More campaigns (50 active)"],
  ["Basic analytics", "Yes", "Yes"],
  ["Advanced analytics", "No", "Yes"],
  ["Detailed research reports", "No", "Yes"],
  ["Audience targeting", "Basic", "Advanced"],
  ["Export reports", "No", "Yes"],
  ["Team members", "Limited (1)", "Multiple (10)"],
  ["Survey poll questions", "Limited (3 questions)", "Unlimited questions"],
  ["Priority support", "No", "Yes"],
  ["PULSE Campaign Service Fee (on top of rewards)", "Tiered 8% / 6% / 5% / 4% by reward budget", "Tiered 5% / 4% / 3% / 2.5% by reward budget"],
];
export function planGate(tier: PlanTier) {
  const pro = tier === "pro";
  return { tier, isPro: pro, limits: PLAN_LIMITS[tier],
    features: { createCampaign: true, publishCampaigns: pro ? "more" : "limited",
      basicAnalytics: true, advancedAnalytics: pro, detailedReports: pro,
      audienceTargeting: pro ? "advanced" : "basic", exportReports: pro,
      teamMembers: PLAN_LIMITS[tier].teamMembers, prioritySupport: pro,
      surveyQuestions: pro ? "unlimited" : SURVEY_QUESTION_LIMITS.free,
      platformFee: pro ? "Tiered 5% / 4% / 3% / 2.5%" : "Tiered 8% / 6% / 5% / 4%", platformFeeTiers: DEFAULT_CAMPAIGN_FEE_TIERS },
    featureTable: PLAN_FEATURES.map(([feature, free, businessPro]) => ({ feature, free, businessPro })) };
}
export function publishLimitReached(tier: PlanTier, activeCount: number): boolean {
  return activeCount >= PLAN_LIMITS[tier].activeCampaigns;
}
/** brand-lime-109: one definition of an ACTIVE published campaign for the
 *  plan limit and every active count. Draft/unpaid (PENDING_PAYMENT),
 *  CLOSED and COMPLETED campaigns never count. Legacy rows completed or
 *  ended before status transitions existed also stop counting: the mission
 *  must still be OPEN + PAID, not past deadline, with an unapproved slot. */
export function activeCampaignWhere(c = "c", m = "m"): string {
  return `${c}.status='ACTIVE' AND ${c}.payment_status='PAID'`
    + ` AND ${m}.status='OPEN' AND ${m}.payment_status='PAID'`
    + ` AND (${m}.deadline IS NULL OR ${m}.deadline>now())`
    + ` AND ${m}.slots>0`
    + ` AND (SELECT COUNT(*) FROM pulse_submissions aps WHERE aps.mission_id=${m}.id AND aps.status='APPROVED')<${m}.slots`;
}
export function teamLimitReached(tier: PlanTier, memberCount: number): boolean {
  return memberCount >= PLAN_LIMITS[tier].teamMembers;
}

export const TEAM_ROLES = ["MEMBER", "REVIEWER", "ADMIN"] as const;
export const TEAM_INVITE_EXPIRY_DAYS = 7;
export function normalizeTeamRole(v: unknown): string | null {
  const role = String(v ?? "MEMBER").trim().toUpperCase();
  return (TEAM_ROLES as readonly string[]).includes(role) ? role : null;
}
export function normalizeInviteEmail(v: unknown): string {
  return String(v ?? "").trim().toLowerCase();
}
export function validateTeamInviteInput(b: Record<string, unknown>): string | null {
  const email = normalizeInviteEmail(b.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254)
    return "Enter a valid teammate email address";
  if (!normalizeTeamRole(b.role)) return "Role must be MEMBER, REVIEWER or ADMIN";
  return null;
}
export function teamInviteTokenHash(token: unknown): string {
  return crypto.createHash("sha256").update(String(token ?? "")).digest("hex");
}
export function teamInviteExpired(expiresAt: unknown, now = new Date()): boolean {
  const t = new Date(String(expiresAt ?? "")).getTime();
  return !Number.isFinite(t) || t <= now.getTime();
}
export function usesAdvancedTargeting(b: Record<string, unknown>): boolean {
  return Number(b.minGritScore ?? 0) > 0 || !!String(b.audience ?? "").trim();
}
/** Live Razorpay keys must never run outside production. */
export function razorpayKeyBlocked(keyId: string | undefined, nodeEnv: string | undefined): boolean {
  return !!keyId && keyId.startsWith("rzp_live_") && nodeEnv !== "production";
}
export function verifyWebhookHmac(rawBody: Buffer | string, signature: string, secret: string): boolean {
  if (!signature || !secret) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  return expected.length === signature.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}
export function slugifyCommunity(name: unknown): string {
  return String(name ?? "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
}
export function validateCommunityInput(b: Record<string, unknown>): string | null {
  const name = String(b.name ?? b.title ?? "").trim();
  if (name.length < 3 || name.length > 80) return "Hub name must be 3-80 characters";
  if (b.description && String(b.description).length > 1000) return "Description is too long";
  if (b.slug && !/^[a-z0-9-]{2,40}$/.test(String(b.slug))) return "Slug must be lowercase letters, numbers and hyphens";
  if (b.category != null && String(b.category).trim().length > 60) return "Category is too long";
  if (b.city != null && String(b.city).trim().length > 100) return "City is too long";
  return null;
}
export function validatePollInput(poll: unknown): string | null {
  if (poll == null) return null;
  const p = poll as { question?: unknown; options?: unknown };
  if (!Array.isArray(p.options) || p.options.length < 2 || p.options.length > 6) return "Poll needs 2-6 options";
  if (p.options.some((o) => !String(o ?? "").trim() || String(o).length > 120)) return "Poll options must be 1-120 characters";
  if (p.question && String(p.question).length > 200) return "Poll question is too long";
  return null;
}
export function normalizePoll(poll: unknown): { question: string; options: string[]; votes: number[] } | null {
  if (poll == null || validatePollInput(poll)) return null;
  const p = poll as { question?: unknown; options: unknown[] };
  const options = p.options.map((o) => String(o).trim());
  return { question: String(p.question ?? "").trim(), options, votes: options.map(() => 0) };
}
export function isValidMediaUrl(v: unknown): boolean {
  return typeof v === "string" && (/^\/uploads\/pulse-media\/[\w.\-]+$/.test(v) || /^https:\/\/[^\s]+$/.test(v));
}
// Campaign cover image (optional): undefined = invalid/not provided marker
// handled by callers; null = no cover; string = stored cover url.
export function normalizeCoverUrl(v: unknown): string | null {
  if (v == null || v === "") return null;
  return isValidMediaUrl(v) ? String(v) : null;
}
export function isValidCoverUrl(v: unknown): boolean {
  return v == null || v === "" || isValidMediaUrl(v);
}
// Hub profile pic / banner (brand-lime-104): uploaded image url only,
// never a video; null/"" clears the image back to the letter avatar.
export function isValidHubImageUrl(v: unknown): boolean {
  return v == null || v === "" || (isValidMediaUrl(v) && !/\.(mp4|webm|mov)(\?|$)/i.test(String(v)));
}
export function normalizeHubImageUrl(v: unknown): string | null {
  return isValidHubImageUrl(v) && v ? String(v) : null;
}
export function validateMediaInput(media: unknown): string | null {
  if (media == null) return null;
  if (!Array.isArray(media) || media.length > 4) return "Media must be an array of up to 4 items";
  for (const m of media) {
    const url = typeof m === "string" ? m : (m as { url?: unknown })?.url;
    if (!isValidMediaUrl(url)) return "Media items need a valid uploaded url";
  }
  return null;
}
export function normalizeMedia(media: unknown): { url: string; kind: string }[] {
  if (!Array.isArray(media)) return [];
  return media.map((m) => {
    const url = String(typeof m === "string" ? m : (m as { url: string }).url);
    const kind = (m as { kind?: string })?.kind === "video" || /\.(mp4|webm|mov)(\?|$)/i.test(url) ? "video" : "image";
    return { url, kind };
  });
}
export function validateReportInput(b: Record<string, unknown>): string | null {
  if (!["POST", "COMMENT", "USER", "COMMUNITY", "MISSION"].includes(String(b.targetType ?? "").toUpperCase())) return "targetType must be POST, COMMENT, USER, COMMUNITY or MISSION";
  if (!String(b.targetId ?? "").trim()) return "targetId is required";
  const reason = String(b.reason ?? "").trim();
  if (reason.length < 3 || reason.length > 1000) return "Reason must be 3-1000 characters";
  return null;
}
export function parseLimit(v: unknown, def = 20, max = 100): number {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, max) : def;
}
export function encodeCursor(createdAt: string, id: string): string {
  return Buffer.from(JSON.stringify({ c: createdAt, i: id })).toString("base64url");
}
export function decodeCursor(v: unknown): { c: string; i: string } | null {
  try {
    const o = JSON.parse(Buffer.from(String(v ?? ""), "base64url").toString("utf8"));
    if (typeof o.c === "string" && /^[0-9a-f-]{36}$/i.test(o.i) && !Number.isNaN(Date.parse(o.c))) return o;
  } catch { /* invalid cursor */ }
  return null;
}
/** Keyword overlap between a user's skills and a mission, 0-100. Real matching signal, no randomness. */
export function missionMatchScore(skills: string[], mission: { title?: string; category?: string; description?: string }): number {
  const hay = `${mission.title ?? ""} ${mission.category ?? ""} ${mission.description ?? ""}`.toLowerCase();
  if (!skills.length || !hay.trim()) return 0;
  let hits = 0;
  for (const sk of skills) {
    const words = String(sk).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
    if (words.some((w) => hay.includes(w))) hits++;
  }
  return Math.round((hits / skills.length) * 100);
}
function csvCellText(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return String(v);
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    for (const k of ["selectedOption", "answer", "option", "value", "text"])
      if (o[k] != null && typeof o[k] !== "object") return String(o[k]);
    try { return JSON.stringify(v); } catch { return ""; }
  }
  return String(v);
}
/** Flatten submission evidence answers for CSV. Survey/field evidence stores
 *  both surveyAnswers/fieldAnswers ({question, selectedOption}) and answers
 *  ({question, answer}); prefer the former so nothing is duplicated, and
 *  never emit "[object Object]". */
export function csvAnswers(evidence: unknown): string {
  const ev = evidence && typeof evidence === "object" ? evidence as Record<string, any> : {};
  const parts: string[] = [];
  const list = Array.isArray(ev.surveyAnswers) && ev.surveyAnswers.length ? ev.surveyAnswers
    : Array.isArray(ev.fieldAnswers) && ev.fieldAnswers.length ? ev.fieldAnswers
    : Array.isArray(ev.answers) ? ev.answers : null;
  if (list) list.forEach((a: any, i: number) => {
    const q = a && typeof a === "object" ? csvCellText(a.question) : "";
    parts.push(q ? `Q${i + 1}: ${q} = ${csvCellText(a)}` : `Q${i + 1}: ${csvCellText(a)}`);
  });
  else if (ev.selectedOption != null) parts.push(csvCellText(ev.selectedOption));
  else if (ev.answer != null) parts.push(csvCellText(ev.answer));
  if (ev.optionalText) parts.push(csvCellText(ev.optionalText));
  return parts.filter(Boolean).join(" | ");
}
export function csvEscape(v: unknown): string {
  let s = csvCellText(v);
  if (/^\s*[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function evidenceFileAllowed(f: unknown): boolean {
  return typeof f === "string" && (/^pulse-private:[0-9a-f-]{36}$/i.test(f) || /^\/uploads\/pulse\/[\w.\-]+$/.test(f));
}

// ---- Messages upgrade: attachments, reply, forward, custom reactions ----
// Custom PULSE reactions (SVG icons in the frontend, never emoji characters).
export const MESSAGE_REACTIONS = ["love", "grit", "wow", "respect", "funny", "support"] as const;
export type MessageReaction = typeof MESSAGE_REACTIONS[number];
export function isMessageReaction(v: unknown): v is MessageReaction {
  return typeof v === "string" && (MESSAGE_REACTIONS as readonly string[]).includes(v);
}
export interface MessageAttachment { url: string; kind: "image" | "video" | "file"; name: string; mimeType: string; size: number }
export function normalizeMessageAttachment(a: unknown): MessageAttachment | null {
  if (!a || typeof a !== "object") return null;
  const o = a as Record<string, unknown>;
  const url = String(o.url ?? o.ref ?? "").trim();
  if (!/^\/uploads\/pulse-media\/[\w.\-]+$/.test(url) && !/^https:\/\/[^\s]+$/.test(url)) return null;
  const mimeType = String(o.mimeType ?? o.mime_type ?? "").slice(0, 100);
  const kind = o.kind === "image" || o.kind === "video" || o.kind === "file" ? o.kind
    : mimeType.startsWith("image/") || /\.(png|jpe?g|webp|gif)(\?|$)/i.test(url) ? "image"
    : mimeType.startsWith("video/") || /\.(mp4|webm|mov)(\?|$)/i.test(url) ? "video" : "file";
  const size = Math.max(0, Math.floor(Number(o.size ?? o.size_bytes ?? 0)) || 0);
  return { url, kind, name: String(o.name ?? o.originalName ?? o.original_name ?? "Attachment").slice(0, 255), mimeType, size };
}
export function validateMessageInput(body: unknown, attachment: unknown): string | null {
  const text = String(body ?? "").trim();
  if (text.length > 2000) return "Message is too long";
  if (attachment != null && !normalizeMessageAttachment(attachment)) return "Attachment needs a valid uploaded file";
  if (!text && !normalizeMessageAttachment(attachment)) return "Message or attachment is required";
  return null;
}


// ---- Share a post inside PULSE Messages ----
// The shared post travels as a message attachment card (kind "post") built
// server-side from the real post row, so a client cannot forge the card.
export interface PostShareAttachment { kind: "post"; postId: string; title: string; excerpt: string;
  author: string; authorAvatar: string | null; community: string; mediaUrl: string | null; link: string }
export function buildPostShareAttachment(post: Record<string, unknown>): PostShareAttachment {
  const media = Array.isArray(post.media) ? post.media : [];
  const first = media.map((m: any) => typeof m === "string" ? { url: m } : m).find((m: any) => m && m.url);
  const mediaUrl = first && /^\/(uploads|pulse)\//.test(String(first.url)) || first && /^https:\/\/[^\s]+$/.test(String(first?.url ?? ""))
    ? String(first.url) : null;
  return { kind: "post", postId: String(post.id), title: String(post.title ?? "").slice(0, 140),
    excerpt: String(post.body ?? "").trim().slice(0, 240),
    author: String(post.author ?? "Member").slice(0, 80),
    authorAvatar: post.author_avatar ? String(post.author_avatar).slice(0, 500) : null,
    community: String(post.community ?? post.community_slug ?? "pulse").slice(0, 60),
    mediaUrl, link: "/#post-" + String(post.id) };
}
export function validateShareRecipients(raw: unknown, selfId: string): string[] | null {
  const list: unknown[] = Array.isArray(raw) ? raw : [raw];
  const ids = [...new Set(list.map((x) => String(x ?? "")).filter(Boolean))];
  if (!ids.length || ids.length > 10 || ids.some((id) => !isUuid(id) || id === selfId)) return null;
  return ids;
}

const DDL = `
CREATE TABLE IF NOT EXISTS pulse_communities (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS pulse_community_members (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), community_slug TEXT NOT NULL, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(community_slug,user_id));
CREATE TABLE IF NOT EXISTS pulse_posts (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), community_slug TEXT NOT NULL, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, kind TEXT NOT NULL DEFAULT 'POST', title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', flair TEXT, media JSONB NOT NULL DEFAULT '[]', poll JSONB, like_count INT NOT NULL DEFAULT 0, vote_score INT NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'ACTIVE', created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS pulse_post_votes (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), post_id UUID NOT NULL REFERENCES pulse_posts(id) ON DELETE CASCADE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, value INT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(post_id,user_id));
CREATE TABLE IF NOT EXISTS pulse_post_likes (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), post_id UUID NOT NULL REFERENCES pulse_posts(id) ON DELETE CASCADE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(post_id,user_id));
CREATE TABLE IF NOT EXISTS pulse_comments (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), post_id UUID NOT NULL REFERENCES pulse_posts(id) ON DELETE CASCADE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, parent_id UUID, content TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS pulse_missions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), business_user_id UUID REFERENCES users(id) ON DELETE SET NULL, business_name TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT 'research', reward_inr INT NOT NULL, slots INT NOT NULL DEFAULT 1, slots_filled INT NOT NULL DEFAULT 0, location TEXT NOT NULL DEFAULT 'Online', deadline TIMESTAMPTZ, status TEXT NOT NULL DEFAULT 'OPEN', created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS pulse_submissions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), mission_id UUID NOT NULL REFERENCES pulse_missions(id) ON DELETE CASCADE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, status TEXT NOT NULL DEFAULT 'ACCEPTED', evidence JSONB NOT NULL DEFAULT '{}', review_note TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(mission_id,user_id));
CREATE TABLE IF NOT EXISTS pulse_campaigns (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), business_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, mission_id UUID REFERENCES pulse_missions(id) ON DELETE SET NULL, name TEXT NOT NULL, budget_inr REAL NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'ACTIVE', created_at TIMESTAMPTZ NOT NULL DEFAULT now());

CREATE TABLE IF NOT EXISTS pulse_messages (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, recipient_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, body TEXT NOT NULL, read_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
ALTER TABLE pulse_messages ADD COLUMN IF NOT EXISTS reply_to_id UUID REFERENCES pulse_messages(id) ON DELETE SET NULL;
ALTER TABLE pulse_messages ADD COLUMN IF NOT EXISTS attachment JSONB;
ALTER TABLE pulse_messages ADD COLUMN IF NOT EXISTS forwarded BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS pulse_message_reactions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), message_id UUID NOT NULL REFERENCES pulse_messages(id) ON DELETE CASCADE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, reaction TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(message_id,user_id));
CREATE INDEX IF NOT EXISTS pulse_message_reactions_message_idx ON pulse_message_reactions(message_id);
CREATE TABLE IF NOT EXISTS pulse_settings (user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, prefs JSONB NOT NULL DEFAULT '{}', updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS pulse_payments (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), campaign_id UUID REFERENCES pulse_campaigns(id) ON DELETE CASCADE, mission_id UUID REFERENCES pulse_missions(id) ON DELETE CASCADE, business_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, amount_inr REAL NOT NULL, method TEXT NOT NULL, gateway_order_id TEXT, gateway_payment_id TEXT, status TEXT NOT NULL DEFAULT 'PENDING', created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
ALTER TABLE pulse_missions ADD COLUMN IF NOT EXISTS escrow_inr REAL NOT NULL DEFAULT 0;
ALTER TABLE pulse_missions ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'UNPAID';
ALTER TABLE pulse_campaigns ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'UNPAID';
ALTER TABLE pulse_campaigns ADD COLUMN IF NOT EXISTS wallet_reserved_inr REAL NOT NULL DEFAULT 0;
ALTER TABLE pulse_campaigns ADD COLUMN IF NOT EXISTS platform_fee_pct REAL;
ALTER TABLE pulse_campaigns ALTER COLUMN platform_fee_pct TYPE REAL;
CREATE TABLE IF NOT EXISTS pulse_platform_settings (key TEXT PRIMARY KEY, value JSONB NOT NULL DEFAULT '{}', updated_by UUID REFERENCES users(id) ON DELETE SET NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
ALTER TABLE pulse_campaigns ADD COLUMN IF NOT EXISTS platform_fee_inr REAL NOT NULL DEFAULT 0;
ALTER TABLE pulse_campaigns ADD COLUMN IF NOT EXISTS platform_fee_plan TEXT;
DELETE FROM pulse_post_votes a USING pulse_post_votes b WHERE a.ctid<b.ctid AND a.post_id=b.post_id AND a.user_id=b.user_id;
DELETE FROM pulse_post_likes a USING pulse_post_likes b WHERE a.ctid<b.ctid AND a.post_id=b.post_id AND a.user_id=b.user_id;
DELETE FROM pulse_community_members a USING pulse_community_members b WHERE a.ctid<b.ctid AND a.community_slug=b.community_slug AND a.user_id=b.user_id;
DELETE FROM pulse_submissions a USING pulse_submissions b WHERE a.ctid<b.ctid AND a.mission_id=b.mission_id AND a.user_id=b.user_id;
CREATE UNIQUE INDEX IF NOT EXISTS pulse_post_votes_post_user_uidx ON pulse_post_votes(post_id,user_id);
CREATE UNIQUE INDEX IF NOT EXISTS pulse_post_likes_post_user_uidx ON pulse_post_likes(post_id,user_id);
CREATE UNIQUE INDEX IF NOT EXISTS pulse_members_slug_user_uidx ON pulse_community_members(community_slug,user_id);
CREATE UNIQUE INDEX IF NOT EXISTS pulse_submissions_mission_user_uidx ON pulse_submissions(mission_id,user_id);
CREATE UNIQUE INDEX IF NOT EXISTS pulse_payments_gateway_payment_uidx ON pulse_payments(gateway_payment_id) WHERE gateway_payment_id IS NOT NULL;
DELETE FROM pulse_payments a USING pulse_payments b WHERE a.campaign_id=b.campaign_id AND a.method='razorpay' AND b.method='razorpay' AND a.status='PENDING' AND b.status='PENDING' AND a.created_at<b.created_at;
CREATE UNIQUE INDEX IF NOT EXISTS pulse_payments_one_pending_razorpay_idx ON pulse_payments(campaign_id) WHERE method='razorpay' AND status='PENDING';

ALTER TABLE pulse_communities ADD COLUMN IF NOT EXISTS creator_id UUID REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE pulse_communities ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE pulse_communities ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT '';
ALTER TABLE pulse_communities ADD COLUMN IF NOT EXISTS city TEXT;
ALTER TABLE pulse_communities ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE pulse_communities ADD COLUMN IF NOT EXISTS banner_url TEXT;
CREATE INDEX IF NOT EXISTS pulse_communities_city_idx ON pulse_communities(lower(city));
ALTER TABLE pulse_posts ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE pulse_missions ADD COLUMN IF NOT EXISTS min_grit_score INT NOT NULL DEFAULT 0;
ALTER TABLE pulse_missions ADD COLUMN IF NOT EXISTS campaign_type TEXT NOT NULL DEFAULT 'Online';
ALTER TABLE pulse_missions ADD COLUMN IF NOT EXISTS type_config JSONB NOT NULL DEFAULT '{}';
ALTER TABLE pulse_missions ADD COLUMN IF NOT EXISTS cover_url TEXT;
ALTER TABLE pulse_campaigns ADD COLUMN IF NOT EXISTS business_profile_id UUID;
ALTER TABLE pulse_campaigns ADD COLUMN IF NOT EXISTS closed_at TIMESTAMPTZ;
ALTER TABLE pulse_campaigns ADD COLUMN IF NOT EXISTS refunded_inr REAL NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS pulse_ledger (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID REFERENCES users(id) ON DELETE SET NULL, campaign_id UUID, mission_id UUID, submission_id UUID, kind TEXT NOT NULL, amount_inr REAL NOT NULL, method TEXT, reference TEXT, note TEXT, metadata JSONB NOT NULL DEFAULT '{}', created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS pulse_ledger_user_idx ON pulse_ledger(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS pulse_ledger_campaign_idx ON pulse_ledger(campaign_id, created_at DESC);
CREATE TABLE IF NOT EXISTS pulse_follows (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), follower_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, followee_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(follower_id,followee_id), CHECK(follower_id<>followee_id));
-- Follow requests: existing rows are ACCEPTED (default), new follows start PENDING.
ALTER TABLE pulse_follows ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ACCEPTED';
ALTER TABLE pulse_follows ADD COLUMN IF NOT EXISTS requested_at TIMESTAMPTZ NOT NULL DEFAULT now();
ALTER TABLE pulse_follows ADD COLUMN IF NOT EXISTS responded_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS pulse_follows_followee_status_idx ON pulse_follows(followee_id,status);
CREATE INDEX IF NOT EXISTS pulse_follows_follower_status_idx ON pulse_follows(follower_id,status);
CREATE TABLE IF NOT EXISTS pulse_saves (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, post_id UUID NOT NULL REFERENCES pulse_posts(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(user_id,post_id));
CREATE TABLE IF NOT EXISTS pulse_reports (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, target_type TEXT NOT NULL, target_id TEXT NOT NULL, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'OPEN', resolution TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), resolved_at TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS pulse_disputes (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), submission_id UUID NOT NULL REFERENCES pulse_submissions(id) ON DELETE CASCADE, raised_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'OPEN', resolution TEXT, refund_inr REAL NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), resolved_at TIMESTAMPTZ);
CREATE TABLE IF NOT EXISTS pulse_business_profiles (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), owner_user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE, brand_name TEXT NOT NULL, brand_name_lower TEXT NOT NULL UNIQUE, description TEXT NOT NULL DEFAULT '', website TEXT, city TEXT, logo_url TEXT, verification_status TEXT NOT NULL DEFAULT 'PENDING', created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
ALTER TABLE pulse_business_profiles ADD COLUMN IF NOT EXISTS category TEXT;
ALTER TABLE pulse_business_profiles ADD COLUMN IF NOT EXISTS gstin TEXT;
CREATE TABLE IF NOT EXISTS pulse_business_team (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), business_profile_id UUID NOT NULL REFERENCES pulse_business_profiles(id) ON DELETE CASCADE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, role TEXT NOT NULL DEFAULT 'MEMBER', created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(business_profile_id,user_id));

CREATE TABLE IF NOT EXISTS pulse_business_team_invites (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), business_profile_id UUID NOT NULL REFERENCES pulse_business_profiles(id) ON DELETE CASCADE, email TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'MEMBER', token_hash TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'PENDING', invited_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, accepted_user_id UUID REFERENCES users(id) ON DELETE SET NULL, expires_at TIMESTAMPTZ NOT NULL, last_sent_at TIMESTAMPTZ, responded_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS pulse_team_invites_pending_uidx ON pulse_business_team_invites(business_profile_id,lower(email)) WHERE status='PENDING';
CREATE INDEX IF NOT EXISTS pulse_team_invites_business_status_idx ON pulse_business_team_invites(business_profile_id,status,expires_at);
CREATE INDEX IF NOT EXISTS pulse_team_invites_email_status_idx ON pulse_business_team_invites(lower(email),status);
CREATE TABLE IF NOT EXISTS pulse_subscriptions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), business_profile_id UUID REFERENCES pulse_business_profiles(id) ON DELETE CASCADE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, plan TEXT NOT NULL, amount_inr REAL NOT NULL, status TEXT NOT NULL DEFAULT 'ACTIVE', starts_at TIMESTAMPTZ NOT NULL DEFAULT now(), expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS pulse_audit_logs (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL, action TEXT NOT NULL, target_type TEXT, target_id TEXT, detail JSONB NOT NULL DEFAULT '{}', created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS pulse_audit_created_idx ON pulse_audit_logs(created_at DESC);
CREATE TABLE IF NOT EXISTS pulse_poll_votes (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), post_id UUID NOT NULL REFERENCES pulse_posts(id) ON DELETE CASCADE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, option_index INT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(post_id,user_id));
CREATE TABLE IF NOT EXISTS pulse_uploads (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, original_name TEXT NOT NULL, stored_name TEXT NOT NULL, mime_type TEXT NOT NULL, size_bytes INT NOT NULL DEFAULT 0, purpose TEXT NOT NULL DEFAULT 'media', created_at TIMESTAMPTZ NOT NULL DEFAULT now());

CREATE TABLE IF NOT EXISTS pulse_saved_missions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, mission_id UUID NOT NULL REFERENCES pulse_missions(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(user_id,mission_id));
CREATE TABLE IF NOT EXISTS pulse_saved_communities (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, community_slug TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(user_id,community_slug));
CREATE INDEX IF NOT EXISTS pulse_posts_status_kind_created_idx ON pulse_posts(status,kind,created_at DESC);
CREATE INDEX IF NOT EXISTS pulse_submissions_user_status_idx ON pulse_submissions(user_id,status);
CREATE INDEX IF NOT EXISTS pulse_missions_status_category_idx ON pulse_missions(status,category);
CREATE INDEX IF NOT EXISTS pulse_messages_pair_created_idx ON pulse_messages(sender_id,recipient_id,created_at DESC);
CREATE INDEX IF NOT EXISTS pulse_members_user_idx ON pulse_community_members(user_id);
CREATE TABLE IF NOT EXISTS pulse_community_join_requests (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), community_slug TEXT NOT NULL, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, status TEXT NOT NULL DEFAULT 'PENDING', requested_at TIMESTAMPTZ NOT NULL DEFAULT now(), responded_at TIMESTAMPTZ, responded_by UUID REFERENCES users(id) ON DELETE SET NULL, UNIQUE(community_slug,user_id));
CREATE INDEX IF NOT EXISTS pulse_hub_join_requests_slug_status_idx ON pulse_community_join_requests(community_slug,status,requested_at DESC);
CREATE INDEX IF NOT EXISTS pulse_hub_join_requests_user_status_idx ON pulse_community_join_requests(user_id,status);
CREATE INDEX IF NOT EXISTS pulse_posts_user_status_created_idx ON pulse_posts(user_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS pulse_comments_user_idx ON pulse_comments(user_id);
CREATE TABLE IF NOT EXISTS pulse_comment_likes (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), comment_id UUID NOT NULL REFERENCES pulse_comments(id) ON DELETE CASCADE, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(comment_id,user_id));
CREATE INDEX IF NOT EXISTS pulse_messages_recipient_unread_idx ON pulse_messages(recipient_id) WHERE read_at IS NULL;
CREATE INDEX IF NOT EXISTS notifications_user_unread_idx ON notifications(user_id) WHERE is_read=false;

-- Communities are user-created only. Remove the exact placeholder rows that
-- earlier builds seeded (creator_id IS NULL + exact slug/name/title/description),
-- so a real community a user later creates with a similar name is never touched.
WITH seed(slug,name,title,description) AS (VALUES
  ('chennai','r/chennai','Chennai','Local prices, places, transport and real city information.'),
  ('freelancers','r/freelancersindia','Freelancers India','Clients, portfolio proof, pricing and honest work stories.'),
  ('students','r/studentsindia','Students India','Courses, internships, campus life and earning skills.'),
  ('startups','r/indianstartups','Indian Startups','Founder lessons, product feedback and market research.'),
  ('shopping','r/dealsindia','Deals India','Verified prices and availability from people on the ground.')),
target AS (
  SELECT c.slug FROM pulse_communities c JOIN seed s
    ON c.slug=s.slug AND c.name=s.name AND c.title=s.title AND c.description=s.description
   WHERE c.creator_id IS NULL),
removed_saves AS (
  DELETE FROM pulse_saved_communities WHERE community_slug IN (SELECT slug FROM target) RETURNING 1),
removed_join_requests AS (
  DELETE FROM pulse_community_join_requests WHERE community_slug IN (SELECT slug FROM target) RETURNING 1),
removed_members AS (
  DELETE FROM pulse_community_members WHERE community_slug IN (SELECT slug FROM target) RETURNING 1),
removed_posts AS (
  UPDATE pulse_posts SET status='REMOVED'
   WHERE community_slug IN (SELECT slug FROM target) AND status='ACTIVE' RETURNING 1)
DELETE FROM pulse_communities WHERE slug IN (SELECT slug FROM target);

-- Fresh start requested 2026-12-31: no fake/test platform data and every
-- wallet starts again at ₹0. This is deliberately one-time (marker row +
-- advisory lock): later deploys/API calls must never erase real earnings.
-- Real user accounts/profiles/auth, legacy barter/GritScore proof and PULSE
-- settings are preserved. PULSE activity/content, business/mission/payment
-- records, wallet history/withdrawals/transactions, exact legacy seed posts
-- and demo+@example.invalid accounts are cleared.
CREATE TABLE IF NOT EXISTS pulse_platform_resets (
  id TEXT PRIMARY KEY,
  summary JSONB NOT NULL DEFAULT '{}',
  applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS freelance_wallets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  bonus_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_earned NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_spent NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_withdrawn NUMERIC(12,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE freelance_wallets ADD COLUMN IF NOT EXISTS bonus_balance NUMERIC(12,2) DEFAULT 0 NOT NULL;
ALTER TABLE freelance_wallets ADD COLUMN IF NOT EXISTS total_earned NUMERIC(12,2) DEFAULT 0 NOT NULL;
ALTER TABLE freelance_wallets ADD COLUMN IF NOT EXISTS total_spent NUMERIC(12,2) DEFAULT 0 NOT NULL;
ALTER TABLE freelance_wallets ADD COLUMN IF NOT EXISTS total_withdrawn NUMERIC(12,2) DEFAULT 0 NOT NULL;
ALTER TABLE freelance_wallets ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT now() NOT NULL;
CREATE TABLE IF NOT EXISTS withdrawal_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_id UUID NOT NULL REFERENCES freelance_wallets(id),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount REAL NOT NULL,
  upi_id TEXT,
  bank_name TEXT, account_number TEXT, ifsc_code TEXT, account_name TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING',
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE withdrawal_requests ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS withdrawal_requests_user_idem_uidx
  ON withdrawal_requests(user_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
DO $$
DECLARE
  summary JSONB;
  wallet_balance_before NUMERIC := 0;
  wallet_rows_before BIGINT := 0;
  withdrawal_rows_before BIGINT := 0;
  transaction_rows_before BIGINT := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('gritgigs-pulse-fresh-start-2026-12-31'));
  IF EXISTS (SELECT 1 FROM pulse_platform_resets WHERE id='pulse-fresh-start-2026-12-31') THEN
    RETURN;
  END IF;

  SELECT COALESCE(SUM(balance),0), COUNT(*) INTO wallet_balance_before, wallet_rows_before
    FROM freelance_wallets;
  IF to_regclass('public.withdrawal_requests') IS NOT NULL THEN
    EXECUTE 'SELECT COUNT(*) FROM withdrawal_requests' INTO withdrawal_rows_before;
  END IF;
  IF to_regclass('public.transactions') IS NOT NULL THEN
    EXECUTE 'SELECT COUNT(*) FROM transactions' INTO transaction_rows_before;
  END IF;

  summary := jsonb_build_object(
    'real_users_preserved', (SELECT COUNT(*) FROM users WHERE email NOT LIKE 'demo+%@example.invalid'),
    'demo_users_cleared', (SELECT COUNT(*) FROM users WHERE email LIKE 'demo+%@example.invalid'),
    'communities_cleared', (SELECT COUNT(*) FROM pulse_communities),
    'posts_cleared', (SELECT COUNT(*) FROM pulse_posts),
    'missions_cleared', (SELECT COUNT(*) FROM pulse_missions),
    'campaigns_cleared', (SELECT COUNT(*) FROM pulse_campaigns),
    'pulse_ledger_cleared', (SELECT COUNT(*) FROM pulse_ledger),
    'wallet_rows_before', wallet_rows_before,
    'wallet_balance_before', wallet_balance_before,
    'withdrawals_cleared', withdrawal_rows_before,
    'transactions_cleared', transaction_rows_before,
    'preserved', 'real users, profiles, auth, legacy barter/GritScore proof, PULSE settings'
  );

  -- Exact starter posts from scripts/seed-community.ts (fake wins, prices,
  -- likes and comments attributed to the earliest real users), plus demo
  -- marketplace posts. A real post with different text is never touched.
  IF to_regclass('public.community_posts') IS NOT NULL THEN
    EXECUTE $seed$
      DELETE FROM community_posts WHERE content IN (
        'Just closed my first ₹15,000 freelance logo project. 3 days of work, 1 happy client. If I can do it from my hostel room, so can you.',
        'Logo + full brand kit for small businesses. 3 revisions, PNG + SVG + social media pack. DM to order.',
        'I can teach spoken English and interview practice if you teach me Excel + Google Sheets for my gig work. 2 sessions, fully remote.',
        'Biggest lesson after 6 months of gig work: never send your deliverable before payment. Escrow or upfront 50%. Saved me from 3 deadbeat clients already.',
        'Cleared a full day of gig deliveries this week. ₹2,100 in one day. Not much, but it is mine. Building steady.',
        'Content writing for websites + Instagram. ₹999 per blog post, SEO friendly, unlimited small edits. 3 days delivery.',
        'Took a small loan to buy a second-hand laptop just for gig work. 2 months later, it has already paid itself off. Invest in your own hustle first.'
      ) OR user_id IN (SELECT id FROM users WHERE email LIKE 'demo+%@example.invalid')
    $seed$;
  END IF;
  IF to_regclass('public.barter_matches') IS NOT NULL THEN
    EXECUTE $seed$
      DELETE FROM barter_matches
       WHERE user1_id IN (SELECT id FROM users WHERE email LIKE 'demo+%@example.invalid')
          OR user2_id IN (SELECT id FROM users WHERE email LIKE 'demo+%@example.invalid')
    $seed$;
  END IF;

  -- Clear all pre-launch PULSE activity in foreign-key order. Settings stay,
  -- so a real user's preferences/UPI choice are not lost in the fresh start.
  DELETE FROM pulse_disputes;
  DELETE FROM pulse_reports;
  DELETE FROM pulse_poll_votes;
  DELETE FROM pulse_saves;
  DELETE FROM pulse_post_likes;
  DELETE FROM pulse_post_votes;
  DELETE FROM pulse_comments;
  DELETE FROM pulse_saved_missions;
  DELETE FROM pulse_submissions;
  DELETE FROM pulse_payments;
  DELETE FROM pulse_campaigns;
  DELETE FROM pulse_missions;
  DELETE FROM pulse_posts;
  DELETE FROM pulse_saved_communities;
  DELETE FROM pulse_community_join_requests;
  DELETE FROM pulse_community_members;
  DELETE FROM pulse_communities;
  DELETE FROM pulse_messages;
  DELETE FROM pulse_follows;
  DELETE FROM pulse_subscriptions;
  DELETE FROM pulse_business_team_invites;
  DELETE FROM pulse_business_team;
  DELETE FROM pulse_business_profiles;
  DELETE FROM pulse_uploads;
  DELETE FROM pulse_ledger;
  DELETE FROM pulse_audit_logs;

  IF to_regclass('public.notifications') IS NOT NULL THEN
    EXECUTE 'DELETE FROM notifications WHERE left(type,6)=''PULSE_''';
  END IF;
  IF to_regclass('public.withdrawal_requests') IS NOT NULL THEN
    EXECUTE 'DELETE FROM withdrawal_requests';
  END IF;
  IF to_regclass('public.transactions') IS NOT NULL THEN
    EXECUTE 'DELETE FROM transactions';
  END IF;

  -- Only fabricated demo accounts are removed; every real user stays.
  DELETE FROM users WHERE email LIKE 'demo+%@example.invalid';

  -- Every remaining real user gets an explicit ₹0 wallet.
  UPDATE freelance_wallets
     SET balance=0, bonus_balance=0, total_earned=0, total_spent=0,
         total_withdrawn=0, updated_at=now();
  INSERT INTO freelance_wallets
    (user_id,balance,bonus_balance,total_earned,total_spent,total_withdrawn,updated_at)
  SELECT u.id,0,0,0,0,0,now() FROM users u
   WHERE NOT EXISTS (SELECT 1 FROM freelance_wallets w WHERE w.user_id=u.id);

  INSERT INTO pulse_audit_logs (actor_user_id,action,target_type,target_id,detail)
  VALUES (NULL,'FRESH_START','platform','pulse-fresh-start-2026-12-31',summary);
  INSERT INTO pulse_platform_resets (id,summary)
  VALUES ('pulse-fresh-start-2026-12-31',summary);
END $$;
`;

let ready: Promise<void> | null = null;
function ensureTables(): Promise<void> {
  if (!ready) ready = pool.query(DDL).then(() => undefined).catch((e) => { ready = null; throw e; });
  return ready as Promise<void>;
}
async function guard(res: Response): Promise<boolean> {
  try { await ensureTables(); return true; }
  catch (e) { logger.error({ err: e }, "pulse tables"); res.status(503).json({ success: false, message: "PULSE is warming up, try again" }); return false; }
}
const ok = (res: Response, data: unknown) => res.json({ success: true, data });
const isUuid=(v:unknown)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v??""));
async function postExists(id:unknown){if(!isUuid(id))return false;const r=await pool.query(`SELECT id FROM pulse_posts WHERE id=$1 AND status='ACTIVE'`,[id]);return !!r.rows[0]}

async function notify(userId:string,type:string,title:string,message:string,linkUrl="/"){
  try{
    const cat=notificationCategory(type);
    if(cat!=="other"){
      const pref=await pool.query(`SELECT prefs FROM pulse_settings WHERE user_id=$1`,[userId]);
      if(pref.rows[0] && mergePulseSettings(pref.rows[0].prefs).notifications[cat]===false) return;
    }
    await pool.query(`INSERT INTO notifications (user_id,type,title,message,link_url) VALUES ($1,$2,$3,$4,$5)`,[userId,type,cleanNotificationText(title),cleanNotificationText(message),linkUrl]);
  }catch(e){logger.warn({err:e},"pulse notify");}
}
type Db = { query: (q: string, p?: unknown[]) => Promise<{ rows: any[] }> };
async function ledger(db: Db, e: { userId?: string | null; campaignId?: string | null; missionId?: string | null; submissionId?: string | null; kind: string; amount: number; method?: string | null; reference?: string | null; note?: string | null; metadata?: unknown }) {
  await db.query(`INSERT INTO pulse_ledger (user_id,campaign_id,mission_id,submission_id,kind,amount_inr,method,reference,note,metadata) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [e.userId ?? null, e.campaignId ?? null, e.missionId ?? null, e.submissionId ?? null, e.kind, e.amount, e.method ?? null, e.reference ?? null, e.note ?? null, JSON.stringify(e.metadata ?? {})]);
}
async function audit(db: Db, actorId: string | null, action: string, targetType: string, targetId: string, detail: unknown = {}) {
  try { await db.query(`INSERT INTO pulse_audit_logs (actor_user_id,action,target_type,target_id,detail) VALUES ($1,$2,$3,$4,$5)`, [actorId, action, targetType, targetId, JSON.stringify(detail ?? {})]); }
  catch (e) { logger.warn({ err: e }, "pulse audit"); }
}
/** Admin-configurable PULSE Campaign Service Fee tiers (brand-lime-104).
 *  Stored in pulse_platform_settings; defaults apply until an admin saves
 *  new percentages. The fee is always calculated on the server and
 *  snapshotted on the campaign, so later tier changes never reprice a
 *  paid/published campaign. */
async function campaignFeeTiers(db: Db = pool as unknown as Db): Promise<CampaignFeeTier[]> {
  try {
    const r = await db.query(`SELECT value FROM pulse_platform_settings WHERE key='campaign_fee_tiers'`);
    return normalizeCampaignFeeTiers(r.rows[0]?.value?.tiers) ?? DEFAULT_CAMPAIGN_FEE_TIERS;
  } catch { return DEFAULT_CAMPAIGN_FEE_TIERS; }
}
const feeBreakdown = (pricing: ReturnType<typeof campaignPricing>, isPro: boolean) => ({
  rewardTotal: pricing.rewardTotal, platformFee: pricing.fee, platformFeePct: pricing.pct,
  feeLabel: CAMPAIGN_FEE_LABEL, feeNote: CAMPAIGN_FEE_NOTE, ownerPlan: isPro ? "pro" : "free",
  taxesInr: 0, processingInr: 0, totalPayable: pricing.total,
});
/** Evidence files are private: never hand out the stored path/URL. Clients fetch
 *  /api/pulse/evidence/:submissionId/:index with their auth token instead. */
function sanitizeEvidence(evidence: any, submissionId: string) {
  const ev = (evidence && typeof evidence === "object") ? { ...evidence } : {};
  const files = Array.isArray(ev.files) ? ev.files : [];
  ev.files = files.map((_f: unknown, i: number) => `/api/pulse/evidence/${submissionId}/${i}`);
  ev.fileCount = files.length;
  return ev;
}
const withEvidence = (rows: any[]) => rows.map((r) => ({ ...r, evidence: sanitizeEvidence(r.evidence, r.id ?? r.submission_id) }));

/**
 * GritScore for PULSE. Links the legacy engine instead of inventing a number:
 * if the user has a legacy GritScore card (gritscore_scans, computed by
 * src/gritscore/score.ts) that stored score is the floor. On top, real PULSE
 * activity (pulse-core computeGritScore) plus the legacy completed-barter
 * bonus (barterBonusFor from the same engine, counting barter_matches
 * COMPLETED + reviews received) can raise it. Capped at 900. No hardcoding:
 * a user with no activity and no card scores the 300 base.
 */
async function gritScoreFor(userId: string, db: Db = pool as unknown as Db) {
  const r = await db.query(`SELECT
   (SELECT COUNT(*)::int FROM pulse_submissions WHERE user_id=$1 AND status='APPROVED') approved,
   (SELECT COUNT(*)::int FROM pulse_submissions WHERE user_id=$1 AND status='REJECTED') rejected,
   (SELECT COUNT(*)::int FROM pulse_submissions WHERE user_id=$1 AND status='CANCELLED') cancelled,
   (SELECT COUNT(DISTINCT m.business_user_id)::int FROM pulse_submissions s JOIN pulse_missions m ON m.id=s.mission_id WHERE s.user_id=$1 AND s.status='APPROVED' AND m.business_user_id IS DISTINCT FROM $1::uuid) distinct_businesses,
   (SELECT COUNT(*)::int FROM pulse_submissions WHERE user_id=$1 AND status='APPROVED' AND ((evidence->'files') IS NOT NULL AND jsonb_array_length(evidence->'files')>0 OR NULLIF(evidence->>'link','') IS NOT NULL OR NULLIF(evidence->>'text','') IS NOT NULL OR (evidence->'answers') IS NOT NULL)) approved_with_evidence,
   (SELECT COUNT(*)::int FROM pulse_submissions WHERE user_id=$1 AND status='APPROVED' AND updated_at>now()-interval '180 days') recent_approved,
   (SELECT COUNT(*)::int FROM pulse_submissions WHERE user_id=$1 AND status='APPROVED' AND updated_at<=now()-interval '365 days') stale_approved,
   (SELECT COUNT(*)::int FROM pulse_posts WHERE user_id=$1 AND status='ACTIVE') posts,
   (SELECT COUNT(*)::int FROM pulse_comments WHERE user_id=$1) comments,
   (SELECT COALESCE(SUM(like_count),0)::int FROM pulse_posts WHERE user_id=$1) likes,
   (SELECT COALESCE(SUM(vote_score),0)::int FROM pulse_posts WHERE user_id=$1) votes`, [userId]);
  const pulse = computeGritScore(r.rows[0]);
  // Legacy lookups in parallel (was 2 extra sequential round-trips per call).
  const [scan, b] = await Promise.all([
    db.query(`SELECT score FROM gritscore_scans WHERE user_id=$1 AND score IS NOT NULL ORDER BY updated_at DESC LIMIT 1`, [userId]).catch(() => null),
    db.query(`SELECT
      (SELECT COUNT(*)::int FROM barter_matches WHERE status='COMPLETED' AND (user1_id=$1 OR user2_id=$1)) barters,
      (SELECT COUNT(*)::int FROM reviews WHERE reviewee_id=$1) reviews`, [userId]).catch(() => null),
  ]);
  const legacyScanScore: number | null = scan?.rows[0]?.score ?? null;
  const bartersCompleted = b?.rows[0]?.barters ?? 0, reviewsReceived = b?.rows[0]?.reviews ?? 0;
  const bonus = barterBonusFor(bartersCompleted, reviewsReceived);
  // Strict: a legacy card can lift the PULSE score by at most +100; it can
  // never substitute for verified approved missions on PULSE.
  const score = Math.max(300, Math.min(900, Math.max(pulse.score + bonus, Math.min(legacyScanScore ?? 0, pulse.score + 100))));
  return { score, breakdown: pulse.breakdown, stats: r.rows[0],
    source: legacyScanScore != null && legacyScanScore >= pulse.score + bonus ? "legacy_gritscore_card" : "pulse_activity_plus_legacy_barter",
    legacy: { scanScore: legacyScanScore, bartersCompleted, reviewsReceived, barterBonus: bonus } };
}


// Earn/picks availability: hide own business campaigns, slots-full and
// missions the viewer already took (accepted/in-review/approved). Rejected
// stays visible so the contributor can retry. userParam is a $n placeholder.
const availableMissionSql = (alias: string, userParam: string) =>
  `${alias}.slots_filled<${alias}.slots AND ${alias}.business_user_id IS DISTINCT FROM ${userParam}::uuid AND NOT EXISTS(SELECT 1 FROM pulse_submissions avs WHERE avs.mission_id=${alias}.id AND avs.user_id=${userParam}::uuid AND avs.status<>'REJECTED')`;
const POST_SELECT = `SELECT p.id,p.community_slug AS community,p.kind,p.title,p.body,p.flair,p.media,p.poll,p.like_count AS likes,p.vote_score AS votes,p.created_at,p.updated_at,p.user_id AS author_id,TRIM(CONCAT(u.first_name,' ',u.last_name)) AS author,u.profile_photo AS author_avatar,(SELECT COUNT(*)::int FROM pulse_comments c WHERE c.post_id=p.id) AS comment_count,
COALESCE((SELECT json_agg(x ORDER BY x.created_at) FROM (SELECT c.id,c.content,c.parent_id,c.created_at,c.user_id AS author_id,TRIM(CONCAT(cu.first_name,' ',cu.last_name)) AS author,cu.profile_photo AS author_avatar FROM pulse_comments c JOIN users cu ON cu.id=c.user_id WHERE c.post_id=p.id AND c.parent_id IS NULL ORDER BY c.created_at DESC LIMIT 2) x),'[]'::json) AS top_comments,EXISTS(SELECT 1 FROM pulse_post_likes l WHERE l.post_id=p.id AND l.user_id=$1) AS liked_by_me,EXISTS(SELECT 1 FROM pulse_saves sv WHERE sv.post_id=p.id AND sv.user_id=$1) AS saved_by_me,COALESCE((SELECT v.value FROM pulse_post_votes v WHERE v.post_id=p.id AND v.user_id=$1),0) AS my_vote,(SELECT pv.option_index FROM pulse_poll_votes pv WHERE pv.post_id=p.id AND pv.user_id=$1) AS my_poll_vote FROM pulse_posts p JOIN users u ON u.id=p.user_id`;
async function walletSummary(userId:string){
 const r=await pool.query(`SELECT COALESCE(w.balance,0) balance,COALESCE(w.bonus_balance,0) bonus_balance,
  GREATEST(COALESCE(w.total_earned,0),COALESCE((SELECT SUM(amount_inr) FROM pulse_ledger WHERE user_id=$1 AND kind IN ('MISSION_REWARD','DISPUTE_REFUND')),0)) total_earned,
  COALESCE((SELECT SUM(amount) FROM withdrawal_requests WHERE user_id=$1 AND status='COMPLETED'),0) total_withdrawn,
  COALESCE((SELECT SUM(amount) FROM withdrawal_requests WHERE user_id=$1 AND status IN ('PENDING','PROCESSING')),0) pending_withdrawn,
  (SELECT COUNT(*)::int FROM withdrawal_requests WHERE user_id=$1 AND status='COMPLETED') payouts_completed,
  (SELECT COUNT(*)::int FROM withdrawal_requests WHERE user_id=$1 AND status IN ('PENDING','PROCESSING')) payouts_pending
  FROM (SELECT $1::uuid user_id) x LEFT JOIN freelance_wallets w ON w.user_id=x.user_id`,[userId]);
 const x=r.rows[0]||{};return{balance:Number(x.balance||0),bonusBalance:Number(x.bonus_balance||0),totalEarned:Number(x.total_earned||0),totalWithdrawn:Number(x.total_withdrawn||0),pendingWithdrawn:Number(x.pending_withdrawn||0),payoutsCompleted:Number(x.payouts_completed||0),payoutsPending:Number(x.payouts_pending||0)}}
// Privacy (pulse_settings.prefs.privacy): private profiles are hidden from
// people lists, members-only profiles need a signed-in viewer, and
// showCity/showGritScore=false hides those fields from everyone but self.
const prefsExpr = (alias: string) => `(SELECT ps.prefs FROM pulse_settings ps WHERE ps.user_id=${alias}.id)`;
const visibilityExpr = (alias: string) =>
  `(CASE WHEN ${prefsExpr(alias)}->'privacy'->>'profileVisibility' IN ('public','members','private')
     THEN ${prefsExpr(alias)}->'privacy'->>'profileVisibility'
     WHEN ${prefsExpr(alias)}->>'publicProfile'='false' THEN 'private' ELSE 'public' END)`;
const visiblePeopleSql = (alias: string, viewer: string) =>
  `(${alias}.id=${viewer} OR ${visibilityExpr(alias)}='public' OR (${visibilityExpr(alias)}='members' AND ${viewer} IS NOT NULL))`;
const cityExpr = (alias: string, viewer: string) =>
  `(CASE WHEN ${alias}.id=${viewer} OR COALESCE(${prefsExpr(alias)}->'privacy'->>'showCity','true')<>'false' THEN ${alias}.city ELSE NULL END)`;
const showGritExpr = (alias: string, viewer: string) =>
  `(${alias}.id=${viewer} OR COALESCE(${prefsExpr(alias)}->'privacy'->>'showGritScore','true')<>'false')`;
async function exploreData(userId: string | null, q = "") {
  const like = q ? `%${q.replace(/[\\%_]/g, "\\$&")}%` : null;
  const [trending, communities, missions, stories, peopleRows] = await Promise.all([
    pool.query(`${POST_SELECT} WHERE p.status='ACTIVE' AND ($2::text IS NULL OR p.title ILIKE $2 OR p.body ILIKE $2) AND ($2::text IS NOT NULL OR p.created_at>now()-interval '14 days') ORDER BY (p.like_count*3+p.vote_score*2+(SELECT COUNT(*) FROM pulse_comments c WHERE c.post_id=p.id)*4) DESC, p.created_at DESC LIMIT 20`, [userId, like]),
    pool.query(`SELECT c.id,c.slug,c.name,c.title,c.description,c.category,c.city,c.creator_id,c.avatar_url,c.banner_url,c.created_at,COUNT(DISTINCT m.id)::int AS members,(SELECT COUNT(*)::int FROM pulse_posts p WHERE lower(p.community_slug)=lower(c.slug) AND p.status='ACTIVE') AS posts,EXISTS(SELECT 1 FROM pulse_community_members mm WHERE lower(mm.community_slug)=lower(c.slug) AND mm.user_id=$2) AS joined,EXISTS(SELECT 1 FROM pulse_community_join_requests jr WHERE lower(jr.community_slug)=lower(c.slug) AND jr.user_id=$2 AND jr.status='PENDING') AS requested FROM pulse_communities c LEFT JOIN pulse_community_members m ON lower(m.community_slug)=lower(c.slug) WHERE ($1::text IS NULL OR c.name ILIKE $1 OR c.title ILIKE $1 OR c.description ILIKE $1) GROUP BY c.id ORDER BY members DESC,posts DESC LIMIT 20`, [like, userId]),
    pool.query(`SELECT id,title,description,business_name AS business,reward_inr AS reward,slots,slots_filled,location,category,status,deadline,min_grit_score,campaign_type,type_config,cover_url,created_at FROM pulse_missions WHERE status='OPEN' AND (deadline IS NULL OR deadline>now()) AND ${availableMissionSql('pulse_missions','$2')} AND ($1::text IS NULL OR title ILIKE $1 OR description ILIKE $1 OR business_name ILIKE $1) ORDER BY reward_inr DESC,created_at DESC LIMIT 20`, [like, userId]),
    pool.query(`SELECT * FROM (
      SELECT p.id::text AS id,'POST' AS type,p.title,TRIM(CONCAT(u.first_name,' ',u.last_name)) AS subtitle,p.created_at,'/#post/'||p.id AS link FROM pulse_posts p JOIN users u ON u.id=p.user_id WHERE p.status='ACTIVE'
      UNION ALL SELECT m.id::text,'MISSION',m.title,m.business_name,m.created_at,'/#missions' FROM pulse_missions m WHERE m.status='OPEN' AND ${availableMissionSql('m','$1')}
      UNION ALL SELECT s.id::text,'APPROVED','Mission completed: '||m.title,TRIM(CONCAT(u.first_name,' ',u.last_name)),s.updated_at,'/#missions' FROM pulse_submissions s JOIN pulse_missions m ON m.id=s.mission_id JOIN users u ON u.id=s.user_id WHERE s.status='APPROVED'
    ) a ORDER BY created_at DESC LIMIT 20`, [userId]),
    // Explore > People tab: real contributors ranked by verified activity.
    pool.query(`SELECT u.id,('G&G-' || upper(substr(replace(u.id::text,'-',''),1,8))) AS gg_id,TRIM(CONCAT(u.first_name,' ',u.last_name)) AS name,${cityExpr('u','$1::uuid')} AS city,u.profile_photo AS avatar,u.bio,u.skills_offered,${showGritExpr('u','$1::uuid')} AS show_grit,
      (SELECT COUNT(*)::int FROM pulse_follows f WHERE f.followee_id=u.id AND f.status='ACCEPTED') AS followers,
      EXISTS(SELECT 1 FROM pulse_follows f WHERE f.follower_id=$1 AND f.followee_id=u.id AND f.status='ACCEPTED') AS is_following,
      (SELECT f.status FROM pulse_follows f WHERE f.follower_id=$1 AND f.followee_id=u.id) AS follow_status,
      EXISTS(SELECT 1 FROM pulse_follows f WHERE f.follower_id=u.id AND f.followee_id=$1 AND f.status='ACCEPTED') AS follows_me,
      COUNT(s.id) FILTER (WHERE s.status='APPROVED')::int AS approved, COUNT(s.id) FILTER (WHERE s.status='REJECTED')::int AS rejected,
      COUNT(s.id) FILTER (WHERE s.status='CANCELLED')::int AS cancelled,
      COUNT(DISTINCT sm.business_user_id) FILTER (WHERE s.status='APPROVED' AND sm.business_user_id IS DISTINCT FROM u.id)::int AS distinct_businesses,
      COUNT(s.id) FILTER (WHERE s.status='APPROVED' AND ((s.evidence->'files') IS NOT NULL AND jsonb_array_length(s.evidence->'files')>0 OR NULLIF(s.evidence->>'link','') IS NOT NULL OR NULLIF(s.evidence->>'text','') IS NOT NULL OR (s.evidence->'answers') IS NOT NULL))::int AS approved_with_evidence,
      COUNT(s.id) FILTER (WHERE s.status='APPROVED' AND s.updated_at>now()-interval '180 days')::int AS recent_approved,
      COUNT(s.id) FILTER (WHERE s.status='APPROVED' AND s.updated_at<=now()-interval '365 days')::int AS stale_approved,
      (SELECT COUNT(*)::int FROM pulse_posts p WHERE p.user_id=u.id AND p.status='ACTIVE') AS posts,
      (SELECT COUNT(*)::int FROM pulse_comments c WHERE c.user_id=u.id) AS comments,
      (SELECT COALESCE(SUM(like_count),0)::int FROM pulse_posts p WHERE p.user_id=u.id) AS likes,
      (SELECT COALESCE(SUM(vote_score),0)::int FROM pulse_posts p WHERE p.user_id=u.id) AS votes
      FROM users u LEFT JOIN pulse_submissions s ON s.user_id=u.id LEFT JOIN pulse_missions sm ON sm.id=s.mission_id
      WHERE u.is_active=true AND ($1::uuid IS NULL OR u.id<>$1) AND ${visiblePeopleSql('u','$1::uuid')}
      AND ($2::text IS NULL OR u.first_name ILIKE $2 OR u.last_name ILIKE $2 OR ${cityExpr('u','$1::uuid')} ILIKE $2 OR array_to_string(u.skills_offered,' ') ILIKE $2 OR replace(u.id::text,'-','') ILIKE replace(replace(replace($2,'G&G-',''),'GG-',''),'%','') || '%')
      GROUP BY u.id ORDER BY approved DESC,posts DESC,followers DESC LIMIT 20`, [userId, like]),
  ]);
  const people = dedupePeopleRows(peopleRows.rows.map((x: any) => { const { show_grit, ...rest } = x; return { ...rest, gritScore: show_grit ? computeGritScore(x).score : null }; }));
  return { trendingPosts: trending.rows, posts: trending.rows, people, communities: communities.rows, missions: missions.rows, stories: stories.rows };
}

router.get("/pulse/bootstrap", optionalAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const limit = parseLimit(req.query.limit, 50);
  const cursor = decodeCursor(req.query.cursor);
  const [communities, posts, missions, explore, openCount] = await Promise.all([
    pool.query(`SELECT c.id,c.slug,c.name,c.title,c.description,c.category,c.city,c.creator_id,c.avatar_url,c.banner_url,COUNT(DISTINCT m.id)::int AS members,(SELECT COUNT(*)::int FROM pulse_posts p WHERE lower(p.community_slug)=lower(c.slug) AND p.status='ACTIVE') AS posts,EXISTS(SELECT 1 FROM pulse_community_members mm WHERE lower(mm.community_slug)=lower(c.slug) AND mm.user_id=$1) AS joined,EXISTS(SELECT 1 FROM pulse_community_join_requests jr WHERE lower(jr.community_slug)=lower(c.slug) AND jr.user_id=$1 AND jr.status='PENDING') AS requested FROM pulse_communities c LEFT JOIN pulse_community_members m ON lower(m.community_slug)=lower(c.slug) GROUP BY c.id ORDER BY c.title`,[req.user?.id??null]),
    pool.query(`${POST_SELECT} WHERE p.status='ACTIVE' AND ($2::timestamptz IS NULL OR (p.created_at,p.id)<($2,$3)) ORDER BY p.created_at DESC,p.id DESC LIMIT $4`, [req.user?.id ?? null, cursor?.c ?? null, cursor?.i ?? null, limit + 1]),
    pool.query(`SELECT id,title,description,business_name AS business,reward_inr AS reward,slots,slots_filled,location,category,status,deadline,min_grit_score,campaign_type,type_config,cover_url,created_at FROM pulse_missions WHERE status='OPEN' AND (deadline IS NULL OR deadline>now()) AND ${availableMissionSql('pulse_missions','$1')} ORDER BY created_at DESC LIMIT 50`, [req.user?.id ?? null]),
    exploreData(req.user?.id ?? null),
    pool.query(`SELECT COUNT(*)::int AS open_missions FROM pulse_missions WHERE status='OPEN' AND (deadline IS NULL OR deadline>now()) AND ${availableMissionSql('pulse_missions','$1')}`, [req.user?.id ?? null]),
  ]);
  const hasMore = posts.rows.length > limit;
  const page = hasMore ? posts.rows.slice(0, limit) : posts.rows;
  const last = page[page.length - 1];
  let me: unknown = null;
  if (req.user) {
    const [w, joined, gs, unread, saved, following, followerRows, savedMissions, savedCommunities, hubRequests] = await Promise.all([
      walletSummary(req.user.id),
      pool.query(`SELECT community_slug FROM pulse_community_members WHERE user_id=$1`, [req.user.id]),
      gritScoreFor(req.user.id),
      pool.query(`SELECT (SELECT COUNT(*)::int FROM pulse_messages WHERE recipient_id=$1 AND read_at IS NULL) AS messages,(SELECT COUNT(*)::int FROM notifications WHERE user_id=$1 AND is_read=false) AS notifications`, [req.user.id]),
      pool.query(`SELECT post_id FROM pulse_saves WHERE user_id=$1`, [req.user.id]),
      pool.query(`SELECT followee_id,status FROM pulse_follows WHERE follower_id=$1`, [req.user.id]),
      pool.query(`SELECT follower_id FROM pulse_follows WHERE followee_id=$1 AND status='ACCEPTED'`, [req.user.id]),
      pool.query(`SELECT mission_id FROM pulse_saved_missions WHERE user_id=$1`, [req.user.id]),
      pool.query(`SELECT community_slug FROM pulse_saved_communities WHERE user_id=$1`, [req.user.id]),
      pool.query(`SELECT community_slug FROM pulse_community_join_requests WHERE user_id=$1 AND status='PENDING'`, [req.user.id]),
    ]);
    me = { id: req.user.id, name: `${req.user.firstName} ${req.user.lastName}`.trim(), email: req.user.email, role: req.user.role, city: normalizeCity(req.user.city), avatar: req.user.profilePhoto, balance: w.balance,totalEarned:w.totalEarned,wallet:w, gritScore: gs, joined: joined.rows.map((r: any) => r.community_slug),
      unreadMessages: unread.rows[0].messages, unreadNotifications: unread.rows[0].notifications,
      savedPostIds: saved.rows.map((r: any) => r.post_id), followingIds: following.rows.filter((r: any) => r.status === 'ACCEPTED').map((r: any) => r.followee_id),
      requestedIds: following.rows.filter((r: any) => r.status === 'PENDING').map((r: any) => r.followee_id), followerIds: followerRows.rows.map((r: any) => r.follower_id),
      savedMissionIds: savedMissions.rows.map((r: any) => r.mission_id), savedCommunitySlugs: savedCommunities.rows.map((r: any) => r.community_slug), requestedHubs: hubRequests.rows.map((r: any) => r.community_slug) };
  }
  const meAny = me as any;
  ok(res, { communities: communities.rows, posts: page, missions: missions.rows, me, explore, stories: explore.stories,
    stats: { openMissions: openCount.rows[0].open_missions, communitiesJoined: meAny ? meAny.joined.length : null,
      totalEarnings: meAny ? Number(meAny.totalEarned) : null, gritScore: meAny ? meAny.gritScore.score : null },
    postsHasMore: hasMore, postsNextCursor: hasMore && last ? encodeCursor(new Date(last.created_at).toISOString(), last.id) : null });
});

// Home screen: stat cards + feed + mission picks + suggested communities.
router.get("/pulse/home", optionalAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const userId = req.user?.id ?? null;
  const [feed, picks, suggested, counts] = await Promise.all([
    pool.query(`${POST_SELECT} WHERE p.status='ACTIVE' ORDER BY p.created_at DESC,p.id DESC LIMIT 20`, [userId]),
    pool.query(`SELECT id,title,description,business_name AS business,reward_inr AS reward,slots,slots_filled,location,category,status,deadline,min_grit_score,campaign_type,type_config,cover_url,created_at FROM pulse_missions WHERE status='OPEN' AND (deadline IS NULL OR deadline>now()) AND ${availableMissionSql('pulse_missions','$1')} ORDER BY reward_inr DESC,created_at DESC LIMIT 20`, [userId]),
    pool.query(`SELECT c.id,c.slug,c.name,c.title,c.description,c.category,c.city,c.avatar_url,c.banner_url,COUNT(DISTINCT m.id)::int AS members,
      EXISTS(SELECT 1 FROM pulse_community_members mm WHERE lower(mm.community_slug)=lower(c.slug) AND mm.user_id=$1) AS joined,
      EXISTS(SELECT 1 FROM pulse_community_join_requests jr WHERE lower(jr.community_slug)=lower(c.slug) AND jr.user_id=$1 AND jr.status='PENDING') AS requested
      FROM pulse_communities c LEFT JOIN pulse_community_members m ON lower(m.community_slug)=lower(c.slug) GROUP BY c.id
      ORDER BY joined ASC,members DESC LIMIT 6`, [userId]),
    pool.query(`SELECT (SELECT COUNT(*)::int FROM pulse_missions WHERE status='OPEN' AND (deadline IS NULL OR deadline>now()) AND ${availableMissionSql('pulse_missions','$1')}) AS open_missions,
      (SELECT COUNT(*)::int FROM pulse_community_members WHERE user_id=$1) AS communities_joined`, [userId]),
  ]);
  let missionPicks = picks.rows, me: unknown = null;
  if (req.user) {
    const [u, w, gs] = await Promise.all([
      pool.query(`SELECT skills_offered FROM users WHERE id=$1`, [req.user.id]),
      walletSummary(req.user.id),
      gritScoreFor(req.user.id),
    ]);
    const skills: string[] = u.rows[0]?.skills_offered ?? [];
    missionPicks = picks.rows.map((m: any) => ({ ...m, matchScore: missionMatchScore(skills, m) }))
      .sort((a: any, b: any) => b.matchScore - a.matchScore || b.reward - a.reward).slice(0, 5);
    me = { id: req.user.id, name: `${req.user.firstName} ${req.user.lastName}`.trim(), city: normalizeCity(req.user.city), avatar: req.user.profilePhoto,
      balance: w.balance, totalEarnings: w.totalEarned, wallet: w, gritScore: gs };
  } else missionPicks = picks.rows.slice(0, 5);
  ok(res, { stats: { openMissions: counts.rows[0].open_missions,
      communitiesJoined: req.user ? counts.rows[0].communities_joined : null,
      totalEarnings: (me as any)?.totalEarnings ?? null, gritScore: (me as any)?.gritScore?.score ?? null },
    feed: feed.rows, missionPicks, suggestedCommunities: suggested.rows, me });
});

router.post("/pulse/posts", authenticate, async (req: Request, res: Response) => {
  const err = validatePostInput(req.body ?? {}) || validateMediaInput(req.body?.media) || validatePollInput(req.body?.poll);
  if (err) return res.status(400).json({ success: false, message: err });
  if (!(await guard(res))) return;
  const comm=await pool.query(`SELECT slug,creator_id FROM pulse_communities WHERE lower(slug)=lower($1)`,[req.body.community]);
  if(!comm.rows[0]) return res.status(404).json({ success: false, message: "Hub not found" });
  if (!(await isHubMember(comm.rows[0], req.user!)))
    return res.status(403).json({ success: false, code: "HUB_MEMBERSHIP_REQUIRED",
      message: "You need to be an accepted member of this hub to post. Send a join request and wait for the hub owner to accept." });
  const r = await pool.query(
    `INSERT INTO pulse_posts (community_slug,user_id,kind,title,body,flair,media,poll) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,community_slug AS community,kind,title,body,flair,media,poll,created_at`,
    [comm.rows[0].slug, req.user!.id, req.body.poll ? "POLL" : req.body.kind === "QUESTION" ? "QUESTION" : "POST", String(req.body.title).trim(), String(req.body.body ?? ""), req.body.flair ?? null, JSON.stringify(normalizeMedia(req.body.media)), req.body.poll ? JSON.stringify(normalizePoll(req.body.poll)) : null],
  );
  ok(res, r.rows[0]);
});

router.post("/pulse/posts/:id/vote", authenticate, async (req: Request, res: Response) => {
  const value = Number(req.body?.value);
  if (![1, -1, 0].includes(value)) return res.status(400).json({ success: false, message: "Vote must be 1, -1 or 0" });
  if (!(await guard(res))) return;
  if(!(await postExists(req.params.id))) return res.status(404).json({ success: false, message: "Post not found" });
  const own=await pool.query(`SELECT user_id FROM pulse_posts WHERE id=$1`,[req.params.id]);
  if(own.rows[0]?.user_id===req.user!.id) return res.status(403).json({ success: false, message: "You cannot vote on your own post" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const old = await client.query(`SELECT value FROM pulse_post_votes WHERE post_id=$1 AND user_id=$2`, [req.params.id, req.user!.id]);
    const delta = value - (old.rows[0]?.value ?? 0);
    if (value === 0) await client.query(`DELETE FROM pulse_post_votes WHERE post_id=$1 AND user_id=$2`, [req.params.id, req.user!.id]);
    else await client.query(`INSERT INTO pulse_post_votes (post_id,user_id,value) VALUES ($1,$2,$3) ON CONFLICT (post_id,user_id) DO UPDATE SET value=$3`, [req.params.id, req.user!.id, value]);
    const r = await client.query(`UPDATE pulse_posts SET vote_score=vote_score+$2 WHERE id=$1 RETURNING vote_score AS votes`, [req.params.id, delta]);
    await client.query("COMMIT");
    if (!r.rows[0]) return res.status(404).json({ success: false, message: "Post not found" });
    ok(res, r.rows[0]);
  } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
});

router.post("/pulse/posts/:id/like", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  if(!(await postExists(req.params.id))) return res.status(404).json({ success: false, message: "Post not found" });
  const own=await pool.query(`SELECT user_id FROM pulse_posts WHERE id=$1`,[req.params.id]);
  if(own.rows[0]?.user_id===req.user!.id) return res.status(403).json({ success: false, message: "You cannot like your own post" });
  const ins = await pool.query(`INSERT INTO pulse_post_likes (post_id,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING id`, [req.params.id, req.user!.id]);
  const delta = ins.rows.length ? 1 : -1;
  if (!ins.rows.length) await pool.query(`DELETE FROM pulse_post_likes WHERE post_id=$1 AND user_id=$2`, [req.params.id, req.user!.id]);
  const r = await pool.query(`UPDATE pulse_posts SET like_count=GREATEST(0,like_count+$2) WHERE id=$1 RETURNING like_count AS likes`, [req.params.id, delta]);
  if (!r.rows[0]) return res.status(404).json({ success: false, message: "Post not found" });
  ok(res, { ...r.rows[0], liked: delta === 1 });
});

router.get("/pulse/posts/:id/comments", optionalAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  if(!(await postExists(req.params.id))) return res.status(404).json({ success: false, message: "Post not found" });
  const limit = parseLimit(req.query.limit, 100); const offset = Math.max(0, Math.floor(Number(req.query.offset)) || 0);
  const r = await pool.query(`SELECT c.id,c.content,c.parent_id,c.created_at,c.user_id AS author_id,TRIM(CONCAT(u.first_name,' ',u.last_name)) AS author,u.profile_photo AS author_avatar,(SELECT COUNT(*)::int FROM pulse_comment_likes l WHERE l.comment_id=c.id) AS likes,EXISTS(SELECT 1 FROM pulse_comment_likes l WHERE l.comment_id=c.id AND l.user_id=$4) AS liked_by_me,COUNT(*) OVER()::int AS total FROM pulse_comments c JOIN users u ON u.id=c.user_id WHERE c.post_id=$1 ORDER BY c.created_at LIMIT $2 OFFSET $3`, [req.params.id, limit, offset, req.user?.id ?? null]);
  const total = r.rows[0]?.total ?? 0;
  ok(res, r.rows.map(({ total: _t, ...row }: any) => row));
  void total;
});
router.post("/pulse/posts/:id/comments", authenticate, async (req: Request, res: Response) => {
  const content = String(req.body?.content ?? "").trim();
  if (!content || content.length > 2000) return res.status(400).json({ success: false, message: "Comment is required" });
  if (!(await guard(res))) return;
  const postRow=await pool.query(`SELECT p.community_slug,c.creator_id FROM pulse_posts p LEFT JOIN pulse_communities c ON c.slug=p.community_slug WHERE p.id=$1 AND p.status='ACTIVE'`,[req.params.id]);
  if(!postRow.rows[0]) return res.status(404).json({ success: false, message: "Post not found" });
  if (!(await isHubMember({ slug: postRow.rows[0].community_slug, creator_id: postRow.rows[0].creator_id }, req.user!)))
    return res.status(403).json({ success: false, code: "HUB_MEMBERSHIP_REQUIRED",
      message: "You need to be an accepted member of this hub to comment. Send a join request and wait for the hub owner to accept." });
  let parentId: string|null=null;
  if(req.body?.parentId){ if(!isUuid(req.body.parentId)) return res.status(400).json({success:false,message:"Invalid parent comment"}); const par=await pool.query(`SELECT id FROM pulse_comments WHERE id=$1 AND post_id=$2`,[req.body.parentId,req.params.id]); if(!par.rows[0]) return res.status(404).json({success:false,message:"Parent comment not found"}); parentId=req.body.parentId; }
  const r = await pool.query(`INSERT INTO pulse_comments (post_id,user_id,content,parent_id) VALUES ($1,$2,$3,$4) RETURNING id,content,parent_id,created_at,user_id AS author_id`, [req.params.id, req.user!.id, content, parentId]);
  ok(res, { ...r.rows[0], author: `${req.user!.firstName} ${req.user!.lastName}`.trim(), author_avatar: req.user!.profilePhoto ?? null });
});

router.post("/pulse/comments/:id/like", authenticate, async (req: Request, res: Response) => {
  if (!isUuid(req.params.id)) return res.status(404).json({ success: false, message: "Comment not found" });
  if (!(await guard(res))) return;
  const c=await pool.query(`SELECT id FROM pulse_comments WHERE id=$1`,[req.params.id]);
  if(!c.rows[0]) return res.status(404).json({ success: false, message: "Comment not found" });
  const ins=await pool.query(`INSERT INTO pulse_comment_likes (comment_id,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING id`,[req.params.id,req.user!.id]);
  if(!ins.rows.length) await pool.query(`DELETE FROM pulse_comment_likes WHERE comment_id=$1 AND user_id=$2`,[req.params.id,req.user!.id]);
  const n=await pool.query(`SELECT COUNT(*)::int AS likes FROM pulse_comment_likes WHERE comment_id=$1`,[req.params.id]);
  ok(res,{likes:n.rows[0].likes,liked:ins.rows.length>0});
});
// ---- Hub join requests: Join = request, owner/admin accept panna dhaan member ----
export function nextHubJoinAction(isMember: boolean, requestStatus: string | null, isOwnerOrAdmin: boolean):
  "LEAVE" | "CANCEL" | "REQUEST" | "JOIN" {
  if (isMember) return "LEAVE";
  if (isOwnerOrAdmin) return "JOIN";
  if (requestStatus === "PENDING") return "CANCEL";
  return "REQUEST";
}
async function isHubMember(comm: { slug: string; creator_id?: string | null }, user: { id: string; role?: string }): Promise<boolean> {
  if (comm.creator_id === user.id || user.role === "ADMIN") return true;
  const r = await pool.query(`SELECT 1 FROM pulse_community_members WHERE lower(community_slug)=lower($1) AND user_id=$2`, [comm.slug, user.id]);
  return !!r.rows[0];
}
async function hubMembersCount(slug: string): Promise<number> {
  const r = await pool.query(`SELECT COUNT(*)::int AS n FROM pulse_community_members WHERE lower(community_slug)=lower($1)`, [slug]);
  return r.rows[0].n;
}
router.post("/pulse/communities/:slug/join", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const comm = (await pool.query(`SELECT slug,title,creator_id FROM pulse_communities WHERE lower(slug)=lower($1)`, [req.params.slug])).rows[0];
  if (!comm) return res.status(404).json({ success: false, message: "Hub not found" });
  const slug = comm.slug as string;
  const member = await pool.query(`SELECT 1 FROM pulse_community_members WHERE lower(community_slug)=lower($1) AND user_id=$2`, [slug, req.user!.id]);
  const existing = await pool.query(`SELECT status FROM pulse_community_join_requests WHERE community_slug=$1 AND user_id=$2`, [slug, req.user!.id]);
  const action = nextHubJoinAction(!!member.rows[0], existing.rows[0]?.status ?? null,
    comm.creator_id === req.user!.id || req.user!.role === "ADMIN");
  if (action === "LEAVE") {
    await pool.query(`DELETE FROM pulse_community_members WHERE community_slug=$1 AND user_id=$2`, [slug, req.user!.id]);
    return ok(res, { slug, joined: false, requested: false, status: null, action: "left", members: await hubMembersCount(slug) });
  }
  if (action === "JOIN") {
    await pool.query(`INSERT INTO pulse_community_members (community_slug,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [slug, req.user!.id]);
    await pool.query(`DELETE FROM pulse_community_join_requests WHERE community_slug=$1 AND user_id=$2`, [slug, req.user!.id]);
    return ok(res, { slug, joined: true, requested: false, status: "MEMBER", action: "joined", members: await hubMembersCount(slug) });
  }
  if (action === "CANCEL") {
    await pool.query(`DELETE FROM pulse_community_join_requests WHERE community_slug=$1 AND user_id=$2 AND status='PENDING'`, [slug, req.user!.id]);
    return ok(res, { slug, joined: false, requested: false, status: null, action: "cancelled", members: await hubMembersCount(slug) });
  }
  await pool.query(
    `INSERT INTO pulse_community_join_requests (community_slug,user_id,status,requested_at,responded_at,responded_by)
     VALUES ($1,$2,'PENDING',now(),NULL,NULL)
     ON CONFLICT (community_slug,user_id) DO UPDATE SET status='PENDING',requested_at=now(),responded_at=NULL,responded_by=NULL`,
    [slug, req.user!.id]);
  const link = `/#hub/${slug}/${req.user!.id}`;
  const title = "Hub join request";
  const message = `${req.user!.firstName} wants to join h/${slug}. Accept to let them post in the hub.`;
  if (comm.creator_id && comm.creator_id !== req.user!.id) {
    await notify(comm.creator_id, "PULSE_HUB_JOIN_REQUEST", title, message, link);
  } else if (!comm.creator_id) {
    const admins = await pool.query(`SELECT id FROM users WHERE role='ADMIN' AND is_active=true LIMIT 10`);
    for (const a of admins.rows) if (a.id !== req.user!.id)
      await notify(a.id, "PULSE_HUB_JOIN_REQUEST", title, message, link);
  }
  ok(res, { slug, joined: false, requested: true, status: "PENDING", action: "requested", members: await hubMembersCount(slug) });
});
const HUB_REQUEST_COLS = `jr.id,jr.community_slug AS slug,c.title AS hub_title,jr.status,jr.requested_at,
  u.id AS user_id,TRIM(CONCAT(u.first_name,' ',u.last_name)) AS name,u.profile_photo AS avatar,u.city,u.bio`;
router.get("/pulse/me/hub-join-requests", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const isAdmin = req.user!.role === "ADMIN";
  const [incoming, outgoing] = await Promise.all([
    pool.query(`SELECT ${HUB_REQUEST_COLS} FROM pulse_community_join_requests jr
      JOIN pulse_communities c ON c.slug=jr.community_slug JOIN users u ON u.id=jr.user_id
      WHERE jr.status='PENDING' AND u.is_active=true AND ($2::boolean OR c.creator_id=$1 OR c.creator_id IS NULL AND $2::boolean)
      ORDER BY jr.requested_at DESC LIMIT 100`, [req.user!.id, isAdmin]),
    pool.query(`SELECT jr.id,jr.community_slug AS slug,c.title AS hub_title,jr.status,jr.requested_at
      FROM pulse_community_join_requests jr JOIN pulse_communities c ON c.slug=jr.community_slug
      WHERE jr.user_id=$1 AND jr.status='PENDING' ORDER BY jr.requested_at DESC LIMIT 100`, [req.user!.id]),
  ]);
  ok(res, { incoming: incoming.rows, outgoing: outgoing.rows });
});
router.get("/pulse/communities/:id/join-requests", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const c = await findCommunity(String(req.params.id));
  if (!c) return res.status(404).json({ success: false, message: "Hub not found" });
  if (c.creator_id !== req.user!.id && req.user!.role !== "ADMIN")
    return res.status(403).json({ success: false, message: "Only the hub owner or an admin can see join requests" });
  const r = await pool.query(`SELECT ${HUB_REQUEST_COLS} FROM pulse_community_join_requests jr
    JOIN pulse_communities c ON c.slug=jr.community_slug JOIN users u ON u.id=jr.user_id
    WHERE jr.community_slug=$1 AND jr.status='PENDING' AND u.is_active=true
    ORDER BY jr.requested_at DESC LIMIT 100`, [c.slug]);
  ok(res, r.rows);
});
router.post("/pulse/communities/:slug/join-requests/:userId/respond", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  if (!isUuid(req.params.userId)) return res.status(404).json({ success: false, message: "User not found" });
  const c = await findCommunity(String(req.params.slug));
  if (!c) return res.status(404).json({ success: false, message: "Hub not found" });
  if (c.creator_id !== req.user!.id && req.user!.role !== "ADMIN")
    return res.status(403).json({ success: false, message: "Only the hub owner or an admin can accept join requests" });
  const accept = req.body?.accept === true;
  const client = await pool.connect();
  let claimed: any = null;
  try {
    await client.query("BEGIN");
    const upd = await client.query(
      `UPDATE pulse_community_join_requests SET status=$3,responded_at=now(),responded_by=$4
       WHERE community_slug=$1 AND user_id=$2 AND status='PENDING' RETURNING id`,
      [c.slug, req.params.userId, accept ? "ACCEPTED" : "REJECTED", req.user!.id]);
    claimed = upd.rows[0] ?? null;
    if (claimed && accept)
      await client.query(`INSERT INTO pulse_community_members (community_slug,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
        [c.slug, req.params.userId]);
    await client.query(claimed ? "COMMIT" : "ROLLBACK");
  } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
  if (!claimed) return res.status(404).json({ success: false, message: "No pending join request from this user for this hub" });
  await notify(String(req.params.userId),
    accept ? "PULSE_HUB_JOIN_ACCEPTED" : "PULSE_HUB_JOIN_REJECTED",
    accept ? "Hub request accepted" : "Hub request declined",
    accept ? `You are now a member of h/${c.slug}. You can post in the hub.`
           : `Your request to join h/${c.slug} was declined by the hub owner.`,
    `/#communities`);
  await pool.query(`UPDATE notifications SET is_read=true WHERE user_id=$1 AND type='PULSE_HUB_JOIN_REQUEST' AND link_url=$2`,
    [req.user!.id, `/#hub/${c.slug}/${req.params.userId}`]).catch(() => undefined);
  const unread = await pool.query(`SELECT COUNT(*)::int AS n FROM notifications WHERE user_id=$1 AND is_read=false`, [req.user!.id]);
  ok(res, { slug: c.slug, userId: req.params.userId, accepted: accept, status: accept ? "ACCEPTED" : "REJECTED",
    members: await hubMembersCount(c.slug), unreadNotifications: unread.rows[0].n });
});

router.post("/pulse/campaigns", authenticate, async (req: Request, res: Response) => {
  // Create-campaign modal sends reward + total budget instead of slots.
  const derivedSlots = deriveSlots(req.body?.reward, req.body?.slots, req.body?.budget ?? req.body?.totalBudget);
  if (derivedSlots === null) return res.status(400).json({ success: false, message: "Budget must cover at least one reward slot" });
  req.body = { ...req.body, slots: derivedSlots };
  if (req.body.description && String(req.body.description).length > 5000) return res.status(400).json({ success: false, message: "Description is too long" });
  const err = validateMissionInput(req.body ?? {});
  if (err) return res.status(400).json({ success: false, message: err });
  if (!(await guard(res))) return;
  const business = String(req.body.business ?? req.body.brandName ?? `${req.user!.firstName} ${req.user!.lastName}`).trim().slice(0,120);
  if (business.length < 2) return res.status(400).json({ success: false, message: "Business name is required" });
  const minGrit = Math.floor(Number(req.body.minGritScore ?? 0));
  if (!Number.isInteger(minGrit) || minGrit < 0 || minGrit > 900) return res.status(400).json({ success: false, message: "minGritScore must be 0-900" });
  const deadline = req.body.deadline ? new Date(req.body.deadline) : null;
  if (deadline && (Number.isNaN(deadline.getTime()) || deadline <= new Date())) return res.status(400).json({ success: false, message: "Deadline must be in the future" });
  if (!isValidCoverUrl(req.body.coverUrl ?? req.body.cover_url))
    return res.status(400).json({ success: false, message: "Cover image must be an uploaded image" });
  const coverUrl = normalizeCoverUrl(req.body.coverUrl ?? req.body.cover_url);
  const campaignType = normalizeCampaignType(req.body.type ?? req.body.campaignType);
  const plan = await businessPlan(req.user!.id);
  const typeCfg = normalizeCampaignConfig(campaignType, req.body.typeConfig ?? req.body, { isPro: plan.isPro });
  if (typeCfg.error) return res.status(400).json({ success: false, message: typeCfg.error,
    ...(typeCfg.code ? { code: typeCfg.code } : {}) });
  if (usesAdvancedTargeting(req.body) && !plan.isPro)
    return planRequired(res, "Advanced audience targeting (target audience / minimum GritScore)");
  const client = await pool.connect();
  try {
  await client.query("BEGIN");
  // Business profile: auto-create a PENDING one on first campaign so the
  // existing flow keeps working, but a brand name owned by someone else blocks.
  let profile = (await client.query(`SELECT id,brand_name,verification_status FROM pulse_business_profiles WHERE owner_user_id=$1`, [req.user!.id])).rows[0];
  {
    const taken = await client.query(`SELECT id FROM pulse_business_profiles WHERE brand_name_lower=$1 AND owner_user_id<>$2`, [business.toLowerCase(), req.user!.id]);
    if (taken.rows[0]) { await client.query("ROLLBACK"); return res.status(409).json({ success: false, message: "That brand name is already registered by another business", code: "BRAND_NAME_TAKEN" }); }
  }
  if (!profile) {
    profile = (await client.query(`INSERT INTO pulse_business_profiles (owner_user_id,brand_name,brand_name_lower) VALUES ($1,$2,$3) RETURNING id,brand_name,verification_status`, [req.user!.id, business, business.toLowerCase()])).rows[0];
  }
  const m = await client.query(
    `INSERT INTO pulse_missions (business_user_id,business_name,title,description,category,reward_inr,slots,location,deadline,min_grit_score,campaign_type,type_config,cover_url,status,payment_status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'PENDING_PAYMENT','UNPAID') RETURNING id,title,reward_inr AS reward,slots,status,deadline,min_grit_score,campaign_type,type_config,cover_url`,
    [req.user!.id, business, String(req.body.title).trim(), String(req.body.description ?? ""), String(req.body.category ?? "research").trim().toLowerCase().replace(/\s+/g, "-").slice(0, 60) || "research", Number(req.body.reward), Number(req.body.slots ?? 1),
     campaignType === "Field (On-site)" ? `${(typeCfg.config as any).placeName}, ${(typeCfg.config as any).area}` : String(req.body.location ?? "Online").trim().slice(0, 120) || "Online",
     deadline, minGrit, campaignType, JSON.stringify(typeCfg.config), coverUrl],
  );
  const pricing = campaignPricing(req.body.reward, req.body.slots ?? 1, plan.isPro, await campaignFeeTiers(client as unknown as Db));
  const budget = pricing.total;
  const feeTotal = pricing.fee;
  const c=await client.query(`INSERT INTO pulse_campaigns (business_user_id,mission_id,name,budget_inr,status,payment_status,business_profile_id,platform_fee_pct,platform_fee_inr,platform_fee_plan) VALUES ($1,$2,$3,$4,'PENDING_PAYMENT','UNPAID',$5,$6,$7,$8) RETURNING id`, [req.user!.id, m.rows[0].id, String(req.body.title).trim(), budget, profile.id, pricing.pct, feeTotal, plan.isPro ? "pro" : "free"]);
  await client.query("COMMIT");
  ok(res, { ...m.rows[0], campaignId:c.rows[0].id, budget, ...feeBreakdown(pricing, plan.isPro), contributorReceives:Number(req.body.reward), slots:Number(req.body.slots), paymentRequired:true, businessProfile:{id:profile.id,brandName:profile.brand_name,verificationStatus:profile.verification_status}, razorpayConfigured:!!(process.env.RAZORPAY_KEY_ID&&process.env.RAZORPAY_KEY_SECRET) && !razorpayKeyBlocked(process.env.RAZORPAY_KEY_ID, process.env.NODE_ENV) });
  } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
});

router.post("/pulse/missions/:id/accept", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const m = await client.query(`SELECT slots,slots_filled,status,business_user_id,deadline,min_grit_score FROM pulse_missions WHERE id=$1 FOR UPDATE`, [req.params.id]);
    if (!m.rows[0] || m.rows[0].status !== "OPEN") { await client.query("ROLLBACK"); return res.status(404).json({ success: false, message: "Mission not open" }); }
    if (m.rows[0].business_user_id === req.user!.id) { await client.query("ROLLBACK"); return res.status(403).json({ success: false, message: "You cannot accept your own mission" }); }
    if (await teamRoleForBusiness(req.user!.id, m.rows[0].business_user_id, client as unknown as Db)) { await client.query("ROLLBACK"); return res.status(403).json({ success: false, message: "Business team members cannot accept their own business missions" }); }
    if (m.rows[0].deadline && new Date(m.rows[0].deadline) <= new Date()) { await client.query("ROLLBACK"); return res.status(409).json({ success: false, message: "Mission deadline has passed" }); }
    const existing = await client.query(`SELECT id,status FROM pulse_submissions WHERE mission_id=$1 AND user_id=$2`, [req.params.id, req.user!.id]);
    if (existing.rows[0] && !["REJECTED","CANCELLED"].includes(existing.rows[0].status)) { await client.query("COMMIT"); return ok(res, existing.rows[0]); }
    if (m.rows[0].slots_filled >= m.rows[0].slots) { await client.query("ROLLBACK"); return res.status(409).json({ success: false, message: "Mission slots full" }); }
    if (Number(m.rows[0].min_grit_score) > 0) {
      const gs = await gritScoreFor(req.user!.id, client as unknown as Db);
      if (gs.score < Number(m.rows[0].min_grit_score)) { await client.query("ROLLBACK"); return res.status(403).json({ success: false, message: `This mission needs a GritScore of ${m.rows[0].min_grit_score}. Yours is ${gs.score}.`, code: "GRITSCORE_TOO_LOW", gritScore: gs.score, minGritScore: Number(m.rows[0].min_grit_score) }); }
    }
    const s = existing.rows[0]
      ? await client.query(`UPDATE pulse_submissions SET status='ACCEPTED',evidence='{}',review_note=NULL,updated_at=now() WHERE id=$1 RETURNING id,status`, [existing.rows[0].id])
      : await client.query(`INSERT INTO pulse_submissions (mission_id,user_id) VALUES ($1,$2) RETURNING id,status`, [req.params.id, req.user!.id]);
    await client.query(`UPDATE pulse_missions SET slots_filled=slots_filled+1 WHERE id=$1`, [req.params.id]);
    await client.query("COMMIT");
    ok(res, s.rows[0]);
  } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
});

router.post("/pulse/missions/:id/submit", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const mission = await pool.query(`SELECT campaign_type,type_config,status,deadline FROM pulse_missions WHERE id=$1`, [req.params.id]);
  if (!mission.rows[0]) return res.status(404).json({ success: false, message: "Mission not found" });
  if (mission.rows[0].status !== "OPEN") return res.status(409).json({ success: false, message: "Mission is closed" });
  if (mission.rows[0].deadline && new Date(mission.rows[0].deadline) <= new Date())
    return res.status(409).json({ success: false, message: "Mission deadline has passed" });
  const files = Array.isArray(req.body?.files) ? req.body.files.filter((f: unknown) => evidenceFileAllowed(f)).slice(0, 10) : [];
  // Private evidence refs must be uploads owned by the submitter; guessing
  // another user's pulse-private id must not attach their evidence.
  const privateIds = files.map((f: string) => /^pulse-private:([0-9a-f-]{36})$/i.exec(f)?.[1]).filter(Boolean) as string[];
  if (privateIds.length) {
    const owned = await pool.query(`SELECT COUNT(*)::int AS n FROM pulse_uploads WHERE id=ANY($1::uuid[]) AND user_id=$2 AND purpose='evidence'`,
      [[...new Set(privateIds)], req.user!.id]);
    if (owned.rows[0].n !== new Set(privateIds).size)
      return res.status(403).json({ success: false, message: "Evidence files must be your own uploads" });
  }
  const checked = validateSubmissionEvidence(normalizeCampaignType(mission.rows[0].campaign_type),
    mission.rows[0].type_config ?? {}, req.body ?? {}, files);
  if (checked.error) return res.status(400).json({ success: false, message: checked.error });
  const client = await pool.connect();
  let submitted: any = null;
  try {
    await client.query("BEGIN");
    const m = await client.query(`SELECT status,deadline,slots,slots_filled FROM pulse_missions WHERE id=$1 FOR UPDATE`, [req.params.id]);
    if (!m.rows[0] || m.rows[0].status !== "OPEN" || (m.rows[0].deadline && new Date(m.rows[0].deadline) <= new Date())) {
      await client.query("ROLLBACK"); return res.status(409).json({ success: false, message: "Mission is closed" });
    }
    const sub = await client.query(`SELECT id,status FROM pulse_submissions WHERE mission_id=$1 AND user_id=$2 FOR UPDATE`,
      [req.params.id, req.user!.id]);
    if (!sub.rows[0] || !["ACCEPTED", "REJECTED"].includes(sub.rows[0].status)) {
      await client.query("ROLLBACK"); return res.status(409).json({ success: false, message: "Mission is not open for evidence submission" });
    }
    if (sub.rows[0].status === "REJECTED") {
      // Rejection freed the slot; resubmitting must claim one again.
      if (Number(m.rows[0].slots_filled) >= Number(m.rows[0].slots)) {
        await client.query("ROLLBACK"); return res.status(409).json({ success: false, message: "Mission slots full" });
      }
      await client.query(`UPDATE pulse_missions SET slots_filled=slots_filled+1 WHERE id=$1`, [req.params.id]);
    }
    const r = await client.query(
      `UPDATE pulse_submissions SET status='IN_REVIEW',evidence=$3,updated_at=now() WHERE id=$1 AND user_id=$2 RETURNING id,status`,
      [sub.rows[0].id, req.user!.id, JSON.stringify(checked.evidence)]);
    submitted = r.rows[0];
    await client.query("COMMIT");
  } catch (e) { try { await client.query("ROLLBACK"); } catch { /* committed */ } throw e; } finally { client.release(); }
  const r = { rows: submitted ? [submitted] : [] };
  const biz=await pool.query(`SELECT business_user_id,title FROM pulse_missions WHERE id=$1`,[req.params.id]);
  if(biz.rows[0]?.business_user_id) await notify(biz.rows[0].business_user_id,"PULSE_SUBMISSION","New mission submission",`Evidence submitted for ${biz.rows[0].title}`,"/#business");
  ok(res, r.rows[0]);
});

router.post("/pulse/submissions/:id/review", authenticate, async (req: Request, res: Response) => {
  const approve = req.body?.approve === true;
  if (!(await guard(res))) return;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const s = await client.query(`SELECT s.user_id,s.status,s.evidence,m.reward_inr,m.escrow_inr,m.slots,m.business_user_id,m.id AS mission_id,m.title,m.campaign_type,m.status AS mission_status,(SELECT c.id FROM pulse_campaigns c WHERE c.mission_id=m.id ORDER BY c.created_at DESC LIMIT 1) AS campaign_id,(SELECT c.platform_fee_pct FROM pulse_campaigns c WHERE c.mission_id=m.id ORDER BY c.created_at DESC LIMIT 1) AS platform_fee_pct,(SELECT c.platform_fee_plan FROM pulse_campaigns c WHERE c.mission_id=m.id ORDER BY c.created_at DESC LIMIT 1) AS platform_fee_plan FROM pulse_submissions s JOIN pulse_missions m ON m.id=s.mission_id WHERE s.id=$1 FOR UPDATE OF s,m`, [req.params.id]);
    if (!s.rows[0]) { await client.query("ROLLBACK"); return res.status(404).json({ success: false, message: "Submission not found" }); }
    if (s.rows[0].status !== "IN_REVIEW") { await client.query("ROLLBACK"); return res.status(409).json({ success: false, message: "Only submissions in review can be reviewed" }); }
    const reviewerRole = req.user!.role === "ADMIN" ? "ADMIN"
      : await teamRoleForBusiness(req.user!.id, s.rows[0].business_user_id, client as unknown as Db);
    if (!["OWNER", "REVIEWER", "ADMIN"].includes(reviewerRole ?? "")) { await client.query("ROLLBACK"); return res.status(403).json({ success: false, message: "Only the business owner, a reviewer or an admin can review" }); }
    if (s.rows[0].user_id === req.user!.id) { await client.query("ROLLBACK"); return res.status(403).json({ success: false, message: "You cannot review your own submission" }); }
    if (approve) { const cerr = validateApprovalChecklist(normalizeCampaignType(s.rows[0].campaign_type), req.body?.checklist);
      if (cerr) { await client.query("ROLLBACK"); return res.status(400).json({ success: false, message: cerr }); } }
    const feePctSnapshot = s.rows[0].platform_fee_pct == null ? null : Number(s.rows[0].platform_fee_pct);
    const feePerApprovalAmt = feePctSnapshot == null ? 0 : feePerApproval(s.rows[0].reward_inr, feePctSnapshot);
    if (approve && Number(s.rows[0].escrow_inr) < Number(s.rows[0].reward_inr) + feePerApprovalAmt) { await client.query("ROLLBACK"); return res.status(402).json({ success: false, message: "Campaign escrow is not funded. Business payment is required before approval." }); }
    await client.query(`UPDATE pulse_submissions SET status=$2,review_note=$3,evidence=evidence || $4::jsonb,updated_at=now() WHERE id=$1`,
      [req.params.id, approve ? "APPROVED" : "REJECTED", req.body?.note ?? null,
       JSON.stringify(approve ? { approvalChecklist: req.body.checklist } : {})]);
    if (!approve) await client.query(`UPDATE pulse_missions SET slots_filled=GREATEST(0,slots_filled-1) WHERE id=$1`,[s.rows[0].mission_id]);
    // Rejecting after the campaign closed: close kept this reward reserved
    // in escrow for the in-review submission, so refund it to the business
    // wallet now or it stays stuck in escrow forever.
    let escrowRefunded = 0;
    if (!approve && s.rows[0].mission_status === "CLOSED" && s.rows[0].business_user_id) {
      escrowRefunded = Math.min(Math.max(0, Number(s.rows[0].escrow_inr ?? 0)), Number(s.rows[0].reward_inr ?? 0) + feePerApprovalAmt);
      if (escrowRefunded > 0) {
        await client.query(`UPDATE pulse_missions SET escrow_inr=GREATEST(0,escrow_inr-$2) WHERE id=$1`, [s.rows[0].mission_id, escrowRefunded]);
        await client.query(`INSERT INTO freelance_wallets (user_id,balance) VALUES ($1,$2)
          ON CONFLICT (user_id) DO UPDATE SET balance=freelance_wallets.balance+$2,updated_at=now()`, [s.rows[0].business_user_id, escrowRefunded]);
        if (s.rows[0].campaign_id)
          await client.query(`UPDATE pulse_campaigns SET refunded_inr=COALESCE(refunded_inr,0)+$2 WHERE id=$1`, [s.rows[0].campaign_id, escrowRefunded]);
        await ledger(client as unknown as Db, { userId: s.rows[0].business_user_id, campaignId: s.rows[0].campaign_id ?? null,
          missionId: s.rows[0].mission_id, submissionId: String(req.params.id), kind: "CAMPAIGN_CLOSE_REFUND",
          amount: escrowRefunded, method: "wallet",
          note: `Reserved escrow refunded to wallet: submission rejected after campaign closed (${s.rows[0].title})` });
      }
    }
    // PULSE Campaign Service Fee was charged ON TOP to the campaign owner
    // at funding (tiered by reward budget + owner plan, snapshotted pct on
    // the campaign). Contributor receives the FULL reward; fee releases too.
    // Legacy campaigns without a snapshot release reward only (fee 0).
    let payout = { pct: 0, fee: 0, net: 0, total: 0 };
    if (approve) {
      payout = { pct: feePctSnapshot ?? 0, fee: feePerApprovalAmt, net: Number(s.rows[0].reward_inr), total: Number(s.rows[0].reward_inr) + feePerApprovalAmt };
      await client.query(`UPDATE pulse_missions SET escrow_inr=escrow_inr-$2 WHERE id=$1`,[s.rows[0].mission_id,payout.total]);
      await client.query(`INSERT INTO freelance_wallets (user_id,balance,total_earned) VALUES ($1,$2,$2) ON CONFLICT (user_id) DO UPDATE SET balance=freelance_wallets.balance+$2,total_earned=freelance_wallets.total_earned+$2,updated_at=now()`, [s.rows[0].user_id, payout.net]);
      await ledger(client as unknown as Db, { userId: s.rows[0].user_id, missionId: s.rows[0].mission_id, submissionId: String(req.params.id), kind: "MISSION_REWARD", amount: payout.net, method: "escrow",
        note: `Full reward ₹${payout.net} for ${s.rows[0].title} (owner paid ${payout.pct}% PULSE Campaign Service Fee ₹${payout.fee} on top)`,
        metadata: { grossInr: Number(s.rows[0].reward_inr), platformFeeInr: payout.fee, platformFeePct: payout.pct, netInr: payout.net, feeBasis: "owner_on_top", ownerFeePct: payout.pct, feeLabel: CAMPAIGN_FEE_LABEL, ownerPlan: s.rows[0].platform_fee_plan ?? null } });
      await ledger(client as unknown as Db, { userId: null, missionId: s.rows[0].mission_id, submissionId: String(req.params.id), kind: "PLATFORM_FEE", amount: payout.fee, method: "escrow",
        note: `${payout.pct}% PULSE Campaign Service Fee paid on top by campaign owner on ₹${s.rows[0].reward_inr} reward for ${s.rows[0].title}`,
        metadata: { grossInr: Number(s.rows[0].reward_inr), platformFeeInr: payout.fee, platformFeePct: payout.pct, netInr: payout.net, feeBasis: "owner_on_top", ownerFeePct: payout.pct, feeLabel: CAMPAIGN_FEE_LABEL, ownerPlan: s.rows[0].platform_fee_plan ?? null, businessUserId: s.rows[0].business_user_id, contributorUserId: s.rows[0].user_id } });
      await ledger(client as unknown as Db, { userId: s.rows[0].business_user_id, missionId: s.rows[0].mission_id, submissionId: String(req.params.id), kind: "ESCROW_RELEASE", amount: -payout.total, method: "escrow",
        note: `Escrow released for ${s.rows[0].title}: contributor full reward ₹${payout.net}  + owner PULSE Campaign Service Fee ₹${payout.fee}`,
        metadata: { grossInr: Number(s.rows[0].reward_inr), platformFeeInr: payout.fee, platformFeePct: payout.pct, netInr: payout.net, feeBasis: "owner_on_top", ownerFeePct: payout.pct, feeLabel: CAMPAIGN_FEE_LABEL, ownerPlan: s.rows[0].platform_fee_plan ?? null } });
    }
    let campaignCompleted=false;
    if (approve && Number(s.rows[0].slots||0)>0) {
      const ac=await client.query(`SELECT COUNT(*)::int AS n FROM pulse_submissions WHERE mission_id=$1 AND status='APPROVED'`,[s.rows[0].mission_id]);
      if (Number(ac.rows[0].n)>=Number(s.rows[0].slots)) {
        campaignCompleted=true;
        await client.query(`UPDATE pulse_missions SET status='CLOSED' WHERE id=$1 AND status='OPEN'`,[s.rows[0].mission_id]);
        if (s.rows[0].campaign_id)
          await client.query(`UPDATE pulse_campaigns SET status='COMPLETED',closed_at=COALESCE(closed_at,now()) WHERE id=$1 AND status='ACTIVE'`,[s.rows[0].campaign_id]);
      }
    }
    await client.query("COMMIT");
    await notify(s.rows[0].user_id,approve?"PULSE_APPROVED":"PULSE_REJECTED",approve?"Mission approved":"Mission needs correction",approve?`₹${payout.net} full reward credited to your wallet for ${s.rows[0].title}`:`Your submission for ${s.rows[0].title} was not approved`,"/#wallet");
    ok(res, { status: approve ? "APPROVED" : "REJECTED", credited: approve ? payout.net : 0, escrowRefunded,
      gross: approve ? Number(s.rows[0].reward_inr) : 0, platformFee: approve ? payout.fee : 0, platformFeePct: approve ? payout.pct : 0, feeBasis: "owner_on_top", escrowReleased: approve ? payout.total : 0, campaignCompleted });
  } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
});

router.post("/pulse/wallet/withdraw", authenticate, async (req: Request, res: Response) => {
  const amount = parseWithdrawAmount(req.body?.amount);
  const upi = String(req.body?.upiId ?? "").trim();
  const idem = normalizeIdempotencyKey(req.body?.idempotencyKey);
  if (amount === null) return res.status(400).json({ success: false, message: "Enter a whole rupee amount (minimum ₹100)" });
  if (!isValidUpiId(upi)) return res.status(400).json({ success: false, message: "Valid UPI id is required" });
  if (!(await guard(res))) return;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Lock the user row so a KYC revocation cannot race past this check,
    // and the wallet row so withdraw/campaign-pay/plan debits serialise:
    // money requested for withdrawal is debited here, immediately, so it
    // can never also fund a campaign (no double spend).
    const kyc = await client.query(`SELECT kyc_verified FROM users WHERE id=$1 FOR UPDATE`, [req.user!.id]);
    if (!kyc.rows[0]?.kyc_verified) { await client.query("ROLLBACK"); return res.status(403).json({ success: false, message: "Complete KYC verification before withdrawing" }); }
    const w = await client.query(`SELECT id,balance,bonus_balance FROM freelance_wallets WHERE user_id=$1 FOR UPDATE`, [req.user!.id]);
    if (idem) {
      const dup = await client.query(`SELECT id,status FROM withdrawal_requests WHERE user_id=$1 AND idempotency_key=$2`, [req.user!.id, idem]);
      if (dup.rows[0]) { await client.query("COMMIT"); return ok(res, { ...dup.rows[0], duplicate: true, reflectNote: WITHDRAWAL_REFLECT_NOTE }); }
    }
    if (!w.rows[0] || Number(w.rows[0].balance) - Number(w.rows[0].bonus_balance||0) < amount) { await client.query("ROLLBACK"); return res.status(400).json({ success: false, message: "Insufficient balance" }); }
    const debit = await client.query(`UPDATE freelance_wallets SET balance=balance-$2,total_withdrawn=total_withdrawn+$2,updated_at=now() WHERE id=$1 AND balance-COALESCE(bonus_balance,0)>=$2`, [w.rows[0].id, amount]);
    if (!debit.rowCount) { await client.query("ROLLBACK"); return res.status(400).json({ success: false, message: "Insufficient balance" }); }
    const r = await client.query(`INSERT INTO withdrawal_requests (wallet_id,user_id,amount,upi_id,status,idempotency_key) VALUES ($1,$2,$3,$4,'PENDING',$5) RETURNING id,status`, [w.rows[0].id, req.user!.id, amount, upi, idem]);
    await ledger(client as unknown as Db, { userId: req.user!.id, kind: "WITHDRAWAL", amount: -amount, method: "upi", reference: r.rows[0].id, note: "Withdrawal requested. " + WITHDRAWAL_REFLECT_NOTE });
    await client.query("COMMIT");
    if (req.user!.email) void sendWithdrawalEmail(req.user!.email, { status: "requested", amount, upiId: upi }).catch(() => {});
    ok(res, { ...r.rows[0], reflectNote: WITHDRAWAL_REFLECT_NOTE });
  } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
});

router.get("/pulse/search", optionalAuth, async (req: Request, res: Response) => {
  const q = String(req.query.q ?? "").trim();
  const type = String(req.query.type ?? "all").toLowerCase();
  if (!(SEARCH_TYPES as readonly string[]).includes(type)) return res.status(400).json({ success: false, message: `type must be one of ${SEARCH_TYPES.join(", ")}` });
  if (q.length < 2) return ok(res, { posts: [], communities: [], missions: [], users: [], people: [] });
  if (!(await guard(res))) return;
  const like = `%${q.replace(/[\\%_]/g,"\\$&")}%`;
  const limit = parseLimit(req.query.limit, 20);
  const want = (t: string) => type === "all" || type === t;
  const [posts, communities, missions, users] = await Promise.all([
    want("posts") ? pool.query(`SELECT id,title,body,community_slug AS community,kind,like_count AS likes,created_at FROM pulse_posts WHERE status='ACTIVE' AND (title ILIKE $1 OR body ILIKE $1) ORDER BY created_at DESC LIMIT $2`, [like, limit]) : Promise.resolve({ rows: [] }),
    want("communities") ? pool.query(`SELECT c.id,c.slug,c.name,c.title,c.description,c.category,c.city,c.avatar_url,c.banner_url,COUNT(DISTINCT m.id)::int AS members,EXISTS(SELECT 1 FROM pulse_community_members mm WHERE lower(mm.community_slug)=lower(c.slug) AND mm.user_id=$3) AS joined,EXISTS(SELECT 1 FROM pulse_community_join_requests jr WHERE lower(jr.community_slug)=lower(c.slug) AND jr.user_id=$3 AND jr.status='PENDING') AS requested FROM pulse_communities c LEFT JOIN pulse_community_members m ON lower(m.community_slug)=lower(c.slug) WHERE c.name ILIKE $1 OR c.title ILIKE $1 OR c.description ILIKE $1 OR c.category ILIKE $1 OR c.city ILIKE $1 GROUP BY c.id ORDER BY members DESC LIMIT $2`, [like, limit, req.user?.id ?? null]) : Promise.resolve({ rows: [] }),
    want("missions") ? pool.query(`SELECT id,title,description,business_name AS business,reward_inr AS reward,location,category,slots,slots_filled,deadline,campaign_type,type_config,cover_url FROM pulse_missions WHERE status='OPEN' AND (deadline IS NULL OR deadline>now()) AND ${availableMissionSql('pulse_missions','$3')} AND (title ILIKE $1 OR description ILIKE $1 OR business_name ILIKE $1 OR category ILIKE $1 OR location ILIKE $1) ORDER BY reward_inr DESC LIMIT $2`, [like, limit, req.user?.id ?? null]) : Promise.resolve({ rows: [] }),
    want("people") ? pool.query(`SELECT u.id,('G&G-' || upper(substr(replace(u.id::text,'-',''),1,8))) AS gg_id,TRIM(CONCAT(u.first_name,' ',u.last_name)) AS name,${cityExpr('u','$4::uuid')} AS city,u.profile_photo AS avatar,u.skills_offered FROM users u WHERE u.is_active=true AND ($4::uuid IS NULL OR u.id<>$4) AND ${visiblePeopleSql('u','$4::uuid')} AND (u.first_name ILIKE $1 OR u.last_name ILIKE $1 OR ${cityExpr('u','$4::uuid')} ILIKE $1 OR array_to_string(u.skills_offered,' ') ILIKE $1 OR replace(u.id::text,'-','') ILIKE $3) LIMIT $2`, [like, limit, ggIdSearchTerm(q).replace(/[%_]/g,'') + '%', req.user?.id ?? null]) : Promise.resolve({ rows: [] }),
  ]);
  const peopleRows = dedupePeopleRows(users.rows); ok(res, { posts: posts.rows, communities: communities.rows, missions: missions.rows, users: peopleRows, people: peopleRows });
});

// ---- Profile, settings, GritScore, wallet ----
router.get("/pulse/me", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  // ?lite=1 = profile screen: user + score + counts only. The full payload
  // (wallet, withdrawals, 50-row ledger, settings) made Profile wait on data
  // it never renders. Everything runs in parallel (was 3 sequential awaits).
  const lite = req.query.lite === "1" || req.query.lite === "true";
  const empty = Promise.resolve({ rows: [] as any[] });
  const [u,w,set,gs,wd,pending,unread,ledgerRows] = await Promise.all([
    pool.query(`SELECT id,('G&G-' || upper(substr(replace(id::text,'-',''),1,8))) AS gg_id,email,first_name,last_name,profile_photo,profile_photo AS avatar_url,profile_photo AS avatar,bio,city,skills_offered,skills_needed,role,created_at,
      (SELECT COUNT(*)::int FROM pulse_follows WHERE followee_id=users.id AND status='ACCEPTED') AS followers_count,
      (SELECT COUNT(*)::int FROM pulse_follows WHERE follower_id=users.id AND status='ACCEPTED') AS following_count,
      (SELECT COUNT(*)::int FROM pulse_posts WHERE user_id=users.id AND status='ACTIVE') AS posts_count
      FROM users WHERE id=$1`,[req.user!.id]),
    walletSummary(req.user!.id),
    lite ? empty : pool.query(`SELECT prefs FROM pulse_settings WHERE user_id=$1`,[req.user!.id]),
    gritScoreFor(req.user!.id),
    lite ? empty : pool.query(`SELECT id,amount,upi_id,status,created_at FROM withdrawal_requests WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20`,[req.user!.id]),
    lite ? Promise.resolve({rows:[{amt:0}]}) : pool.query(`SELECT COALESCE(SUM(m.reward_inr),0)::int AS amt FROM pulse_submissions s JOIN pulse_missions m ON m.id=s.mission_id WHERE s.user_id=$1 AND s.status='IN_REVIEW'`,[req.user!.id]),
    pool.query(`SELECT (SELECT COUNT(*)::int FROM pulse_messages WHERE recipient_id=$1 AND read_at IS NULL) AS messages,(SELECT COUNT(*)::int FROM notifications WHERE user_id=$1 AND is_read=false) AS notifications`,[req.user!.id]),
    lite ? empty : pool.query(`SELECT id,kind,amount_inr,method,reference,note,campaign_id,mission_id,created_at FROM pulse_ledger WHERE user_id=$1 ORDER BY created_at DESC LIMIT 50`,[req.user!.id]),
  ]);
  ok(res,{unreadMessages:unread.rows[0].messages,unreadNotifications:unread.rows[0].notifications,ledger:ledgerRows.rows,user:u.rows[0],wallet:{...w,pendingReview:pending.rows[0].amt,withdrawals:wd.rows},settings:mergePulseSettings(set.rows[0]?.prefs),gritScore:gs});
});
router.put("/pulse/me/profile", authenticate, async (req: Request, res: Response) => {
  const b=req.body??{};
  const cleanSkills=(v:unknown,label:string):string[]|string|null=>{
    if(v===undefined)return null;
    if(!Array.isArray(v)||v.length>20||v.some((x)=>typeof x!=="string"||!x.trim()||x.length>60))return `${label} must be up to 20 short strings`;
    return [...new Set(v.map((x:string)=>x.trim()))];
  };
  const skillsOffered=cleanSkills(b.skillsOffered??b.skills,"skillsOffered");
  const skillsNeeded=cleanSkills(b.skillsNeeded,"skillsNeeded");
  if(typeof skillsOffered==="string")return res.status(400).json({success:false,message:skillsOffered});
  if(typeof skillsNeeded==="string")return res.status(400).json({success:false,message:skillsNeeded});
  if(b.firstName!==undefined&&String(b.firstName).trim().length<1)return res.status(400).json({success:false,message:"First name is required"});
  if (!(await guard(res))) return;
  const cityProvided=b.city!==undefined;
  const r=await pool.query(`UPDATE users SET first_name=COALESCE($2,first_name),last_name=COALESCE($3,last_name),bio=COALESCE($4,bio),city=CASE WHEN $9 THEN $5 ELSE city END,skills_offered=COALESCE($6,skills_offered),skills_needed=COALESCE($7,skills_needed),tagline=COALESCE($8,tagline),updated_at=now() WHERE id=$1 RETURNING id,first_name,last_name,bio,city,skills_offered,skills_needed,tagline,profile_photo AS avatar`,
   [req.user!.id,b.firstName?String(b.firstName).trim().slice(0,100):null,b.lastName!=null?String(b.lastName).trim().slice(0,100):null,b.bio!=null?String(b.bio).slice(0,500):null,cityProvided?normalizeCity(b.city):null,skillsOffered,skillsNeeded,b.tagline!=null?String(b.tagline).slice(0,150):null,cityProvided]);
  invalidateUserCache(req.user!.id);
  ok(res,r.rows[0]);
});
router.get("/pulse/me/settings", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const r=await pool.query(`SELECT prefs FROM pulse_settings WHERE user_id=$1`,[req.user!.id]);
  ok(res,mergePulseSettings(r.rows[0]?.prefs));
});
router.put("/pulse/me/settings", authenticate, async (req: Request, res: Response) => {
  const err=validatePulseSettings(req.body??{});
  if(err)return res.status(400).json({success:false,message:err});
  if (!(await guard(res))) return;
  const cur=await pool.query(`SELECT prefs FROM pulse_settings WHERE user_id=$1`,[req.user!.id]);
  const prefs=mergePulseSettings(cur.rows[0]?.prefs,req.body??{});
  await pool.query(`INSERT INTO pulse_settings (user_id,prefs) VALUES ($1,$2) ON CONFLICT (user_id) DO UPDATE SET prefs=$2,updated_at=now()`,[req.user!.id,JSON.stringify(prefs)]);
  ok(res,prefs);
});
router.get("/pulse/leaderboard", optionalAuth, async (req: Request, res: Response) => {
  const period=String(req.query.period??"overall").toLowerCase();
  const scope=String(req.query.scope??(req.query.city?"city":"overall")).toLowerCase();
  if(!(LEADERBOARD_PERIODS as readonly string[]).includes(period))return res.status(400).json({success:false,message:"period must be overall or month"});
  if(!(LEADERBOARD_SCOPES as readonly string[]).includes(scope))return res.status(400).json({success:false,message:"scope must be overall, city or friends"});
  if(scope==="friends"&&!req.user)return res.status(401).json({success:false,message:"Sign in to see the friends leaderboard"});
  if(scope==="city"&&!req.user&&!req.query.city)return res.status(401).json({success:false,message:"Sign in to see your city leaderboard"});
  if (!(await guard(res))) return;
  const city=normalizeCity(req.query.city??(scope==="city"?req.user?.city:null));
  // No city on the profile is an honest empty state, not an error.
  if(scope==="city"&&!city)return ok(res,{items:[],city:null,cityMissing:true});
  // "This month": activity since the 1st; likes/votes count current totals on
  // posts created this month. Overall: all-time. Score = pulse-core formula.
  const since=period==="month"?"date_trunc('month',now())":"'-infinity'::timestamptz";
  const r=await pool.query(`SELECT u.id,('G&G-' || upper(substr(replace(u.id::text,'-',''),1,8))) AS gg_id,TRIM(CONCAT(u.first_name,' ',u.last_name)) AS name,${cityExpr('u','$3::uuid')} AS city,u.profile_photo AS avatar,u.profile_photo AS avatar_url,
    COUNT(s.id) FILTER (WHERE s.status='APPROVED' AND s.updated_at>=${since})::int AS approved,
    COUNT(s.id) FILTER (WHERE s.status='REJECTED' AND s.updated_at>=${since})::int AS rejected,
    COUNT(s.id) FILTER (WHERE s.status='CANCELLED' AND s.updated_at>=${since})::int AS cancelled,
    COUNT(DISTINCT sm.business_user_id) FILTER (WHERE s.status='APPROVED' AND s.updated_at>=${since} AND sm.business_user_id IS DISTINCT FROM u.id)::int AS distinct_businesses,
    COUNT(s.id) FILTER (WHERE s.status='APPROVED' AND s.updated_at>=${since} AND ((s.evidence->'files') IS NOT NULL AND jsonb_array_length(s.evidence->'files')>0 OR NULLIF(s.evidence->>'link','') IS NOT NULL OR NULLIF(s.evidence->>'text','') IS NOT NULL OR (s.evidence->'answers') IS NOT NULL))::int AS approved_with_evidence,
    COUNT(s.id) FILTER (WHERE s.status='APPROVED' AND s.updated_at>=${since} AND s.updated_at>now()-interval '180 days')::int AS recent_approved,
    COUNT(s.id) FILTER (WHERE s.status='APPROVED' AND s.updated_at>=${since} AND s.updated_at<=now()-interval '365 days')::int AS stale_approved,
    (SELECT COUNT(*)::int FROM pulse_comments c WHERE c.user_id=u.id AND c.created_at>=${since}) AS comments,
    (SELECT COALESCE(SUM(like_count),0)::int FROM pulse_posts p WHERE p.user_id=u.id AND p.created_at>=${since}) AS likes,
    (SELECT COALESCE(SUM(vote_score),0)::int FROM pulse_posts p WHERE p.user_id=u.id AND p.created_at>=${since}) AS votes,
    (SELECT COUNT(*)::int FROM pulse_posts p WHERE p.user_id=u.id AND p.status='ACTIVE' AND p.created_at>=${since}) AS posts,
    (SELECT COUNT(*)::int FROM pulse_follows f WHERE f.followee_id=u.id AND f.status='ACCEPTED') AS followers,
    EXISTS(SELECT 1 FROM pulse_follows f WHERE f.follower_id=$3 AND f.followee_id=u.id AND f.status='ACCEPTED') AS is_following,
    (SELECT f.status FROM pulse_follows f WHERE f.follower_id=$3 AND f.followee_id=u.id) AS follow_status,
    EXISTS(SELECT 1 FROM pulse_follows f WHERE f.follower_id=u.id AND f.followee_id=$3 AND f.status='ACCEPTED') AS follows_me
    FROM users u LEFT JOIN pulse_submissions s ON s.user_id=u.id LEFT JOIN pulse_missions sm ON sm.id=s.mission_id WHERE u.is_active=true
    AND ${visiblePeopleSql('u','$3::uuid')} AND ${showGritExpr('u','$3::uuid')}
    AND ($1::text IS NULL OR lower(trim(regexp_replace(COALESCE(${cityExpr('u','$3::uuid')},''),'\\s+',' ','g')))=lower($1))
    AND ($2::uuid IS NULL OR u.id=$2 OR EXISTS(SELECT 1 FROM pulse_follows f WHERE f.follower_id=$2 AND f.followee_id=u.id AND f.status='ACCEPTED'))
    GROUP BY u.id,u.first_name,u.last_name,u.city,u.profile_photo`,
    [scope==="city"?city:null, scope==="friends"?req.user!.id:null, req.user?.id ?? null]);
  const rows=dedupePeopleRows(r.rows.map((x:any)=>({...x,gritScore:computeGritScore(x).score,is_me:req.user?x.id===req.user.id:false}))
    .sort((a:any,b:any)=>b.gritScore-a.gritScore||b.approved-a.approved||b.posts-a.posts))
    .map((x:any,i:number)=>({...x,rank:i+1}));
  const page=rows.slice(0,parseLimit(req.query.limit,50));
  if(scope==="city")return ok(res,{items:page,city,cityMissing:false});
  ok(res,page);
});

// ---- Notifications ----
router.get("/pulse/notifications", authenticate, async (req: Request, res: Response) => {
  const filter=String(req.query.filter??req.query.category??"all").toLowerCase();
  if(!(NOTIFICATION_FILTERS as readonly string[]).includes(filter))return res.status(400).json({success:false,message:`filter must be one of ${NOTIFICATION_FILTERS.join(", ")}`});
  if (!(await guard(res))) return;
  const limit=parseLimit(req.query.limit,50);const offset=Math.max(0,Math.floor(Number(req.query.offset))||0);
  const r=await pool.query(`SELECT id,type,title,message,link_url,is_read,created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 500`,[req.user!.id]);
  const mapped=await Promise.all(r.rows.map(async (n:any)=>{
    const base={...cleanNotificationRow(n),link:n.link_url,target:n.link_url,category:notificationCategory(n.type)};
    if(n.type==="PULSE_HUB_JOIN_REQUEST"){
      const m=String(n.link_url||"").match(/hub\/([a-z0-9-]+)\/([0-9a-f-]{36})/i);
      const hubSlug=m?.[1] ?? null, actorId=m?.[2] ?? null;
      let pending=false;
      if(hubSlug&&actorId){const jr=await pool.query(`SELECT 1 FROM pulse_community_join_requests WHERE community_slug=$1 AND user_id=$2 AND status='PENDING'`,[hubSlug,actorId]);pending=jr.rows.length>0;}
      return {...base,actor_id:actorId,hub_slug:hubSlug,request_pending:pending};
    }
    if(n.type==="PULSE_FOLLOW_REQUEST"){
      const actorId=String(n.link_url||"").match(/user\/([0-9a-f-]{36})/i)?.[1] ?? null;
      let pending=false;
      if(actorId){const fr=await pool.query(`SELECT 1 FROM pulse_follows WHERE follower_id=$1 AND followee_id=$2 AND status='PENDING'`,[actorId,req.user!.id]);pending=fr.rows.length>0;}
      return {...base,actor_id:actorId,request_pending:pending};
    }
    return base;
  }));
  const rows=mapped.filter((n:any)=>filter==="all"||(filter==="unread"?!n.is_read:n.category===filter));
  ok(res,rows.slice(offset,offset+limit));
});
router.post("/pulse/notifications/read", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  // Empty/invalid ids must never fall through to mark-all: only an explicit
  // all:true marks everything read.
  const ids=Array.isArray(req.body?.ids)?req.body.ids.filter((x:unknown)=>isUuid(x)).slice(0,100):null;
  if(ids&&ids.length)await pool.query(`UPDATE notifications SET is_read=true WHERE user_id=$1 AND id=ANY($2::uuid[])`,[req.user!.id,ids]);
  else if(req.body?.id&&isUuid(req.body.id))await pool.query(`UPDATE notifications SET is_read=true WHERE user_id=$1 AND id=$2`,[req.user!.id,req.body.id]);
  else if(req.body?.all===true)await pool.query(`UPDATE notifications SET is_read=true WHERE user_id=$1`,[req.user!.id]);
  const unread=await pool.query(`SELECT COUNT(*)::int AS n FROM notifications WHERE user_id=$1 AND is_read=false`,[req.user!.id]);
  ok(res,{read:true,unreadNotifications:unread.rows[0].n});
});


// Presence + read receipts privacy: reciprocal. If either side turned a
// setting off, neither side sees it (WhatsApp-style), and raw read_at /
// last_seen values never leave the server in that case.
async function messagePrivacy(userId:string){const r=await pool.query(`SELECT prefs FROM pulse_settings WHERE user_id=$1`,[userId]);return mergePulseSettings(r.rows[0]?.prefs).privacy}
function presenceFields(lastSeenAt:any,visible:boolean){if(!visible||!lastSeenAt)return{online:false,last_seen_at:null,presence_visible:false};const t=new Date(lastSeenAt);return{online:Date.now()-t.getTime()<120000,last_seen_at:t.toISOString(),presence_visible:true}}
// ---- Messages ----
router.post("/pulse/presence", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  await pool.query(`UPDATE users SET last_seen_at=now() WHERE id=$1`,[req.user!.id]);
  ok(res,{online:true,lastSeenAt:new Date().toISOString()});
});
router.get("/pulse/unread", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  pool.query(`UPDATE users SET last_seen_at=now() WHERE id=$1`,[req.user!.id]).catch(()=>{});
  const r = await pool.query(`SELECT
    (SELECT COUNT(*)::int FROM pulse_messages WHERE recipient_id=$1 AND read_at IS NULL) AS messages,
    (SELECT COUNT(*)::int FROM notifications WHERE user_id=$1 AND is_read=false) AS notifications`, [req.user!.id]);
  ok(res, { unreadMessages: r.rows[0].messages, unreadNotifications: r.rows[0].notifications });
});
router.get("/pulse/messages", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const q=String(req.query.q??"").trim();
  const like=q?`%${q.replace(/[\\%_]/g,"\\$&")}%`:null;
  const r=await pool.query(`SELECT * FROM (
    SELECT DISTINCT ON (other_id) m.id,m.body,m.attachment,m.forwarded,m.created_at,m.read_at,m.sender_id,m.recipient_id,
    TRIM(CONCAT(u.first_name,' ',u.last_name)) AS other_name, u.profile_photo AS other_avatar, u.last_seen_at AS other_last_seen_at, (SELECT ps.prefs FROM pulse_settings ps WHERE ps.user_id=u.id) AS other_prefs,
    (SELECT COUNT(*)::int FROM pulse_messages um WHERE um.sender_id=(CASE WHEN m.sender_id=$1 THEN m.recipient_id ELSE m.sender_id END) AND um.recipient_id=$1 AND um.read_at IS NULL) AS unread_count,
    CASE WHEN m.sender_id=$1 THEN m.recipient_id ELSE m.sender_id END AS other_id
    FROM pulse_messages m JOIN users u ON u.id=(CASE WHEN m.sender_id=$1 THEN m.recipient_id ELSE m.sender_id END)
    WHERE m.sender_id=$1 OR m.recipient_id=$1
    ORDER BY other_id,m.created_at DESC
  ) conv WHERE ($2::text IS NULL OR other_name ILIKE $2 OR body ILIKE $2)
  ORDER BY created_at DESC LIMIT $3`,[req.user!.id,like,parseLimit(req.query.limit,100)]);
  const mine=await messagePrivacy(req.user!.id);
  ok(res,r.rows.map((row:any)=>{const other=mergePulseSettings(row.other_prefs).privacy;const {other_prefs,other_last_seen_at,...rest}=row;
    const receipts=mine.showReadReceipts&&other.showReadReceipts;
    return {...rest,read_at:receipts?row.read_at:null,...presenceFields(other_last_seen_at,mine.showOnlineStatus&&other.showOnlineStatus)}}));
});
const MSG_COLS="id,sender_id,recipient_id,body,attachment,reply_to_id,forwarded,read_at,created_at";
async function messageForParticipant(messageId:string,userId:string){
  const r=await pool.query(`SELECT ${MSG_COLS} FROM pulse_messages WHERE id=$1 AND (sender_id=$2 OR recipient_id=$2)`,[messageId,userId]);
  return r.rows[0]??null;
}
async function reactionSummary(messageId:string,userId:string){
  const r=await pool.query(`SELECT reaction,COUNT(*)::int AS count,BOOL_OR(user_id=$2) AS mine FROM pulse_message_reactions WHERE message_id=$1 GROUP BY reaction ORDER BY MIN(created_at)`,[messageId,userId]);
  return r.rows.map((x:any)=>({reaction:x.reaction,count:Number(x.count),mine:!!x.mine}));
}
router.post("/pulse/messages", authenticate, async (req: Request, res: Response) => {
  const to=String(req.body?.recipientId??""); const body=String(req.body?.body??"").trim();
  const attachment=normalizeMessageAttachment(req.body?.attachment);
  if(!isUuid(to)||to===req.user!.id) return res.status(400).json({success:false,message:"Valid recipient is required"});
  const invalid=validateMessageInput(body,req.body?.attachment);
  if(invalid) return res.status(400).json({success:false,message:invalid});
  const replyToId=req.body?.replyToId?String(req.body.replyToId):null;
  if(replyToId&&!isUuid(replyToId)) return res.status(400).json({success:false,message:"Valid replyToId is required"});
  if (!(await guard(res))) return;
  const exists=await pool.query(`SELECT id FROM users WHERE id=$1 AND is_active=true`,[to]);
  if(!exists.rows[0]) return res.status(404).json({success:false,message:"User not found"});
  if(replyToId){
    const parent=await pool.query(`SELECT id FROM pulse_messages WHERE id=$1 AND ((sender_id=$2 AND recipient_id=$3) OR (sender_id=$3 AND recipient_id=$2))`,[replyToId,req.user!.id,to]);
    if(!parent.rows[0]) return res.status(404).json({success:false,message:"Reply message not found in this conversation"});
  }
  const r=await pool.query(`INSERT INTO pulse_messages (sender_id,recipient_id,body,attachment,reply_to_id) VALUES ($1,$2,$3,$4::jsonb,$5) RETURNING ${MSG_COLS}`,
    [req.user!.id,to,body,attachment?JSON.stringify(attachment):null,replyToId]);
  await notify(to,"PULSE_MESSAGE","New PULSE message",`${req.user!.firstName} sent you a message`,"/#messages");
  ok(res,{...r.rows[0],reactions:[]});
});
router.post("/pulse/messages/:id/react", authenticate, async (req: Request, res: Response) => {
  if(!isUuid(req.params.id)) return res.status(404).json({success:false,message:"Message not found"});
  const reaction=req.body?.reaction==null?null:String(req.body.reaction);
  if(reaction!==null&&!isMessageReaction(reaction)) return res.status(400).json({success:false,message:`reaction must be one of ${MESSAGE_REACTIONS.join(", ")}`});
  if (!(await guard(res))) return;
  const msg=await messageForParticipant(String(req.params.id),req.user!.id);
  if(!msg) return res.status(404).json({success:false,message:"Message not found"});
  const cur=await pool.query(`SELECT reaction FROM pulse_message_reactions WHERE message_id=$1 AND user_id=$2`,[msg.id,req.user!.id]);
  // Tap same reaction again (or send null) removes it; a different one replaces.
  if(reaction===null||cur.rows[0]?.reaction===reaction)
    await pool.query(`DELETE FROM pulse_message_reactions WHERE message_id=$1 AND user_id=$2`,[msg.id,req.user!.id]);
  else
    await pool.query(`INSERT INTO pulse_message_reactions (message_id,user_id,reaction) VALUES ($1,$2,$3) ON CONFLICT (message_id,user_id) DO UPDATE SET reaction=EXCLUDED.reaction,created_at=now()`,[msg.id,req.user!.id,reaction]);
  ok(res,{messageId:msg.id,reactions:await reactionSummary(msg.id,req.user!.id)});
});
router.post("/pulse/messages/:id/forward", authenticate, async (req: Request, res: Response) => {
  if(!isUuid(req.params.id)) return res.status(404).json({success:false,message:"Message not found"});
  const raw:unknown[]=Array.isArray(req.body?.recipientIds)?req.body.recipientIds:[req.body?.recipientId];
  const recipients:string[]=[...new Set(raw.map((x:unknown)=>String(x??"")).filter(Boolean))];
  if(!recipients.length||recipients.length>10||recipients.some((id:string)=>!isUuid(id)||id===req.user!.id))
    return res.status(400).json({success:false,message:"Choose 1-10 valid recipients to forward to"});
  if (!(await guard(res))) return;
  const msg=await messageForParticipant(String(req.params.id),req.user!.id);
  if(!msg) return res.status(404).json({success:false,message:"Message not found"});
  const users=await pool.query(`SELECT id FROM users WHERE id=ANY($1::uuid[]) AND is_active=true`,[recipients]);
  if(users.rows.length!==recipients.length) return res.status(404).json({success:false,message:"A recipient was not found"});
  const sent:any[]=[];
  for(const to of recipients){
    const r=await pool.query(`INSERT INTO pulse_messages (sender_id,recipient_id,body,attachment,forwarded) VALUES ($1,$2,$3,$4::jsonb,true) RETURNING ${MSG_COLS}`,
      [req.user!.id,to,msg.body??"",msg.attachment?JSON.stringify(msg.attachment):null]);
    sent.push(r.rows[0]);
    await notify(to,"PULSE_MESSAGE","New PULSE message",`${req.user!.firstName} forwarded a message`,"/#messages");
  }
  ok(res,{forwarded:sent.length,messages:sent});
});
router.get("/pulse/share-targets", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const q=String(req.query.q??"").trim().slice(0,80);
  const like=q?`%${q.replace(/[\\%_]/g,"\\$&")}%`:null;
  const me=req.user!.id;
  const [convs,followers,following]=await Promise.all([
    pool.query(`SELECT other_id AS id,other_name AS name,other_avatar AS avatar,created_at FROM (
      SELECT CASE WHEN m.sender_id=$1 THEN m.recipient_id ELSE m.sender_id END AS other_id,
      TRIM(CONCAT(u.first_name,' ',u.last_name)) AS other_name,u.profile_photo AS other_avatar,m.created_at
      FROM pulse_messages m JOIN users u ON u.id=(CASE WHEN m.sender_id=$1 THEN m.recipient_id ELSE m.sender_id END)
      WHERE (m.sender_id=$1 OR m.recipient_id=$1) AND u.is_active=true
      ORDER BY other_id,m.created_at DESC) c
      WHERE ($2::text IS NULL OR other_name ILIKE $2) ORDER BY created_at DESC LIMIT 30`,[me,like]),
    pool.query(`SELECT u.id,TRIM(CONCAT(u.first_name,' ',u.last_name)) AS name,u.profile_photo AS avatar
      FROM pulse_follows f JOIN users u ON u.id=f.follower_id
      WHERE f.followee_id=$1 AND f.status='ACCEPTED' AND u.is_active=true
      AND ($2::text IS NULL OR TRIM(CONCAT(u.first_name,' ',u.last_name)) ILIKE $2) ORDER BY name LIMIT 50`,[me,like]),
    pool.query(`SELECT u.id,TRIM(CONCAT(u.first_name,' ',u.last_name)) AS name,u.profile_photo AS avatar
      FROM pulse_follows f JOIN users u ON u.id=f.followee_id
      WHERE f.follower_id=$1 AND f.status='ACCEPTED' AND u.is_active=true
      AND ($2::text IS NULL OR TRIM(CONCAT(u.first_name,' ',u.last_name)) ILIKE $2) ORDER BY name LIMIT 50`,[me,like]),
  ]);
  const seen=new Set<string>();const targets:any[]=[];
  const push=(rows:any[],source:string)=>rows.forEach((r:any)=>{
    const id=String(r.id);if(id===me||seen.has(id))return;seen.add(id);
    targets.push({id,name:r.name||"Member",avatar:r.avatar??null,source});});
  push(convs.rows,"Conversation");push(followers.rows,"Follower");push(following.rows,"Following");
  ok(res,{targets});
});
router.post("/pulse/posts/:id/share", authenticate, async (req: Request, res: Response) => {
  if(!isUuid(req.params.id)) return res.status(404).json({success:false,message:"Post not found"});
  const recipients=validateShareRecipients(req.body?.recipientIds??req.body?.recipientId,req.user!.id);
  if(!recipients) return res.status(400).json({success:false,message:"Choose 1-10 people to share with"});
  const note=String(req.body?.note??"").trim();
  if(note.length>500) return res.status(400).json({success:false,message:"Note is too long"});
  if (!(await guard(res))) return;
  const post=await pool.query(`SELECT p.id,p.community_slug AS community,p.title,p.body,p.media,
      TRIM(CONCAT(u.first_name,' ',u.last_name)) AS author,u.profile_photo AS author_avatar
    FROM pulse_posts p JOIN users u ON u.id=p.user_id WHERE p.id=$1 AND p.status='ACTIVE'`,[req.params.id]);
  if(!post.rows[0]) return res.status(404).json({success:false,message:"Post not found"});
  const users=await pool.query(`SELECT id FROM users WHERE id=ANY($1::uuid[]) AND is_active=true`,[recipients]);
  if(users.rows.length!==recipients.length) return res.status(404).json({success:false,message:"A recipient was not found"});
  const card=buildPostShareAttachment(post.rows[0]);
  const sent:any[]=[];
  for(const to of recipients){
    const r=await pool.query(`INSERT INTO pulse_messages (sender_id,recipient_id,body,attachment) VALUES ($1,$2,$3,$4::jsonb) RETURNING ${MSG_COLS}`,
      [req.user!.id,to,note,JSON.stringify(card)]);
    sent.push(r.rows[0]);
    await notify(to,"PULSE_MESSAGE","Post shared with you",`${req.user!.firstName} shared a post: ${card.title}`,"/#messages");
  }
  ok(res,{shared:sent.length,messages:sent});
});
router.post("/pulse/messages/read", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  if(req.body?.recipientId!==undefined&&!isUuid(req.body.recipientId))return res.status(400).json({success:false,message:"Valid recipientId is required"});
  if(req.body?.recipientId)await pool.query(`UPDATE pulse_messages SET read_at=now() WHERE recipient_id=$1 AND sender_id=$2 AND read_at IS NULL`,[req.user!.id,req.body.recipientId]);
  else await pool.query(`UPDATE pulse_messages SET read_at=now() WHERE recipient_id=$1 AND read_at IS NULL`,[req.user!.id]);
  const unread=await pool.query(`SELECT COUNT(*)::int AS n FROM pulse_messages WHERE recipient_id=$1 AND read_at IS NULL`,[req.user!.id]);
  ok(res,{read:true,unreadMessages:unread.rows[0].n});
});

// ---- My missions / business lists / admin review ----
router.get("/pulse/my-missions", authenticate, async (req: Request, res: Response) => {
  const statuses=myMissionStatuses(req.query.status);
  if(statuses&&statuses[0]==="__INVALID__")return res.status(400).json({success:false,message:"status must be all, in-progress, submitted, approved, rejected or cancelled"});
  if (!(await guard(res))) return;
  const r=await pool.query(`SELECT s.id AS submission_id,s.status,s.evidence,s.review_note,s.created_at,s.updated_at,m.id AS mission_id,m.title,m.business_name,m.reward_inr AS reward,m.location,m.category,m.deadline,m.campaign_type,m.type_config,m.cover_url FROM pulse_submissions s JOIN pulse_missions m ON m.id=s.mission_id WHERE s.user_id=$1 AND ($2::text[] IS NULL OR s.status=ANY($2)) ORDER BY s.updated_at DESC LIMIT $3`,[req.user!.id,statuses,parseLimit(req.query.limit,100)]);
  ok(res,withEvidence(r.rows));
});
router.get("/pulse/my-missions/summary", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const r=await pool.query(`SELECT
    COUNT(*) FILTER (WHERE s.status='ACCEPTED')::int AS in_progress,
    COUNT(*) FILTER (WHERE s.status='IN_REVIEW')::int AS under_review,
    COUNT(*) FILTER (WHERE s.status='APPROVED')::int AS approved,
    COUNT(*) FILTER (WHERE s.status='REJECTED')::int AS rejected,
    COUNT(*)::int AS total,
    COALESCE(SUM(m.reward_inr) FILTER (WHERE s.status='APPROVED'),0)::int AS earned_inr,
    COALESCE(SUM(m.reward_inr) FILTER (WHERE s.status='IN_REVIEW'),0)::int AS pending_inr
    FROM pulse_submissions s JOIN pulse_missions m ON m.id=s.mission_id WHERE s.user_id=$1`,[req.user!.id]);
  ok(res,r.rows[0]);
});
/** Team access: OWNER, or the member's role (MEMBER view, REVIEWER review,
 * ADMIN manage) for the business that owns a campaign/mission. */
async function teamRoleForBusiness(userId: string, ownerId: string, db: Db = pool as unknown as Db): Promise<string | null> {
  if (userId === ownerId) return "OWNER";
  const r = await db.query(`SELECT t.role FROM pulse_business_team t
    JOIN pulse_business_profiles p ON p.id=t.business_profile_id
    WHERE t.user_id=$1 AND p.owner_user_id=$2 LIMIT 1`, [userId, ownerId]);
  return r.rows[0]?.role ?? null;
}
async function accessibleBusinessOwnerIds(userId: string): Promise<string[]> {
  const r = await pool.query(`SELECT owner_user_id FROM pulse_business_profiles WHERE owner_user_id=$1
    UNION SELECT p.owner_user_id FROM pulse_business_team t
      JOIN pulse_business_profiles p ON p.id=t.business_profile_id WHERE t.user_id=$1`, [userId]);
  return [...new Set([userId, ...r.rows.map((x: any) => x.owner_user_id)])];
}
router.get("/pulse/business/campaigns", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const r=await pool.query(`SELECT c.id,c.business_user_id,c.name,c.budget_inr,c.platform_fee_pct,c.platform_fee_inr,c.platform_fee_plan,c.status,c.payment_status,COALESCE(c.wallet_reserved_inr,0) AS wallet_reserved_inr,GREATEST(0,c.budget_inr-COALESCE(c.wallet_reserved_inr,0)) AS razorpay_due_inr,c.created_at,c.closed_at,c.refunded_inr,m.id AS mission_id,m.title,m.description,m.reward_inr,m.slots,m.slots_filled,m.escrow_inr,m.location,m.category,m.deadline,m.campaign_type,m.type_config,m.cover_url,m.status AS mission_status,
   (SELECT COUNT(*)::int FROM pulse_submissions s WHERE s.mission_id=m.id) submissions,
   (SELECT COUNT(*)::int FROM pulse_submissions s WHERE s.mission_id=m.id AND s.status='IN_REVIEW') in_review,
   (SELECT COUNT(*)::int FROM pulse_submissions s WHERE s.mission_id=m.id AND s.status='APPROVED') approved,
   (SELECT COUNT(*)::int FROM pulse_submissions s WHERE s.mission_id=m.id AND s.status='REJECTED') rejected
   FROM pulse_campaigns c LEFT JOIN pulse_missions m ON m.id=c.mission_id
   WHERE c.business_user_id=$1 OR EXISTS (SELECT 1 FROM pulse_business_team t
     JOIN pulse_business_profiles p ON p.id=t.business_profile_id
     WHERE t.user_id=$1 AND p.owner_user_id=c.business_user_id)
   ORDER BY c.created_at DESC`,[req.user!.id]);
  const roles = new Map<string,string>();
  for (const c of r.rows) if (!roles.has(c.business_user_id)) roles.set(c.business_user_id, await teamRoleForBusiness(req.user!.id, c.business_user_id) ?? "MEMBER");
  ok(res,r.rows.map((c:any)=>({...c,my_role:roles.get(c.business_user_id),is_owner:c.business_user_id===req.user!.id,progressPct:c.slots>0?Math.min(100,Math.round((c.approved/c.slots)*100)):0,
    spentInr:round2(c.approved*(Number(c.reward_inr??0)+(c.platform_fee_pct==null?0:feePerApproval(c.reward_inr,c.platform_fee_pct)))),
    rewardTotal:round2(Number(c.reward_inr??0)*Number(c.slots??0)),platformFee:Number(c.platform_fee_inr??0),
    platformFeePct:c.platform_fee_pct==null?null:Number(c.platform_fee_pct),feeLabel:CAMPAIGN_FEE_LABEL,
    totalPayable:Number(c.budget_inr??0),escrow_remaining:escrowRemaining(c,c.approved)})));
});
router.get("/pulse/business/submissions", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const r=await pool.query(`SELECT s.id,s.mission_id,s.status,s.evidence,s.created_at,m.title,m.business_user_id,m.reward_inr,m.campaign_type,m.type_config,s.user_id AS contributor_id,TRIM(CONCAT(u.first_name,' ',u.last_name)) AS contributor,u.profile_photo AS contributor_avatar,('G&G-' || upper(substr(replace(u.id::text,'-',''),1,8))) AS contributor_gg_id FROM pulse_submissions s JOIN pulse_missions m ON m.id=s.mission_id JOIN users u ON u.id=s.user_id
   WHERE m.business_user_id=$1 OR EXISTS (SELECT 1 FROM pulse_business_team t
     JOIN pulse_business_profiles p ON p.id=t.business_profile_id
     WHERE t.user_id=$1 AND p.owner_user_id=m.business_user_id)
   ORDER BY s.created_at DESC LIMIT 100`,[req.user!.id]);
  const subRoles = new Map<string,string>();
  for (const row of r.rows) if (!subRoles.has(row.business_user_id)) subRoles.set(row.business_user_id, await teamRoleForBusiness(req.user!.id, row.business_user_id) ?? "MEMBER");
  for (const row of r.rows) row.my_role = subRoles.get(row.business_user_id);
  const rows=withEvidence(r.rows);
  ok(res,rows.map((row:any)=>({...row,survey_results:row.campaign_type==="Survey"
    ?surveyResults(row.type_config,rows.filter((x:any)=>x.mission_id===row.mission_id&&(x.status==='APPROVED'||x.status==='IN_REVIEW')).map((x:any)=>x.evidence)):null,
    field_results:row.campaign_type==="Field (On-site)"
    ?fieldResults(row.type_config,rows.filter((x:any)=>x.mission_id===row.mission_id&&(x.status==='APPROVED'||x.status==='IN_REVIEW')).map((x:any)=>x.evidence)):null})));
});
router.get("/pulse/admin/submissions", pulseAdminAuth, async (_req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const r=await pool.query(`SELECT s.id,s.status,s.evidence,s.created_at,m.title,m.business_name,m.reward_inr,m.escrow_inr,m.campaign_type,m.type_config,s.user_id AS contributor_id,TRIM(CONCAT(u.first_name,' ',u.last_name)) AS contributor,u.profile_photo AS contributor_avatar,('G&G-' || upper(substr(replace(u.id::text,'-',''),1,8))) AS contributor_gg_id FROM pulse_submissions s JOIN pulse_missions m ON m.id=s.mission_id JOIN users u ON u.id=s.user_id ORDER BY s.created_at DESC LIMIT 100`);
  ok(res,withEvidence(r.rows));
});
router.get("/pulse/admin/overview", pulseAdminAuth, async (_req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const [stats, commission, recentWithdrawals, recentLedger] = await Promise.all([
    pool.query(`SELECT
      (SELECT COUNT(*)::int FROM users) users,
      (SELECT COUNT(*)::int FROM users WHERE created_at>now()-interval '7 days') users_7d,
      (SELECT COUNT(*)::int FROM pulse_communities) hubs,
      (SELECT COUNT(*)::int FROM pulse_posts WHERE status='ACTIVE') posts,
      (SELECT COUNT(*)::int FROM pulse_reports WHERE status='OPEN') open_reports,
      (SELECT COUNT(*)::int FROM pulse_missions) missions,
      (SELECT COUNT(*)::int FROM pulse_missions WHERE status='OPEN') open_missions,
      (SELECT COUNT(*)::int FROM pulse_campaigns) campaigns,
      (SELECT COUNT(*)::int FROM pulse_campaigns c JOIN pulse_missions m ON m.id=c.mission_id WHERE ${activeCampaignWhere()}) active_campaigns,
      (SELECT COUNT(*)::int FROM pulse_submissions WHERE status='IN_REVIEW') in_review,
      (SELECT COUNT(*)::int FROM pulse_submissions WHERE status='APPROVED') approved,
      (SELECT COALESCE(SUM(amount_inr),0) FROM pulse_payments WHERE status='PAID') paid_inr,
      (SELECT COALESCE(SUM(escrow_inr),0) FROM pulse_missions) escrow_inr,
      (SELECT COALESCE(SUM(balance),0) FROM freelance_wallets) wallet_balance_inr,
      (SELECT COUNT(*)::int FROM withdrawal_requests WHERE status='PENDING') pending_withdrawals,
      (SELECT COALESCE(SUM(amount),0) FROM withdrawal_requests WHERE status='PENDING') pending_withdrawal_inr,
      (SELECT COUNT(*)::int FROM pulse_business_profiles) businesses,
      (SELECT COUNT(*)::int FROM pulse_business_profiles WHERE verification_status='PENDING') businesses_pending,
      (SELECT COUNT(*)::int FROM pulse_subscriptions WHERE status='ACTIVE' AND expires_at>now()) pro_subscriptions,
      (SELECT COUNT(*)::int FROM pulse_disputes WHERE status='OPEN') open_disputes`),
    pool.query(`SELECT COALESCE(SUM(amount_inr),0) AS total_inr, COUNT(*)::int AS payouts,
      COALESCE(SUM(amount_inr) FILTER (WHERE metadata->>'ownerPlan'='free' OR (metadata->>'ownerPlan' IS NULL AND (metadata->>'platformFeePct')::numeric=10)),0) AS free_inr,
      COALESCE(SUM(amount_inr) FILTER (WHERE metadata->>'ownerPlan'='pro' OR (metadata->>'ownerPlan' IS NULL AND (metadata->>'platformFeePct')::numeric=5)),0) AS pro_inr
      FROM pulse_ledger WHERE kind='PLATFORM_FEE'`),
    pool.query(`SELECT w.id,w.amount,w.upi_id,w.status,w.created_at,TRIM(CONCAT(u.first_name,' ',u.last_name)) AS user_name,u.email
      FROM withdrawal_requests w JOIN users u ON u.id=w.user_id ORDER BY w.created_at DESC LIMIT 5`),
    pool.query(`SELECT l.id,l.kind,l.amount_inr,l.method,l.note,l.created_at,TRIM(CONCAT(u.first_name,' ',u.last_name)) AS user_name
      FROM pulse_ledger l LEFT JOIN users u ON u.id=l.user_id ORDER BY l.created_at DESC LIMIT 8`),
  ]);
  ok(res, { ...stats.rows[0], commission: commission.rows[0],
    recentWithdrawals: recentWithdrawals.rows, recentLedger: recentLedger.rows });
});

// ---- Business payment: wallet-first escrow, Razorpay only for shortfall ----
// Create-and-pay used to open Razorpay for the full budget even when the
// wallet already held enough money. Now the wallet is debited first (full
// amount when it covers the budget, otherwise whatever balance exists is
// reserved into escrow) and Razorpay is opened only for the remaining due.
async function markCampaignPaid(campaignId:string,method:string,paymentId:string|null,gatewayOrderId?:string|null){
  const client=await pool.connect();
  try{
    await client.query("BEGIN");
    const c=await client.query(`SELECT c.id,c.mission_id,c.budget_inr,c.payment_status,c.status,c.business_user_id,COALESCE(c.wallet_reserved_inr,0) AS wallet_reserved_inr FROM pulse_campaigns c WHERE c.id=$1 FOR UPDATE`,[campaignId]);
    if(!c.rows[0]){await client.query("ROLLBACK");return null;}
    if(c.rows[0].payment_status==="PAID"){await client.query("COMMIT");return c.rows[0];}
    if(c.rows[0].status==="CLOSED"){await client.query("ROLLBACK");return null;}
    // Escrow grows by THIS payment's amount only. The wallet portion of a
    // split payment is already in escrow, so adding the full budget here
    // would double-count it.
    let amount = Math.max(0, Number(c.rows[0].budget_inr) - Number(c.rows[0].wallet_reserved_inr || 0));
    if (method === "razorpay") {
      const pay = await client.query(
        `SELECT id,amount_inr FROM pulse_payments WHERE campaign_id=$1 AND method='razorpay' AND status='PENDING'
          AND ($2::text IS NULL OR gateway_order_id=$2) ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [campaignId, gatewayOrderId ?? null]);
      if (!pay.rows[0]) { await client.query("ROLLBACK"); return null; }
      if (pay.rows[0]) {
        amount = Number(pay.rows[0].amount_inr);
        await client.query(`UPDATE pulse_payments SET status='PAID',gateway_payment_id=COALESCE($2,gateway_payment_id),updated_at=now() WHERE id=$1`,
          [pay.rows[0].id, paymentId]);
      }
    }
    await client.query(`UPDATE pulse_campaigns SET status='ACTIVE',payment_status='PAID' WHERE id=$1`,[campaignId]);
    await client.query(`UPDATE pulse_missions SET status='OPEN',payment_status='PAID',escrow_inr=escrow_inr+$2 WHERE id=$1`,[c.rows[0].mission_id,amount]);
    await ledger(client as unknown as Db, { userId: c.rows[0].business_user_id, campaignId, missionId: c.rows[0].mission_id, kind: method === "razorpay" ? "RAZORPAY_ESCROW_IN" : "CAMPAIGN_ESCROW_IN", amount, method, reference: paymentId, note: "Campaign escrow funded", metadata: { budgetInr: Number(c.rows[0].budget_inr), walletInr: Number(c.rows[0].wallet_reserved_inr || 0), razorpayInr: method === "razorpay" ? amount : 0 } });
    await client.query("COMMIT");
    return c.rows[0];
  }catch(e){await client.query("ROLLBACK");throw e;}finally{client.release();}
}
async function publishGate(userId: string, excludeCampaignId: string, db: Db = pool as unknown as Db) {
  const plan = await businessPlan(userId, db);
  const r = await db.query(`SELECT COUNT(*)::int AS n FROM pulse_campaigns c JOIN pulse_missions m ON m.id=c.mission_id WHERE c.business_user_id=$1 AND c.id<>$2 AND ${activeCampaignWhere()}`, [userId, excludeCampaignId]);
  return { plan, active: Number(r.rows[0]?.n ?? 0), blocked: publishLimitReached(plan.tier, Number(r.rows[0]?.n ?? 0)) };
}
/** Return a reserved wallet portion to the business wallet (checkout
 * cancelled / Razorpay order could not be created). Idempotent: only a
 * campaign that is not PAID and still holds a reservation is refunded. */
async function releaseWalletReservation(campaignId: string, userId: string, onlyNewInr?: number) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const c = await client.query(`SELECT id,mission_id,business_user_id,payment_status,COALESCE(wallet_reserved_inr,0) AS wallet_reserved_inr
      FROM pulse_campaigns WHERE id=$1 AND business_user_id=$2 FOR UPDATE`, [campaignId, userId]);
    if (!c.rows[0] || c.rows[0].payment_status === "PAID") { await client.query("ROLLBACK"); return 0; }
    const reserved = Number(c.rows[0].wallet_reserved_inr || 0);
    const refund = Math.min(reserved, onlyNewInr === undefined ? reserved : Math.max(0, onlyNewInr));
    if (refund <= 0) {
      if (onlyNewInr === undefined) {
        await client.query(`UPDATE pulse_payments SET status='CANCELLED',updated_at=now() WHERE campaign_id=$1 AND method='razorpay' AND status='PENDING'`, [campaignId]);
        await client.query(`UPDATE pulse_campaigns SET payment_status='UNPAID' WHERE id=$1 AND payment_status='PARTIAL'`, [campaignId]);
        await client.query(`UPDATE pulse_missions SET payment_status='UNPAID' WHERE id=$1 AND payment_status='PARTIAL'`, [c.rows[0].mission_id]);
        await client.query("COMMIT");
      } else await client.query("ROLLBACK");
      return 0;
    }
    const left = Math.round((reserved - refund) * 100) / 100;
    await client.query(`INSERT INTO freelance_wallets (user_id,balance) VALUES ($1,$2)
      ON CONFLICT (user_id) DO UPDATE SET balance=freelance_wallets.balance+$2,total_spent=GREATEST(0,freelance_wallets.total_spent-$2),updated_at=now()`,
      [userId, refund]);
    await client.query(`UPDATE pulse_missions SET escrow_inr=GREATEST(0,escrow_inr-$2),
      payment_status=CASE WHEN $3::real>0 THEN 'PARTIAL' ELSE 'UNPAID' END WHERE id=$1`, [c.rows[0].mission_id, refund, left]);
    await client.query(`UPDATE pulse_campaigns SET wallet_reserved_inr=$2,
      payment_status=CASE WHEN $2::real>0 THEN 'PARTIAL' ELSE 'UNPAID' END WHERE id=$1`, [campaignId, left]);
    if (left <= 0) {
      await client.query(`UPDATE pulse_payments SET status='REFUNDED',updated_at=now()
        WHERE campaign_id=$1 AND method='wallet' AND status='PAID'`, [campaignId]);
      await client.query(`UPDATE pulse_payments SET status='CANCELLED',updated_at=now()
        WHERE campaign_id=$1 AND method='razorpay' AND status='PENDING'`, [campaignId]);
    }
    await ledger(client as unknown as Db, { userId, campaignId, missionId: c.rows[0].mission_id,
      kind: "CAMPAIGN_WALLET_REFUND", amount: refund, method: "wallet",
      note: "Campaign wallet payment returned (checkout not completed)" });
    await client.query("COMMIT");
    return refund;
  } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
}
router.post("/pulse/campaigns/:id/pay", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const mode = ["wallet", "razorpay"].includes(String(req.body?.method)) ? String(req.body.method) : "auto";
  const client = await pool.connect();
  let plan: { campaignId: string; missionId: string; total: number; walletUse: number; walletTotal: number;
    razorpayDue: number; paymentRowId: string | null; existingOrderId: string | null } | null = null;
  try {
    await client.query("BEGIN");
    const c = await client.query(`SELECT c.id,c.mission_id,c.budget_inr,c.payment_status,c.status,c.platform_fee_pct,COALESCE(c.wallet_reserved_inr,0) AS wallet_reserved_inr,m.reward_inr,m.slots
      FROM pulse_campaigns c LEFT JOIN pulse_missions m ON m.id=c.mission_id WHERE c.id=$1 AND c.business_user_id=$2 FOR UPDATE OF c`, [req.params.id, req.user!.id]);
    if (!c.rows[0]) { await client.query("ROLLBACK"); return res.status(404).json({ success: false, message: "Campaign not found" }); }
    if (c.rows[0].payment_status === "PAID") { await client.query("COMMIT"); return ok(res, { paid: true, total: Number(c.rows[0].budget_inr), walletUsed: Number(c.rows[0].wallet_reserved_inr || 0), razorpayAmount: 0 }); }
    if (c.rows[0].status === "CLOSED") { await client.query("ROLLBACK"); return res.status(409).json({ success: false, message: "Campaign is closed" }); }
    const gate = await publishGate(req.user!.id, c.rows[0].id, client as unknown as Db);
    if (gate.blocked) { await client.query("ROLLBACK"); return res.status(403).json({ success: false, code: "PLAN_LIMIT",
      message: `Your ${gate.plan.isPro ? "Business Pro" : "Free"} plan allows ${gate.plan.limits.activeCampaigns} active published campaigns. Close one or upgrade to Business Pro in Business > Billing to publish more.` }); }
    await client.query(`INSERT INTO freelance_wallets (user_id,balance) VALUES ($1,0) ON CONFLICT (user_id) DO NOTHING`, [req.user!.id]);
    const w = await client.query(`SELECT id,balance,COALESCE(bonus_balance,0) AS bonus_balance FROM freelance_wallets WHERE user_id=$1 FOR UPDATE`, [req.user!.id]);
    const balance = Number(w.rows[0]?.balance ?? 0);
    // Legacy unpaid draft (created before fee-on-top): reprice escrow to
    // reward + owner fee and snapshot it before taking any money.
    if (c.rows[0].platform_fee_pct == null && c.rows[0].reward_inr != null) {
      const ownerPlan = await businessPlan(req.user!.id, client as unknown as Db);
      const pricing = campaignPricing(c.rows[0].reward_inr, c.rows[0].slots ?? 1, ownerPlan.isPro,
        await campaignFeeTiers(client as unknown as Db));
      c.rows[0].budget_inr = pricing.total;
      await client.query(`UPDATE pulse_campaigns SET budget_inr=$2,platform_fee_pct=$3,platform_fee_inr=$4,platform_fee_plan=$5 WHERE id=$1`,
        [c.rows[0].id, c.rows[0].budget_inr, pricing.pct, pricing.fee, ownerPlan.isPro ? "pro" : "free"]);
    }
    const total = Number(c.rows[0].budget_inr);
    const reserved = Number(c.rows[0].wallet_reserved_inr || 0);
    // auto = wallet first; wallet = wallet only; razorpay = no new wallet debit.
    const split = campaignPaymentSplit(total, mode === "razorpay" ? 0 : balance, reserved);
    if (mode === "wallet" && split.razorpayDue > 0) {
      await client.query("ROLLBACK");
      return res.status(400).json({ success: false, code: "INSUFFICIENT_WALLET",
        message: `Wallet balance ₹${balance} does not cover the ₹${split.remaining} due. Pay ₹${split.razorpayDue} with Razorpay, or top up your wallet.`,
        total, walletBalance: balance, walletReserved: reserved, razorpayDue: split.razorpayDue });
    }
    if (split.walletUse > 0) {
      const debit = await client.query(`UPDATE freelance_wallets SET balance=balance-$2,bonus_balance=GREATEST(0,COALESCE(bonus_balance,0)-$2),total_spent=total_spent+$2,updated_at=now()
        WHERE id=$1 AND balance>=$2`, [w.rows[0].id, split.walletUse]);
      if (!debit.rowCount) { await client.query("ROLLBACK"); return res.status(400).json({ success: false, message: "Insufficient wallet balance" }); }
      await client.query(`INSERT INTO pulse_payments (campaign_id,mission_id,business_user_id,amount_inr,method,status)
        VALUES ($1,$2,$3,$4,'wallet','PAID')`, [c.rows[0].id, c.rows[0].mission_id, req.user!.id, split.walletUse]);
      await ledger(client as unknown as Db, { userId: req.user!.id, campaignId: c.rows[0].id, missionId: c.rows[0].mission_id,
        kind: "CAMPAIGN_WALLET_PAY", amount: -split.walletUse, method: "wallet",
        note: split.razorpayDue > 0 ? "Campaign paid partly from wallet into escrow" : "Campaign paid from wallet into escrow",
        metadata: { budgetInr: total, walletInr: split.walletTotal, razorpayDueInr: split.razorpayDue } });
      await client.query(`UPDATE pulse_missions SET escrow_inr=escrow_inr+$2 WHERE id=$1`, [c.rows[0].mission_id, split.walletUse]);
    }
    if (split.razorpayDue <= 0) {
      await client.query(`UPDATE pulse_campaigns SET status='ACTIVE',payment_status='PAID',wallet_reserved_inr=$2 WHERE id=$1`, [c.rows[0].id, split.walletTotal]);
      await client.query(`UPDATE pulse_missions SET status='OPEN',payment_status='PAID' WHERE id=$1`, [c.rows[0].mission_id]);
      await client.query(`UPDATE pulse_payments SET status='CANCELLED',updated_at=now()
        WHERE campaign_id=$1 AND method='razorpay' AND status='PENDING'`, [c.rows[0].id]);
      await client.query("COMMIT");
      return ok(res, { paid: true, method: "wallet", amount: total, total,
        walletUsed: split.walletTotal, walletBalance: Math.round((balance - split.walletUse) * 100) / 100, razorpayAmount: 0 });
    }
    // Shortfall: reserve the wallet portion, claim the single pending
    // Razorpay payment row, then create/reuse the gateway order outside tx.
    await client.query(`UPDATE pulse_campaigns SET payment_status='PARTIAL',wallet_reserved_inr=$2 WHERE id=$1`, [c.rows[0].id, split.walletTotal]);
    await client.query(`UPDATE pulse_missions SET payment_status='PARTIAL' WHERE id=$1`, [c.rows[0].mission_id]);
    const pending = await client.query(`SELECT id,amount_inr,gateway_order_id FROM pulse_payments
      WHERE campaign_id=$1 AND method='razorpay' AND status='PENDING' ORDER BY created_at DESC LIMIT 1 FOR UPDATE`, [c.rows[0].id]);
    let paymentRowId: string | null = null, existingOrderId: string | null = null;
    if (pending.rows[0] && Math.round(Number(pending.rows[0].amount_inr) * 100) === Math.round(split.razorpayDue * 100)) {
      paymentRowId = pending.rows[0].id; existingOrderId = pending.rows[0].gateway_order_id ?? null;
    } else {
      if (pending.rows[0]) await client.query(`UPDATE pulse_payments SET status='CANCELLED',updated_at=now() WHERE id=$1`, [pending.rows[0].id]);
      const ins = await client.query(`INSERT INTO pulse_payments (campaign_id,mission_id,business_user_id,amount_inr,method,status)
        VALUES ($1,$2,$3,$4,'razorpay','PENDING') RETURNING id`, [c.rows[0].id, c.rows[0].mission_id, req.user!.id, split.razorpayDue]);
      paymentRowId = ins.rows[0].id;
    }
    plan = { campaignId: c.rows[0].id, missionId: c.rows[0].mission_id, total,
      walletUse: split.walletUse, walletTotal: split.walletTotal, razorpayDue: split.razorpayDue,
      paymentRowId, existingOrderId };
    await client.query("COMMIT");
  } catch (e) { try { await client.query("ROLLBACK"); } catch { /* committed */ } throw e; } finally { client.release(); }
  if (!plan) return res.status(500).json({ success: false, message: "Payment could not start" });
  const keyId = process.env.RAZORPAY_KEY_ID, secret = process.env.RAZORPAY_KEY_SECRET;
  const fail = async (status: number, message: string, code?: string) => {
    // Give back only the wallet money reserved by THIS attempt.
    if (plan!.walletUse > 0) await releaseWalletReservation(plan!.campaignId, req.user!.id, plan!.walletUse).catch(() => 0);
    else if (plan!.paymentRowId && !plan!.existingOrderId)
      await pool.query(`UPDATE pulse_payments SET status='CANCELLED',updated_at=now() WHERE id=$1 AND status='PENDING' AND gateway_order_id IS NULL`, [plan!.paymentRowId]).catch(() => undefined);
    return res.status(status).json({ success: false, message, ...(code ? { code } : {}),
      total: plan!.total, walletUsed: plan!.walletTotal - plan!.walletUse, razorpayDue: plan!.razorpayDue });
  };
  if (!keyId || !secret) return fail(503, "Razorpay is not configured on the server. Top up your wallet to pay the full amount from wallet.");
  if (razorpayKeyBlocked(keyId, process.env.NODE_ENV)) return fail(503, "Live Razorpay keys are blocked outside production. Use test keys or pay from wallet.", "RAZORPAY_LIVE_KEY_BLOCKED");
  if (plan.existingOrderId)
    return ok(res, { paid: false, orderId: plan.existingOrderId, keyId, amount: plan.razorpayDue,
      total: plan.total, walletUsed: plan.walletTotal, razorpayAmount: plan.razorpayDue });
  if (!plan.paymentRowId) return fail(409, "A payment for this campaign is already starting. Try again in a moment.");
  const auth = Buffer.from(`${keyId}:${secret}`).toString("base64");
  let order: { id: string };
  try {
    const rz = await fetch("https://api.razorpay.com/v1/orders", { method: "POST",
      headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
      body: JSON.stringify({ amount: Math.round(plan.razorpayDue * 100), currency: "INR",
        receipt: `pulse_${plan.campaignId.slice(0, 8)}_${Date.now()}`, notes: { campaignId: plan.campaignId } }) });
    if (!rz.ok) return fail(502, "Razorpay order failed");
    order = await rz.json() as { id: string };
  } catch { return fail(502, "Razorpay order failed"); }
  const upd = await pool.query(`UPDATE pulse_payments SET gateway_order_id=$2,updated_at=now()
    WHERE id=$1 AND status='PENDING' AND gateway_order_id IS NULL RETURNING id`, [plan.paymentRowId, order.id]);
  if (!upd.rows[0]) {
    const winner = await pool.query(`SELECT gateway_order_id FROM pulse_payments WHERE id=$1 AND status='PENDING'`, [plan.paymentRowId]);
    if (winner.rows[0]?.gateway_order_id)
      return ok(res, { paid: false, orderId: winner.rows[0].gateway_order_id, keyId, amount: plan.razorpayDue,
        total: plan.total, walletUsed: plan.walletTotal, razorpayAmount: plan.razorpayDue });
    return fail(409, "This payment was cancelled. Start payment again.");
  }
  ok(res, { paid: false, orderId: order.id, keyId, amount: plan.razorpayDue,
    total: plan.total, walletUsed: plan.walletTotal, razorpayAmount: plan.razorpayDue });
});
router.post("/pulse/campaigns/:id/pay/cancel", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const c = await pool.query(`SELECT id,payment_status,COALESCE(wallet_reserved_inr,0) AS wallet_reserved_inr
    FROM pulse_campaigns WHERE id=$1 AND business_user_id=$2`, [req.params.id, req.user!.id]);
  if (!c.rows[0]) return res.status(404).json({ success: false, message: "Campaign not found" });
  if (c.rows[0].payment_status === "PAID") return res.status(409).json({ success: false, message: "Campaign is already paid" });
  // Never release the wallet portion if the Razorpay shortfall was actually
  // captured but verification has not landed yet.
  const pending = await pool.query(`SELECT gateway_order_id FROM pulse_payments
    WHERE campaign_id=$1 AND method='razorpay' AND status='PENDING' AND gateway_order_id IS NOT NULL
    ORDER BY created_at DESC LIMIT 1`, [req.params.id]);
  const keyId = process.env.RAZORPAY_KEY_ID, secret = process.env.RAZORPAY_KEY_SECRET;
  if (pending.rows[0]?.gateway_order_id && keyId && secret && !razorpayKeyBlocked(keyId, process.env.NODE_ENV)) {
    try {
      const auth = Buffer.from(`${keyId}:${secret}`).toString("base64");
      const r = await fetch(`https://api.razorpay.com/v1/orders/${pending.rows[0].gateway_order_id}/payments`,
        { headers: { Authorization: `Basic ${auth}` } });
      if (!r.ok) return res.status(409).json({ success: false, message: "Could not confirm the Razorpay payment status. Your wallet amount stays reserved; retry payment or close the campaign." });
      const body = await r.json() as { items?: { status?: string }[] };
      if ((body.items ?? []).some((p) => p.status === "captured" || p.status === "authorized"))
        return res.status(409).json({ success: false, code: "PAYMENT_CAPTURED", message: "Razorpay payment was captured. It will be verified and the campaign published; do not pay again." });
    } catch {
      return res.status(409).json({ success: false, message: "Could not confirm the Razorpay payment status. Your wallet amount stays reserved; retry payment or close the campaign." });
    }
  }
  const refunded = await releaseWalletReservation(String(req.params.id), req.user!.id);
  ok(res, { cancelled: true, walletRefunded: refunded });
});
router.post("/pulse/payments/verify", authenticate, async (req: Request, res: Response) => {
  const {campaignId,razorpayOrderId,razorpayPaymentId,razorpaySignature}=req.body??{};
  const secret=process.env.RAZORPAY_KEY_SECRET;
  if(!secret) return res.status(503).json({success:false,message:"Razorpay is not configured"});
  if(razorpayKeyBlocked(process.env.RAZORPAY_KEY_ID,process.env.NODE_ENV)) return res.status(503).json({success:false,message:"Live Razorpay keys are blocked outside production.",code:"RAZORPAY_LIVE_KEY_BLOCKED"});
  if(!verifyRazorpaySignature(String(razorpayOrderId??""),String(razorpayPaymentId??""),String(razorpaySignature??""),secret))
    return res.status(400).json({success:false,message:"Payment signature verification failed"});
  if (!(await guard(res))) return;
  const camp=await pool.query(`SELECT payment_status FROM pulse_campaigns WHERE id=$1 AND business_user_id=$2`,[campaignId,req.user!.id]);
  if(!camp.rows[0]) return res.status(404).json({success:false,message:"Campaign not found"});
  if(camp.rows[0].payment_status==="PAID") return res.status(409).json({success:false,message:"Campaign already paid. Do not pay again; contact support for a refund of any duplicate charge."});
  const pay=await pool.query(`SELECT id,amount_inr FROM pulse_payments WHERE campaign_id=$1 AND business_user_id=$2 AND gateway_order_id=$3 AND status='PENDING'`,[campaignId,req.user!.id,razorpayOrderId]);
  if(!pay.rows[0]) return res.status(404).json({success:false,message:"Pending payment not found"});
  const keyId=process.env.RAZORPAY_KEY_ID;
  const auth=Buffer.from(`${keyId}:${secret}`).toString("base64");
  const pr=await fetch(`https://api.razorpay.com/v1/payments/${razorpayPaymentId}`,{headers:{Authorization:`Basic ${auth}`}});
  if(!pr.ok) return res.status(502).json({success:false,message:"Could not verify payment with Razorpay"});
  const payment=await pr.json() as {order_id:string;amount:number;status:string};
  if(payment.order_id!==razorpayOrderId||payment.amount!==Math.round(Number(pay.rows[0].amount_inr)*100)||payment.status!=="captured"||(payment as any).currency!=="INR"||Number((payment as any).amount_refunded||0)>0)
    return res.status(400).json({success:false,message:"Payment amount or status mismatch"});
  const marked=await markCampaignPaid(String(campaignId),"razorpay",String(razorpayPaymentId),String(razorpayOrderId));
  if(!marked) return res.status(409).json({success:false,code:"PAYMENT_CAPTURED_UNAPPLIED",message:"Payment was captured but the campaign could not be published. Do not pay again; support will reconcile or refund it."});
  ok(res,{paid:true});
});

// ---- Uploads (public media vs private evidence) ----
// Public post media/avatar files live under uploads/pulse-media (served by the
// existing /uploads static mount). Evidence lives OUTSIDE uploads/ in
// private-uploads/pulse and is only streamed by the authenticated evidence
// route below, so a leaked/guessed path never exposes it.
const pulseMediaDir = path.join(process.cwd(), "uploads", "pulse-media");
const pulsePrivateDir = path.join(process.cwd(), "private-uploads", "pulse");
const pulseLegacyDir = path.join(process.cwd(), "uploads", "pulse");
for (const d of [pulseMediaDir, pulsePrivateDir, pulseLegacyDir]) { try { fs.mkdirSync(d, { recursive: true }); } catch { /* ignore */ } }
const MIME_EXT: Record<string, string> = { "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/gif": ".gif", "video/mp4": ".mp4", "video/webm": ".webm", "video/quicktime": ".mov", "application/pdf": ".pdf", "text/plain": ".txt" };
const IMAGE_MIMES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
const VIDEO_MIMES = ["video/mp4", "video/webm", "video/quicktime"];
function uploadMiddleware(purpose: "media" | "evidence" | "avatar" | "message") {
  const allowed = purpose === "avatar" ? IMAGE_MIMES : purpose === "evidence" || purpose === "message" ? [...IMAGE_MIMES, ...VIDEO_MIMES, "application/pdf", "text/plain"] : [...IMAGE_MIMES, ...VIDEO_MIMES];
  const up = multer({
    storage: multer.diskStorage({
      destination: (_r, _f, cb) => cb(null, purpose === "evidence" ? pulsePrivateDir : pulseMediaDir),
      filename: (_r, f, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${MIME_EXT[f.mimetype] ?? ".bin"}`),
    }),
    limits: { fileSize: 25 * 1024 * 1024, files: 5 },
    fileFilter: (_r, f, cb) => cb(null, allowed.includes(f.mimetype)),
  });
  return (req: Request, res: Response, next: (e?: unknown) => void) =>
    up.fields([{ name: "files", maxCount: 5 }, { name: "file", maxCount: 1 }])(req, res, (e: unknown) =>
      e ? res.status(400).json({ success: false, message: purpose === "avatar" ? "Avatar must be an image up to 10MB" : "Upload failed: image/video only (message/evidence also PDF/text), max 25MB per file, 5 files" }) : next());
}
function uploadedFiles(req: Request): Express.Multer.File[] {
  const f = req.files as Record<string, Express.Multer.File[]> | undefined;
  return [...(f?.files ?? []), ...(f?.file ?? [])];
}
async function recordUploads(req: Request, purpose: string) {
  const out: any[] = [];
  for (const f of uploadedFiles(req)) {
    const isImage = f.mimetype.startsWith("image/");
    if (isImage && f.size > 10 * 1024 * 1024) { for (const x of uploadedFiles(req)) { try { fs.unlinkSync(x.path); } catch { /* ignore */ } } return { error: "Images must be 10MB or smaller" }; }
    const r = await pool.query(`INSERT INTO pulse_uploads (user_id,original_name,stored_name,mime_type,size_bytes,purpose) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [req.user!.id, f.originalname.slice(0, 255), f.filename, f.mimetype, f.size, purpose]);
    const id = r.rows[0].id;
    const kind = f.mimetype.startsWith("video/") ? "video" : isImage ? "image" : "file";
    const ref = purpose === "evidence" ? `pulse-private:${id}` : `/uploads/pulse-media/${f.filename}`;
    out.push({ id, ref, url: ref, kind, mimeType: f.mimetype, size: f.size, originalName: f.originalname });
  }
  return { files: out };
}
router.post("/pulse/uploads", authenticate, (req: Request, res: Response, next: (e?: unknown) => void) => {
  const purpose = ["evidence", "avatar", "message"].includes(String(req.query.purpose)) ? String(req.query.purpose) as "evidence" | "avatar" | "message" : "media";
  (req as any).pulsePurpose = purpose;
  uploadMiddleware(purpose)(req, res, next);
}, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  if (!uploadedFiles(req).length) return res.status(400).json({ success: false, message: "No files uploaded" });
  const r = await recordUploads(req, (req as any).pulsePurpose);
  if (r.error) return res.status(400).json({ success: false, message: r.error });
  ok(res, { files: r.files, url: r.files![0]?.url ?? null });
});
router.post("/pulse/evidence/upload", authenticate, uploadMiddleware("evidence"), async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  if (!uploadedFiles(req).length) return res.status(400).json({ success: false, message: "No files uploaded" });
  const r = await recordUploads(req, "evidence");
  if (r.error) return res.status(400).json({ success: false, message: r.error });
  // Backward compatible shape: files is an array of strings to pass to submit.
  // They are now private refs, not public URLs.
  ok(res, { files: r.files!.map((f: any) => f.ref), uploads: r.files });
});
router.post("/pulse/me/avatar", authenticate, uploadMiddleware("avatar"), async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  let url: string | null = null;
  if (uploadedFiles(req).length) {
    const r = await recordUploads(req, "avatar");
    if (r.error) return res.status(400).json({ success: false, message: r.error });
    url = r.files![0].url;
  } else if (isValidMediaUrl(req.body?.url) && !/\.(mp4|webm|mov)(\?|$)/i.test(String(req.body.url))) url = String(req.body.url);
  if (!url) return res.status(400).json({ success: false, message: "Upload an image file or pass an uploaded image url" });
  const r = await pool.query(`UPDATE users SET profile_photo=$2,updated_at=now() WHERE id=$1 RETURNING id,profile_photo AS avatar,profile_photo AS avatar_url,profile_photo`, [req.user!.id, url]);
  ok(res, { ...r.rows[0], url: r.rows[0].avatar });
});
router.get("/pulse/evidence/:submissionId/:index", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  if (!isUuid(req.params.submissionId)) return res.status(404).json({ success: false, message: "Evidence not found" });
  const r = await pool.query(`SELECT s.evidence,s.user_id,m.business_user_id FROM pulse_submissions s JOIN pulse_missions m ON m.id=s.mission_id WHERE s.id=$1`, [req.params.submissionId]);
  if (!r.rows[0]) return res.status(404).json({ success: false, message: "Evidence not found" });
  const allowed = req.user!.role === "ADMIN" || r.rows[0].user_id === req.user!.id
    || !!(await teamRoleForBusiness(req.user!.id, r.rows[0].business_user_id));
  if (!allowed) return res.status(403).json({ success: false, message: "Only the contributor, the business or an admin can view this evidence" });
  const files = Array.isArray(r.rows[0].evidence?.files) ? r.rows[0].evidence.files : [];
  const ref = files[Math.floor(Number(req.params.index))];
  if (typeof ref !== "string") return res.status(404).json({ success: false, message: "Evidence file not found" });
  res.set("Cache-Control", "private, no-store");
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Content-Security-Policy", "sandbox");
  const priv = /^pulse-private:([0-9a-f-]{36})$/i.exec(ref);
  if (priv) {
    const up = await pool.query(`SELECT stored_name,mime_type,original_name FROM pulse_uploads WHERE id=$1 AND purpose='evidence'`, [priv[1]]);
    if (!up.rows[0]) return res.status(404).json({ success: false, message: "Evidence file not found" });
    const filePath = path.join(pulsePrivateDir, path.basename(up.rows[0].stored_name));
    if (!fs.existsSync(filePath)) return res.status(404).json({ success: false, message: "Evidence file missing on server" });
    res.set("Content-Type", up.rows[0].mime_type);
    return res.sendFile(filePath);
  }
  if (/^\/uploads\/pulse\/[\w.\-]+$/.test(ref)) {
    const filePath = path.join(pulseLegacyDir, path.basename(ref));
    if (!fs.existsSync(filePath)) return res.status(404).json({ success: false, message: "Evidence file missing on server" });
    return res.sendFile(filePath);
  }
  if (ref.includes("/storage/v1/object/public/uploads/pulse/")) {
    try {
      const u = new URL(ref);
      const allowedHosts = new Set(["www.gritandgigs.in", "gritandgigs.in"]);
      try { if (process.env.SUPABASE_URL) allowedHosts.add(new URL(process.env.SUPABASE_URL).hostname); } catch { /* ignore */ }
      if (u.protocol !== "https:" || !allowedHosts.has(u.hostname))
        return res.status(404).json({ success: false, message: "Evidence file not found" });
      const upstream = await fetch(u, { redirect: "manual" });
      if (!upstream.ok) return res.status(404).json({ success: false, message: "Evidence file not found" });
      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length > 25 * 1024 * 1024) return res.status(502).json({ success: false, message: "Evidence file too large" });
      const ct = upstream.headers.get("content-type") ?? "application/octet-stream";
      res.set("Content-Type", /^(image\/|video\/|application\/pdf|text\/plain)/.test(ct) ? ct : "application/octet-stream");
      res.set("Content-Security-Policy", "sandbox"); res.set("X-Content-Type-Options", "nosniff");
      return res.send(buf);
    } catch { return res.status(502).json({ success: false, message: "Could not fetch evidence file" }); }
  }
  return res.status(404).json({ success: false, message: "Evidence file not found" });
});

// ---- Feed pagination, post edit/delete/save, poll vote ----
router.get("/pulse/posts", optionalAuth, async (req: Request, res: Response) => {
  const kind = req.query.kind ? String(req.query.kind).toUpperCase() : null;
  if (kind && !["POST", "QUESTION", "POLL"].includes(kind)) return res.status(400).json({ success: false, message: "kind must be POST, QUESTION or POLL" });
  const sortRaw = String(req.query.sort ?? "recent").toLowerCase();
  const sort = sortRaw === "hot" || sortRaw === "top" ? "popular" : sortRaw === "new" ? "recent" : sortRaw;
  if (!(ASK_SORTS as readonly string[]).includes(sort) && sort !== "following")
    return res.status(400).json({ success: false, message: "sort must be recent, unanswered, popular, hot, top or following" });
  if (!(await guard(res))) return;
  const limit = parseLimit(req.query.limit, 20);
  const cursor = sort === "recent" ? decodeCursor(req.query.cursor) : null;
  const offset = Math.max(0, Math.floor(Number(req.query.offset)) || 0);
  const community = req.query.community ? String(req.query.community) : null;
  const order = sort === "popular"
    ? "(p.like_count*3+p.vote_score*2+(SELECT COUNT(*) FROM pulse_comments c WHERE c.post_id=p.id)*4) DESC,p.created_at DESC,p.id DESC"
    : "p.created_at DESC,p.id DESC";
  const r = await pool.query(`${POST_SELECT} WHERE p.status='ACTIVE' AND ($2::text IS NULL OR lower(p.community_slug)=lower($2))
    AND ($7::text IS NULL OR p.kind=$7)
    AND ($8::boolean IS NOT TRUE OR NOT EXISTS(SELECT 1 FROM pulse_comments c WHERE c.post_id=p.id))
    AND ($9::boolean IS NOT TRUE OR p.user_id=$1 OR EXISTS(SELECT 1 FROM pulse_follows f WHERE f.follower_id=$1 AND f.followee_id=p.user_id AND f.status='ACCEPTED'))
    AND ($3::timestamptz IS NULL OR (p.created_at,p.id)<($3,$4)) ORDER BY ${order} LIMIT $5 OFFSET $6`,
    [req.user?.id ?? null, community, cursor?.c ?? null, cursor?.i ?? null, limit + 1, cursor ? 0 : offset, kind, sort === "unanswered", sort === "following" && !community]);
  const hasMore = r.rows.length > limit;
  const page = hasMore ? r.rows.slice(0, limit) : r.rows;
  const last = page[page.length - 1];
  ok(res, { posts: page, hasMore, nextCursor: sort === "recent" && hasMore && last ? encodeCursor(new Date(last.created_at).toISOString(), last.id) : null });
});
router.get("/pulse/posts/:id", optionalAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  if (!isUuid(req.params.id)) return res.status(404).json({ success: false, message: "Post not found" });
  const r = await pool.query(`${POST_SELECT} WHERE p.id=$2 AND p.status='ACTIVE'`, [req.user?.id ?? null, req.params.id]);
  if (!r.rows[0]) return res.status(404).json({ success: false, message: "Post not found" });
  ok(res, r.rows[0]);
});
async function ownPost(req: Request, res: Response) {
  if (!isUuid(req.params.id)) { res.status(404).json({ success: false, message: "Post not found" }); return null; }
  const r = await pool.query(`SELECT * FROM pulse_posts WHERE id=$1 AND status='ACTIVE'`, [req.params.id]);
  if (!r.rows[0]) { res.status(404).json({ success: false, message: "Post not found" }); return null; }
  if (r.rows[0].user_id !== req.user!.id && req.user!.role !== "ADMIN") { res.status(403).json({ success: false, message: "Only the author or an admin can change this post" }); return null; }
  return r.rows[0];
}
router.patch("/pulse/posts/:id", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const post = await ownPost(req, res); if (!post) return;
  const merged = { title: req.body?.title ?? post.title, body: req.body?.body ?? post.body, community: post.community_slug };
  const err = validatePostInput(merged) || validateMediaInput(req.body?.media) || validatePollInput(req.body?.poll);
  if (err) return res.status(400).json({ success: false, message: err });
  let poll = post.poll;
  if (req.body?.poll !== undefined) {
    const votes = await pool.query(`SELECT COUNT(*)::int AS n FROM pulse_poll_votes WHERE post_id=$1`, [post.id]);
    if (votes.rows[0].n > 0 && JSON.stringify(normalizePoll(req.body.poll)?.options) !== JSON.stringify(post.poll?.options))
      return res.status(409).json({ success: false, message: "Poll options cannot change after votes are cast" });
    poll = req.body.poll ? { ...normalizePoll(req.body.poll), votes: post.poll?.votes ?? normalizePoll(req.body.poll)!.votes } : null;
  }
  const r = await pool.query(`UPDATE pulse_posts SET title=$2,body=$3,flair=$4,media=$5,poll=$6,kind=$7,updated_at=now() WHERE id=$1
    RETURNING id,community_slug AS community,kind,title,body,flair,media,poll,created_at,updated_at`,
    [post.id, String(merged.title).trim(), String(merged.body ?? ""), req.body?.flair !== undefined ? req.body.flair : post.flair,
     JSON.stringify(req.body?.media !== undefined ? normalizeMedia(req.body.media) : post.media ?? []),
     poll ? JSON.stringify(poll) : null, poll ? "POLL" : post.kind === "POLL" ? "POST" : post.kind]);
  if (req.user!.role === "ADMIN" && post.user_id !== req.user!.id) await audit(pool as unknown as Db, req.user!.id, "POST_EDITED", "POST", post.id, {});
  ok(res, r.rows[0]);
});
router.delete("/pulse/posts/:id", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const post = await ownPost(req, res); if (!post) return;
  await pool.query(`UPDATE pulse_posts SET status='REMOVED',updated_at=now() WHERE id=$1`, [post.id]);
  if (post.user_id !== req.user!.id) await audit(pool as unknown as Db, req.user!.id, "POST_REMOVED", "POST", post.id, { authorId: post.user_id });
  ok(res, { id: post.id, deleted: true });
});
router.post("/pulse/posts/:id/save", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  if (!(await postExists(req.params.id))) return res.status(404).json({ success: false, message: "Post not found" });
  const ins = await pool.query(`INSERT INTO pulse_saves (user_id,post_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING id`, [req.user!.id, req.params.id]);
  if (!ins.rows.length) await pool.query(`DELETE FROM pulse_saves WHERE user_id=$1 AND post_id=$2`, [req.user!.id, req.params.id]);
  ok(res, { postId: req.params.id, saved: ins.rows.length === 1 });
});
router.get("/pulse/saved", authenticate, async (req: Request, res: Response) => {
  const type = String(req.query.type ?? "all").toLowerCase();
  if (!(SAVED_TYPES as readonly string[]).includes(type)) return res.status(400).json({ success: false, message: `type must be one of ${SAVED_TYPES.join(", ")}` });
  if (!(await guard(res))) return;
  const limit = parseLimit(req.query.limit, 50);
  const want = (t: string) => type === "all" || type === t;
  const [posts, missions, communities] = await Promise.all([
    want("posts") ? pool.query(`${POST_SELECT} JOIN pulse_saves sv2 ON sv2.post_id=p.id AND sv2.user_id=$1 WHERE p.status='ACTIVE' ORDER BY sv2.created_at DESC LIMIT $2`, [req.user!.id, limit]) : Promise.resolve({ rows: [] }),
    want("missions") ? pool.query(`SELECT m.id,m.title,m.description,m.business_name AS business,m.reward_inr AS reward,m.slots,m.slots_filled,m.location,m.category,m.status,m.deadline,m.campaign_type,m.type_config,m.cover_url,sm.created_at AS saved_at FROM pulse_saved_missions sm JOIN pulse_missions m ON m.id=sm.mission_id WHERE sm.user_id=$1 ORDER BY sm.created_at DESC LIMIT $2`, [req.user!.id, limit]) : Promise.resolve({ rows: [] }),
    want("communities") ? pool.query(`SELECT c.id,c.slug,c.name,c.title,c.description,c.category,c.city,sc.created_at AS saved_at,COUNT(DISTINCT mm.id)::int AS members,EXISTS(SELECT 1 FROM pulse_community_members j WHERE lower(j.community_slug)=lower(c.slug) AND j.user_id=$1) AS joined,EXISTS(SELECT 1 FROM pulse_community_join_requests jr WHERE lower(jr.community_slug)=lower(c.slug) AND jr.user_id=$1 AND jr.status='PENDING') AS requested FROM pulse_saved_communities sc JOIN pulse_communities c ON c.slug=sc.community_slug LEFT JOIN pulse_community_members mm ON lower(mm.community_slug)=lower(c.slug) WHERE sc.user_id=$1 GROUP BY c.id,sc.created_at ORDER BY sc.created_at DESC LIMIT $2`, [req.user!.id, limit]) : Promise.resolve({ rows: [] }),
  ]);
  ok(res, { posts: posts.rows, missions: missions.rows, communities: communities.rows });
});
router.post("/pulse/missions/:id/save", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  if (!isUuid(req.params.id)) return res.status(404).json({ success: false, message: "Mission not found" });
  const m = await pool.query(`SELECT id FROM pulse_missions WHERE id=$1`, [req.params.id]);
  if (!m.rows[0]) return res.status(404).json({ success: false, message: "Mission not found" });
  const ins = await pool.query(`INSERT INTO pulse_saved_missions (user_id,mission_id) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING id`, [req.user!.id, req.params.id]);
  if (!ins.rows.length) await pool.query(`DELETE FROM pulse_saved_missions WHERE user_id=$1 AND mission_id=$2`, [req.user!.id, req.params.id]);
  ok(res, { missionId: req.params.id, saved: ins.rows.length === 1 });
});
router.post("/pulse/communities/:slug/save", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const c = await findCommunity(String(req.params.slug));
  if (!c) return res.status(404).json({ success: false, message: "Hub not found" });
  const ins = await pool.query(`INSERT INTO pulse_saved_communities (user_id,community_slug) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING id`, [req.user!.id, c.slug]);
  if (!ins.rows.length) await pool.query(`DELETE FROM pulse_saved_communities WHERE user_id=$1 AND community_slug=$2`, [req.user!.id, c.slug]);
  ok(res, { slug: c.slug, saved: ins.rows.length === 1 });
});
router.post("/pulse/posts/:id/poll/vote", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  if (!isUuid(req.params.id)) return res.status(404).json({ success: false, message: "Post not found" });
  const optionIndex = Math.floor(Number(req.body?.optionIndex));
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const p = await client.query(`SELECT poll FROM pulse_posts WHERE id=$1 AND status='ACTIVE' FOR UPDATE`, [req.params.id]);
    if (!p.rows[0]) { await client.query("ROLLBACK"); return res.status(404).json({ success: false, message: "Post not found" }); }
    const poll = p.rows[0].poll;
    if (!poll || !Array.isArray(poll.options)) { await client.query("ROLLBACK"); return res.status(400).json({ success: false, message: "This post has no poll" }); }
    if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= poll.options.length) { await client.query("ROLLBACK"); return res.status(400).json({ success: false, message: "Invalid poll option" }); }
    await client.query(`INSERT INTO pulse_poll_votes (post_id,user_id,option_index) VALUES ($1,$2,$3) ON CONFLICT (post_id,user_id) DO UPDATE SET option_index=$3`, [req.params.id, req.user!.id, optionIndex]);
    const counts = await client.query(`SELECT option_index,COUNT(*)::int AS n FROM pulse_poll_votes WHERE post_id=$1 GROUP BY option_index`, [req.params.id]);
    const votes = poll.options.map((_: unknown, i: number) => counts.rows.find((c: any) => c.option_index === i)?.n ?? 0);
    const updated = { ...poll, votes };
    await client.query(`UPDATE pulse_posts SET poll=$2 WHERE id=$1`, [req.params.id, JSON.stringify(updated)]);
    await client.query("COMMIT");
    ok(res, { poll: updated, myVote: optionIndex, totalVotes: votes.reduce((a: number, b: number) => a + b, 0) });
  } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
});

// ---- My followers / following (real users, for New Message) ----
async function followList(req: Request, res: Response, kind: "followers" | "following", targetId?: string) {
  if (!(await guard(res))) return;
  const target = targetId || req.user!.id;
  if (!isUuid(target)) return res.status(404).json({ success: false, message: "User not found" });
  if (target !== req.user!.id) {
    const tp = await pool.query(`SELECT ${visibilityExpr('u')} AS visibility FROM users u WHERE u.id=$1`, [target]);
    if (!tp.rows[0]) return res.status(404).json({ success: false, message: "User not found" });
    if (tp.rows[0].visibility === "private") return res.status(403).json({ success: false, message: "This profile is private" });
  }
  const join = kind === "followers" ? "f.follower_id=u.id AND f.followee_id=$2 AND f.status='ACCEPTED'" : "f.followee_id=u.id AND f.follower_id=$2 AND f.status='ACCEPTED'";
  const r = await pool.query(
    `SELECT u.id, ('G&G-' || upper(substr(replace(u.id::text,'-',''),1,8))) AS gg_id, TRIM(COALESCE(u.first_name,'') || ' ' || COALESCE(u.last_name,'')) AS name,
       u.profile_photo AS avatar, ${cityExpr('u','$1::uuid')} AS city, u.bio,
       (SELECT COUNT(*)::int FROM pulse_follows ff WHERE ff.followee_id=u.id AND ff.status='ACCEPTED') AS followers_count,
       EXISTS(SELECT 1 FROM pulse_follows ff WHERE ff.follower_id=$1 AND ff.followee_id=u.id AND ff.status='ACCEPTED') AS is_following,
       (SELECT ff.status FROM pulse_follows ff WHERE ff.follower_id=$1 AND ff.followee_id=u.id) AS follow_status,
       EXISTS(SELECT 1 FROM pulse_follows ff WHERE ff.follower_id=u.id AND ff.followee_id=$1 AND ff.status='ACCEPTED') AS follows_me,
       f.created_at AS followed_at
     FROM pulse_follows f JOIN users u ON ${join}
     WHERE u.is_active=true AND ${visiblePeopleSql('u','$1::uuid')} ORDER BY f.created_at DESC LIMIT 100`, [req.user!.id, target]);
  const users = dedupePeopleRows(r.rows);
  ok(res, { users, count: users.length });
}
router.get("/pulse/me/followers", authenticate, (req, res) => followList(req, res, "followers"));
router.get("/pulse/me/following", authenticate, (req, res) => followList(req, res, "following"));
router.get("/pulse/users/:id/followers", authenticate, (req, res) => followList(req, res, "followers", String(req.params.id)));
router.get("/pulse/users/:id/following", authenticate, (req, res) => followList(req, res, "following", String(req.params.id)));

// ---- Follow + other-user profile ----
// Follow = request. Accept panna dhaan follower. Follow-back-um request dhaan.
export function nextFollowAction(current: string | null): "REQUEST" | "CANCEL" | "UNFOLLOW" {
  if (current === "PENDING") return "CANCEL";
  if (current === "ACCEPTED") return "UNFOLLOW";
  return "REQUEST";
}
router.post("/pulse/users/:id/follow", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  if (!isUuid(req.params.id)) return res.status(404).json({ success: false, message: "User not found" });
  if (req.params.id === req.user!.id) return res.status(400).json({ success: false, message: "You cannot follow yourself" });
  const u = await pool.query(`SELECT id FROM users WHERE id=$1 AND is_active=true`, [req.params.id]);
  if (!u.rows[0]) return res.status(404).json({ success: false, message: "User not found" });
  const cur = await pool.query(`SELECT status FROM pulse_follows WHERE follower_id=$1 AND followee_id=$2`, [req.user!.id, req.params.id]);
  const action = nextFollowAction(cur.rows[0]?.status ?? null);
  let status: string | null = null;
  if (action === "REQUEST") {
    await pool.query(
      `INSERT INTO pulse_follows (follower_id,followee_id,status,requested_at,responded_at) VALUES ($1,$2,'PENDING',now(),NULL)
       ON CONFLICT (follower_id,followee_id) DO UPDATE SET status='PENDING',requested_at=now(),responded_at=NULL`,
      [req.user!.id, req.params.id]);
    status = "PENDING";
    await notify(String(req.params.id), "PULSE_FOLLOW_REQUEST", "Follow request",
      `${req.user!.firstName} wants to follow you on PULSE. Accept to let them follow you.`, `/#user/${req.user!.id}`);
  } else {
    await pool.query(`DELETE FROM pulse_follows WHERE follower_id=$1 AND followee_id=$2`, [req.user!.id, req.params.id]);
  }
  const c = await pool.query(`SELECT COUNT(*)::int AS followers FROM pulse_follows WHERE followee_id=$1 AND status='ACCEPTED'`, [req.params.id]);
  ok(res, { userId: req.params.id, status, following: status === "ACCEPTED", requested: status === "PENDING",
    action: action === "REQUEST" ? "requested" : action === "CANCEL" ? "cancelled" : "unfollowed", followers: c.rows[0].followers });
});
router.post("/pulse/users/:id/follow/respond", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  if (!isUuid(req.params.id)) return res.status(404).json({ success: false, message: "User not found" });
  const accept = req.body?.accept === true;
  const cur = await pool.query(`SELECT id FROM pulse_follows WHERE follower_id=$1 AND followee_id=$2 AND status='PENDING'`, [req.params.id, req.user!.id]);
  if (!cur.rows[0]) return res.status(404).json({ success: false, message: "No pending follow request from this user" });
  if (accept) {
    await pool.query(`UPDATE pulse_follows SET status='ACCEPTED',responded_at=now() WHERE follower_id=$1 AND followee_id=$2`, [req.params.id, req.user!.id]);
    await notify(String(req.params.id), "PULSE_FOLLOW_ACCEPTED", "Follow request accepted",
      `${req.user!.firstName} accepted your follow request. You are now following them on PULSE.`, `/#user/${req.user!.id}`);
  } else {
    await pool.query(`DELETE FROM pulse_follows WHERE follower_id=$1 AND followee_id=$2 AND status='PENDING'`, [req.params.id, req.user!.id]);
  }
  await pool.query(`UPDATE notifications SET is_read=true WHERE user_id=$1 AND type='PULSE_FOLLOW_REQUEST' AND link_url=$2`,
    [req.user!.id, `/#user/${req.params.id}`]).catch(() => undefined);
  const c = await pool.query(`SELECT COUNT(*)::int AS followers FROM pulse_follows WHERE followee_id=$1 AND status='ACCEPTED'`, [req.user!.id]);
  const unread = await pool.query(`SELECT COUNT(*)::int AS n FROM notifications WHERE user_id=$1 AND is_read=false`, [req.user!.id]);
  ok(res, { userId: req.params.id, accepted: accept, status: accept ? "ACCEPTED" : null, followers: c.rows[0].followers, unreadNotifications: unread.rows[0].n });
});
router.get("/pulse/me/follow-requests", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const cols = `u.id, TRIM(COALESCE(u.first_name,'') || ' ' || COALESCE(u.last_name,'')) AS name, u.profile_photo AS avatar, ${cityExpr('u','$1::uuid')} AS city, u.bio, f.requested_at`;
  const [incoming, outgoing] = await Promise.all([
    pool.query(`SELECT ${cols} FROM pulse_follows f JOIN users u ON u.id=f.follower_id WHERE f.followee_id=$1 AND f.status='PENDING' AND u.is_active=true ORDER BY f.requested_at DESC LIMIT 100`, [req.user!.id]),
    pool.query(`SELECT ${cols} FROM pulse_follows f JOIN users u ON u.id=f.followee_id WHERE f.follower_id=$1 AND f.status='PENDING' AND u.is_active=true ORDER BY f.requested_at DESC LIMIT 100`, [req.user!.id]),
  ]);
  ok(res, { incoming: incoming.rows, outgoing: outgoing.rows });
});
router.get("/pulse/users/:id/profile", optionalAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  if (!isUuid(req.params.id)) return res.status(404).json({ success: false, message: "User not found" });
  const u = await pool.query(`SELECT id,('G&G-' || upper(substr(replace(id::text,'-',''),1,8))) AS gg_id,first_name,last_name,profile_photo AS avatar,bio,city,skills_offered,skills_needed,role,created_at,is_active FROM users WHERE id=$1`, [req.params.id]);
  if (!u.rows[0] || (!u.rows[0].is_active && req.user?.role !== "ADMIN")) return res.status(404).json({ success: false, message: "User not found" });
  const isSelf = req.user?.id === req.params.id;
  const prefRow = await pool.query(`SELECT prefs FROM pulse_settings WHERE user_id=$1`, [req.params.id]).catch(() => ({ rows: [] as any[] }));
  const privacy = mergePulseSettings(prefRow.rows[0]?.prefs).privacy;
  if (!isSelf && req.user?.role !== "ADMIN") {
    if (privacy.profileVisibility === "private") return res.status(403).json({ success: false, message: "This profile is private" });
    if (privacy.profileVisibility === "members" && !req.user) return res.status(401).json({ success: false, message: "Sign in to view this profile" });
  }
  const [stats, posts, gs, biz, contributions] = await Promise.all([
    pool.query(`SELECT (SELECT COUNT(*)::int FROM pulse_follows WHERE followee_id=$1 AND status='ACCEPTED') followers,(SELECT COUNT(*)::int FROM pulse_follows WHERE follower_id=$1 AND status='ACCEPTED') following,
      (SELECT COUNT(*)::int FROM pulse_posts WHERE user_id=$1 AND status='ACTIVE') posts,(SELECT COUNT(*)::int FROM pulse_comments WHERE user_id=$1) comments,
      (SELECT COUNT(*)::int FROM pulse_submissions WHERE user_id=$1 AND status='APPROVED') missions_completed,
      (SELECT COUNT(*)::int FROM pulse_community_members WHERE user_id=$1) communities_joined,
      (SELECT COALESCE(SUM(like_count),0)+COALESCE(SUM(vote_score),0) FROM pulse_posts WHERE user_id=$1 AND status='ACTIVE')::int AS helpful_votes,
      EXISTS(SELECT 1 FROM pulse_follows WHERE follower_id=$2 AND followee_id=$1 AND status='ACCEPTED') is_following,
      (SELECT status FROM pulse_follows WHERE follower_id=$2 AND followee_id=$1) follow_status,
      EXISTS(SELECT 1 FROM pulse_follows WHERE follower_id=$1 AND followee_id=$2 AND status='ACCEPTED') follows_me,
      EXISTS(SELECT 1 FROM pulse_follows WHERE follower_id=$1 AND followee_id=$2 AND status='PENDING') incoming_request_pending`, [req.params.id, req.user?.id ?? null]),
    pool.query(`${POST_SELECT} WHERE p.user_id=$2 AND p.status='ACTIVE' ORDER BY p.created_at DESC LIMIT 30`, [req.user?.id ?? null, req.params.id]),
    gritScoreFor(String(req.params.id)),
    pool.query(`SELECT id,brand_name,description,website,city,logo_url,category,verification_status FROM pulse_business_profiles WHERE owner_user_id=$1`, [req.params.id]),
    pool.query(`SELECT * FROM (
      SELECT p.id::text AS id,'POST' AS type,p.title,p.community_slug AS community,p.created_at FROM pulse_posts p WHERE p.user_id=$1 AND p.status='ACTIVE'
      UNION ALL SELECT s.id::text,'MISSION_APPROVED',m.title,NULL,s.updated_at FROM pulse_submissions s JOIN pulse_missions m ON m.id=s.mission_id WHERE s.user_id=$1 AND s.status='APPROVED'
    ) a ORDER BY created_at DESC LIMIT 10`, [req.params.id]),
  ]);
  const { is_active: _ia, ...user } = u.rows[0];
  if (!isSelf && !privacy.showCity) user.city = null;
  ok(res, { user: { ...user, name: `${user.first_name} ${user.last_name}`.trim() }, stats: stats.rows[0],
    isFollowing: stats.rows[0].is_following, followStatus: stats.rows[0].follow_status ?? null, followsMe: stats.rows[0].follows_me, incomingRequestPending: stats.rows[0].incoming_request_pending, followers: stats.rows[0].followers, following: stats.rows[0].following,
    gritScore: (isSelf || privacy.showGritScore) ? gs : null, posts: posts.rows,
    recentContributions: contributions.rows, businessProfile: biz.rows[0] ?? null });
});

// ---- Communities create/edit/delete/leave ----
async function findCommunity(idOrSlug: string) {
  const r = isUuid(idOrSlug)
    ? await pool.query(`SELECT * FROM pulse_communities WHERE id=$1`, [idOrSlug])
    : await pool.query(`SELECT * FROM pulse_communities WHERE lower(slug)=lower($1)`, [idOrSlug]);
  return r.rows[0] ?? null;
}
router.get("/pulse/communities", optionalAuth, async (req: Request, res: Response) => {
  const tab = String(req.query.tab ?? "discover").toLowerCase();
  if (!(COMMUNITY_TABS as readonly string[]).includes(tab)) return res.status(400).json({ success: false, message: `tab must be one of ${COMMUNITY_TABS.join(", ")}` });
  if (tab === "joined" && !req.user) return res.status(401).json({ success: false, message: "Sign in to see your joined hubs" });
  if (tab === "city" && !req.user) return res.status(401).json({ success: false, message: "Sign in to see hubs in your city" });
  if (!(await guard(res))) return;
  const city = tab === "city" ? normalizeCity(req.user?.city) : null;
  // No city on the profile is an honest empty state, not an error.
  if (tab === "city" && !city) return ok(res, { items: [], city: null, cityMissing: true });
  const q = String(req.query.q ?? "").trim();
  const like = q ? `%${q.replace(/[\\%_]/g, "\\$&")}%` : null;
  const cityLike = city ? `%${city.replace(/[\\%_]/g, "\\$&")}%` : null;
  const order = tab === "new" ? "c.created_at DESC" : tab === "joined" ? "c.title" : "members DESC,posts DESC,c.title";
  const r = await pool.query(`SELECT c.id,c.slug,c.name,c.title,c.description,c.category,c.city,c.creator_id,c.avatar_url,c.banner_url,c.created_at,COUNT(DISTINCT m.id)::int AS members,
    (SELECT COUNT(*)::int FROM pulse_posts p WHERE lower(p.community_slug)=lower(c.slug) AND p.status='ACTIVE') AS posts,
    EXISTS(SELECT 1 FROM pulse_community_members mm WHERE lower(mm.community_slug)=lower(c.slug) AND mm.user_id=$1) AS joined,
    EXISTS(SELECT 1 FROM pulse_community_join_requests jr WHERE lower(jr.community_slug)=lower(c.slug) AND jr.user_id=$1 AND jr.status='PENDING') AS requested,
    (SELECT COUNT(*)::int FROM pulse_community_join_requests pr WHERE lower(pr.community_slug)=lower(c.slug) AND pr.status='PENDING') AS pending_requests,
    EXISTS(SELECT 1 FROM pulse_saved_communities sc WHERE lower(sc.community_slug)=lower(c.slug) AND sc.user_id=$1) AS saved
    FROM pulse_communities c LEFT JOIN pulse_community_members m ON lower(m.community_slug)=lower(c.slug)
    WHERE ($2::text IS NULL OR c.name ILIKE $2 OR c.title ILIKE $2 OR c.description ILIKE $2 OR c.category ILIKE $2 OR c.city ILIKE $2)
    AND ($3::boolean IS NOT TRUE OR EXISTS(SELECT 1 FROM pulse_community_members j WHERE lower(j.community_slug)=lower(c.slug) AND j.user_id=$1))
    AND ($5::text IS NULL
      OR lower(trim(regexp_replace(COALESCE(c.city,''),'\\s+',' ','g')))=lower($5)
      OR lower(trim(regexp_replace(COALESCE(c.category,''),'\\s+',' ','g')))=lower($5)
      OR c.slug ILIKE $6 OR c.name ILIKE $6 OR c.title ILIKE $6 OR c.description ILIKE $6)
    GROUP BY c.id ORDER BY ${order} LIMIT $4`,
    [req.user?.id ?? null, like, tab === "joined", parseLimit(req.query.limit, 100), city, cityLike]);
  if (tab === "city") return ok(res, { items: r.rows, city, cityMissing: false });
  ok(res, r.rows);
});
router.post("/pulse/communities", authenticate, async (req: Request, res: Response) => {
  const err = validateCommunityInput(req.body ?? {});
  if (err) return res.status(400).json({ success: false, message: err });
  if (!(await guard(res))) return;
  const name = String(req.body.name ?? req.body.title).trim();
  const slug = slugifyCommunity(req.body.slug ?? name);
  if (slug.length < 2) return res.status(400).json({ success: false, message: "Hub name needs at least 2 letters or numbers" });
  const title = String(req.body.title ?? name).trim().slice(0, 80);
  const category = String(req.body.category ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
  const city = normalizeCity(req.body.city ?? req.user!.city);
  if (!isValidHubImageUrl(req.body.avatarUrl ?? req.body.avatar_url)) return res.status(400).json({ success: false, message: "Hub profile pic must be an uploaded image" });
  if (!isValidHubImageUrl(req.body.bannerUrl ?? req.body.banner_url)) return res.status(400).json({ success: false, message: "Hub banner must be an uploaded image" });
  try {
    const r = await pool.query(`INSERT INTO pulse_communities (slug,name,title,description,category,city,creator_id,avatar_url,banner_url) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,slug,name,title,description,category,city,creator_id,avatar_url,banner_url,created_at`,
      [slug, `h/${slug}`, title, String(req.body.description ?? "").slice(0, 1000), category, city, req.user!.id,
       normalizeHubImageUrl(req.body.avatarUrl ?? req.body.avatar_url), normalizeHubImageUrl(req.body.bannerUrl ?? req.body.banner_url)]);
    await pool.query(`INSERT INTO pulse_community_members (community_slug,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [slug, req.user!.id]);
    ok(res, { ...r.rows[0], members: 1, joined: true, requested: false });
  } catch (e: any) {
    if (e?.code === "23505") return res.status(409).json({ success: false, message: "A hub with that name already exists" });
    throw e;
  }
});
router.patch("/pulse/communities/:id", authenticate, async (req: Request, res: Response) => {
  const err = validateCommunityInput({ title: req.body?.title ?? "Hub", description: req.body?.description, category: req.body?.category, city: req.body?.city });
  if (err) return res.status(400).json({ success: false, message: err });
  if (!(await guard(res))) return;
  const c = await findCommunity(String(req.params.id));
  if (!c) return res.status(404).json({ success: false, message: "Hub not found" });
  if (c.creator_id !== req.user!.id && req.user!.role !== "ADMIN") return res.status(403).json({ success: false, message: "Only the hub creator or an admin can edit it" });
  const title = req.body?.title != null ? String(req.body.title).trim() : c.title;
  const description = req.body?.description != null ? String(req.body.description) : c.description;
  const category = req.body?.category != null ? String(req.body.category).trim().replace(/\s+/g, " ").slice(0, 60) : (c.category ?? "");
  const city = req.body?.city !== undefined ? normalizeCity(req.body.city) : normalizeCity(c.city);
  if (title.length < 3 || title.length > 80) return res.status(400).json({ success: false, message: "Title must be 3-80 characters" });
  if (description.length > 1000) return res.status(400).json({ success: false, message: "Description is too long" });
  const avatarIn = req.body?.avatarUrl !== undefined ? req.body.avatarUrl : req.body?.avatar_url;
  const bannerIn = req.body?.bannerUrl !== undefined ? req.body.bannerUrl : req.body?.banner_url;
  if (avatarIn !== undefined && !isValidHubImageUrl(avatarIn)) return res.status(400).json({ success: false, message: "Hub profile pic must be an uploaded image" });
  if (bannerIn !== undefined && !isValidHubImageUrl(bannerIn)) return res.status(400).json({ success: false, message: "Hub banner must be an uploaded image" });
  const avatarUrl = avatarIn !== undefined ? normalizeHubImageUrl(avatarIn) : (c.avatar_url ?? null);
  const bannerUrl = bannerIn !== undefined ? normalizeHubImageUrl(bannerIn) : (c.banner_url ?? null);
  const r = await pool.query(`UPDATE pulse_communities SET title=$2,description=$3,category=$4,city=$5,avatar_url=$6,banner_url=$7,updated_at=now() WHERE id=$1 RETURNING id,slug,name,title,description,category,city,creator_id,avatar_url,banner_url`, [c.id, title, description, category, city, avatarUrl, bannerUrl]);
  ok(res, r.rows[0]);
});
router.delete("/pulse/communities/:id", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const c = await findCommunity(String(req.params.id));
  if (!c) return res.status(404).json({ success: false, message: "Hub not found" });
  if (c.creator_id !== req.user!.id && req.user!.role !== "ADMIN") return res.status(403).json({ success: false, message: "Only the hub creator or an admin can delete it" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`UPDATE pulse_posts SET status='REMOVED' WHERE community_slug=$1`, [c.slug]);
    await client.query(`DELETE FROM pulse_community_join_requests WHERE community_slug=$1`, [c.slug]);
    await client.query(`DELETE FROM pulse_community_members WHERE community_slug=$1`, [c.slug]);
    await client.query(`DELETE FROM pulse_communities WHERE id=$1`, [c.id]);
    await client.query("COMMIT");
  } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
  await audit(pool as unknown as Db, req.user!.id, "COMMUNITY_DELETED", "COMMUNITY", c.slug, {});
  ok(res, { slug: c.slug, deleted: true });
});
router.post("/pulse/communities/:id/leave", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const c = await findCommunity(String(req.params.id));
  if (!c) return res.status(404).json({ success: false, message: "Hub not found" });
  await pool.query(`DELETE FROM pulse_community_members WHERE community_slug=$1 AND user_id=$2`, [c.slug, req.user!.id]);
  await pool.query(`DELETE FROM pulse_community_join_requests WHERE community_slug=$1 AND user_id=$2 AND status='PENDING'`, [c.slug, req.user!.id]);
  ok(res, { slug: c.slug, joined: false, requested: false, status: null });
});

// ---- Reports ----
router.post("/pulse/reports", authenticate, async (req: Request, res: Response) => {
  const err = validateReportInput(req.body ?? {});
  if (err) return res.status(400).json({ success: false, message: err });
  if (!(await guard(res))) return;
  const targetType = String(req.body.targetType).toUpperCase();
  const targetId = String(req.body.targetId).trim();
  const table: Record<string, string> = { POST: "pulse_posts", COMMENT: "pulse_comments", USER: "users", MISSION: "pulse_missions" };
  if (targetType === "COMMUNITY") {
    if (!(await findCommunity(targetId))) return res.status(404).json({ success: false, message: "Hub not found" });
  } else {
    if (!isUuid(targetId)) return res.status(400).json({ success: false, message: "targetId must be a valid id" });
    const t = await pool.query(`SELECT id FROM ${table[targetType]} WHERE id=$1`, [targetId]);
    if (!t.rows[0]) return res.status(404).json({ success: false, message: "Reported item not found" });
  }
  const dup = await pool.query(`SELECT id FROM pulse_reports WHERE reporter_id=$1 AND target_type=$2 AND target_id=$3 AND status='OPEN'`, [req.user!.id, targetType, targetId]);
  if (dup.rows[0]) return res.status(409).json({ success: false, message: "You already reported this. Our team is reviewing it." });
  const r = await pool.query(`INSERT INTO pulse_reports (reporter_id,target_type,target_id,reason) VALUES ($1,$2,$3,$4) RETURNING id,status,created_at`,
    [req.user!.id, targetType, targetId, String(req.body.reason).trim()]);
  ok(res, r.rows[0]);
});

// ---- Missions list (filters + matching), Explore, message thread, disputes ----
router.get("/pulse/missions", optionalAuth, async (req: Request, res: Response) => {
  const tabFilter = missionTabFilter(req.query.tab);
  if (!tabFilter) return res.status(400).json({ success: false, message: "tab must be all, online, field, surveys or app-testing" });
  if (!(await guard(res))) return;
  const limit = parseLimit(req.query.limit, 50);
  const q = String(req.query.q ?? "").trim();
  const category = req.query.category ? String(req.query.category) : null;
  const location = req.query.location ? String(req.query.location).trim().slice(0, 100) : null;
  const minReward = Math.max(0, Math.floor(Number(req.query.minReward)) || 0);
  const sort = String(req.query.sort ?? "newest");
  const order = sort === "reward_desc" ? "m.reward_inr DESC,m.created_at DESC"
    : sort === "reward_asc" ? "m.reward_inr ASC,m.created_at DESC"
    : sort === "deadline" ? "m.deadline ASC NULLS LAST,m.created_at DESC"
    : "m.created_at DESC";
  const like = q ? `%${q.replace(/[\\%_]/g, "\\$&")}%` : null;
  const r = await pool.query(`SELECT m.id,m.title,m.description,m.business_name AS business,m.business_user_id,m.reward_inr AS reward,m.slots,m.slots_filled,m.location,m.category,m.status,m.deadline,m.min_grit_score,m.campaign_type,m.type_config,m.cover_url,m.created_at,
    (SELECT COUNT(*)::int FROM pulse_submissions s WHERE s.mission_id=m.id) AS submissions,
    EXISTS(SELECT 1 FROM pulse_saved_missions sm WHERE sm.mission_id=m.id AND sm.user_id=$8) AS saved_by_me,
    EXISTS(SELECT 1 FROM pulse_submissions ms WHERE ms.mission_id=m.id AND ms.user_id=$8) AS joined_by_me
    FROM pulse_missions m WHERE m.status='OPEN' AND (m.deadline IS NULL OR m.deadline>now()) AND ${availableMissionSql('m','$8')}
    AND ($1::text IS NULL OR m.title ILIKE $1 OR m.description ILIKE $1 OR m.business_name ILIKE $1)
    AND ($2::text IS NULL OR lower(m.category)=lower($2)) AND m.reward_inr>=$3
    AND ($5::text IS NULL OR m.location ILIKE $5)
    AND ($6::text IS NULL OR ($6='online' AND m.campaign_type='Online') OR ($6='field' AND m.campaign_type='Field (On-site)')
      OR ($6='surveys' AND m.campaign_type='Survey') OR ($6='app-testing' AND m.campaign_type='App Testing'))
    AND ($7::text[] IS NULL OR lower(m.category)=ANY($7))
    ORDER BY ${order} LIMIT $4`, [like, category, minReward, limit, location ? `%${location.replace(/[\\%_]/g, "\\$&")}%` : null,
      (["online","field","surveys","app-testing"].includes(String(req.query.tab ?? "").toLowerCase()) ? String(req.query.tab).toLowerCase() : tabFilter.location),
      null, req.user?.id ?? null]);
  let missions = r.rows;
  if (req.user) {
    const u = await pool.query(`SELECT skills_offered FROM users WHERE id=$1`, [req.user.id]);
    const skills: string[] = u.rows[0]?.skills_offered ?? [];
    missions = missions.map((m: any) => ({ ...m, matchScore: missionMatchScore(skills, m) }));
    if (sort === "match") missions.sort((a: any, b: any) => b.matchScore - a.matchScore || b.reward - a.reward);
  }
  // Earn stat cards: open count, typical (median) reward, local count, approval rates.
  const city = location || req.user?.city || null;
  const statsRow = await pool.query(`SELECT
    COUNT(*)::int AS open_missions,
    COALESCE(percentile_cont(0.5) WITHIN GROUP (ORDER BY reward_inr),0)::int AS typical_reward,
    COUNT(*) FILTER (WHERE lower(location) NOT LIKE '%online%')::int AS field_missions,
    COUNT(*) FILTER (WHERE $1::text IS NOT NULL AND location ILIKE $1)::int AS local_missions
    FROM pulse_missions WHERE status='OPEN' AND (deadline IS NULL OR deadline>now()) AND ${availableMissionSql('pulse_missions','$2')}`,
    [city ? `%${city.replace(/[\\%_]/g, "\\$&")}%` : null, req.user?.id ?? null]);
  const rates = await pool.query(`SELECT
    COUNT(*) FILTER (WHERE status='APPROVED')::int AS approved, COUNT(*) FILTER (WHERE status='REJECTED')::int AS rejected,
    COUNT(*) FILTER (WHERE status='APPROVED' AND user_id=$1)::int AS my_approved, COUNT(*) FILTER (WHERE status='REJECTED' AND user_id=$1)::int AS my_rejected
    FROM pulse_submissions`, [req.user?.id ?? null]);
  ok(res, { missions, stats: { openMissions: statsRow.rows[0].open_missions, typicalReward: statsRow.rows[0].typical_reward,
    localMissions: city ? statsRow.rows[0].local_missions : statsRow.rows[0].field_missions, localCity: city,
    fieldMissions: statsRow.rows[0].field_missions,
    approved: rates.rows[0].approved, rejected: rates.rows[0].rejected,
    myApproved: req.user ? rates.rows[0].my_approved : null, myRejected: req.user ? rates.rows[0].my_rejected : null,
    approvalRate: pctOrNull(rates.rows[0].approved, rates.rows[0].rejected),
    myApprovalRate: req.user ? pctOrNull(rates.rows[0].my_approved, rates.rows[0].my_rejected) : null } });
});
router.get("/pulse/explore", optionalAuth, async (req: Request, res: Response) => {
  const tab = String(req.query.tab ?? "foryou").toLowerCase().replace(/[-_\s]/g, "");
  if (!(EXPLORE_TABS as readonly string[]).includes(tab)) return res.status(400).json({ success: false, message: `tab must be one of ${EXPLORE_TABS.join(", ")}` });
  if (!(await guard(res))) return;
  const data = await exploreData(req.user?.id ?? null, String(req.query.q ?? "").trim().slice(0, 100));
  if (tab === "foryou") return ok(res, data);
  ok(res, { tab, posts: tab === "posts" ? data.posts : [], people: tab === "people" ? data.people : [],
    communities: tab === "communities" ? data.communities : [], missions: tab === "missions" ? data.missions : [],
    trendingPosts: data.trendingPosts, stories: data.stories });
});
router.get("/pulse/messages/:userId", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  if (!isUuid(req.params.userId)) return res.status(404).json({ success: false, message: "User not found" });
  const other = await pool.query(`SELECT id,TRIM(CONCAT(first_name,' ',last_name)) AS name,profile_photo AS avatar,last_seen_at,(SELECT ps.prefs FROM pulse_settings ps WHERE ps.user_id=users.id) AS prefs FROM users WHERE id=$1 AND is_active=true`, [req.params.userId]);
  if (!other.rows[0]) return res.status(404).json({ success: false, message: "User not found" });
  const limit = parseLimit(req.query.limit, 200);
  const r = await pool.query(`SELECT m.id,m.sender_id,m.recipient_id,m.body,m.attachment,m.reply_to_id,m.forwarded,m.read_at,m.created_at,
      p.body AS reply_body,p.attachment AS reply_attachment,p.sender_id AS reply_sender_id,
      COALESCE((SELECT json_agg(json_build_object('reaction',x.reaction,'count',x.count,'mine',x.mine) ORDER BY x.first_at)
        FROM (SELECT reaction,COUNT(*)::int AS count,BOOL_OR(user_id=$1) AS mine,MIN(created_at) AS first_at
              FROM pulse_message_reactions WHERE message_id=m.id GROUP BY reaction) x),'[]'::json) AS reactions
    FROM pulse_messages m LEFT JOIN pulse_messages p ON p.id=m.reply_to_id
    WHERE (m.sender_id=$1 AND m.recipient_id=$2) OR (m.sender_id=$2 AND m.recipient_id=$1) ORDER BY m.created_at DESC LIMIT $3`,
    [req.user!.id, req.params.userId, limit]);
  await pool.query(`UPDATE pulse_messages SET read_at=now() WHERE sender_id=$2 AND recipient_id=$1 AND read_at IS NULL`, [req.user!.id, req.params.userId]);
  const unread=await pool.query(`SELECT COUNT(*)::int AS n FROM pulse_messages WHERE recipient_id=$1 AND read_at IS NULL`,[req.user!.id]);
  const mine=await messagePrivacy(req.user!.id);const otherPriv=mergePulseSettings(other.rows[0].prefs).privacy;
  const receipts=mine.showReadReceipts&&otherPriv.showReadReceipts;
  const {prefs:_p,last_seen_at:_ls,...otherSafe}=other.rows[0];
  ok(res, { other: {...otherSafe,...presenceFields(other.rows[0].last_seen_at,mine.showOnlineStatus&&otherPriv.showOnlineStatus)},
    messages: r.rows.reverse().map((m:any)=>({...m,read_at:receipts?m.read_at:null})), unreadMessages: unread.rows[0].n });
});
router.post("/pulse/disputes", authenticate, async (req: Request, res: Response) => {
  const reason = String(req.body?.reason ?? "").trim();
  if (!isUuid(req.body?.submissionId)) return res.status(400).json({ success: false, message: "Valid submissionId is required" });
  if (reason.length < 5 || reason.length > 1000) return res.status(400).json({ success: false, message: "Reason must be 5-1000 characters" });
  if (!(await guard(res))) return;
  const s = await pool.query(`SELECT s.user_id,m.business_user_id,m.title FROM pulse_submissions s JOIN pulse_missions m ON m.id=s.mission_id WHERE s.id=$1`, [req.body.submissionId]);
  if (!s.rows[0]) return res.status(404).json({ success: false, message: "Submission not found" });
  if (req.user!.role !== "ADMIN" && s.rows[0].user_id !== req.user!.id && s.rows[0].business_user_id !== req.user!.id)
    return res.status(403).json({ success: false, message: "Only the contributor or the business can raise a dispute on this submission" });
  const dup = await pool.query(`SELECT id FROM pulse_disputes WHERE submission_id=$1 AND raised_by=$2 AND status='OPEN'`, [req.body.submissionId, req.user!.id]);
  if (dup.rows[0]) return res.status(409).json({ success: false, message: "You already have an open dispute on this submission" });
  const r = await pool.query(`INSERT INTO pulse_disputes (submission_id,raised_by,reason) VALUES ($1,$2,$3) RETURNING id,status,created_at`, [req.body.submissionId, req.user!.id, reason]);
  const otherParty = s.rows[0].user_id === req.user!.id ? s.rows[0].business_user_id : s.rows[0].user_id;
  if (otherParty) await notify(otherParty, "PULSE_DISPUTE", "Dispute raised", `A dispute was raised on a submission for ${s.rows[0].title}`, "/#business");
  ok(res, r.rows[0]);
});
router.get("/pulse/my-disputes", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const r = await pool.query(`SELECT d.id,d.submission_id,d.reason,d.status,d.resolution,d.refund_inr,d.created_at,m.title FROM pulse_disputes d
    JOIN pulse_submissions s ON s.id=d.submission_id JOIN pulse_missions m ON m.id=s.mission_id
    WHERE d.raised_by=$1 OR s.user_id=$1 OR m.business_user_id=$1 ORDER BY d.created_at DESC LIMIT 50`, [req.user!.id]);
  ok(res, r.rows);
});

// ---- Business profile / team / billing / subscription ----
const PROFILE_SELECT = `SELECT id,owner_user_id,brand_name,description,website,city,logo_url,category,gstin,verification_status,created_at,updated_at FROM pulse_business_profiles`;
async function activeSubscription(userId: string, db: Db = pool as unknown as Db) {
  const r = await db.query(`SELECT id,plan,amount_inr,status,starts_at,expires_at FROM pulse_subscriptions WHERE user_id=$1 AND status='ACTIVE' AND expires_at>now() ORDER BY expires_at DESC LIMIT 1`, [userId]);
  return r.rows[0] ?? null;
}
async function businessPlan(userId: string, db: Db = pool as unknown as Db) {
  const subscription = await activeSubscription(userId, db);
  return { subscription, ...planGate(planTierOf(subscription?.plan)) };
}
function planRequired(res: Response, feature: string) {
  return res.status(403).json({ success: false, code: "PLAN_REQUIRED",
    message: `${feature} is a Business Pro feature. Upgrade in Business > Billing to unlock it.` });
}
async function myProfile(userId: string) {
  const r = await pool.query(`${PROFILE_SELECT} WHERE owner_user_id=$1`, [userId]);
  return r.rows[0] ?? null;
}
function validateBusinessInput(b: Record<string, unknown>, partial = false): string | null {
  const brand = String(b.brandName ?? b.business ?? "").trim();
  if ((!partial || b.brandName !== undefined || b.business !== undefined) && (brand.length < 2 || brand.length > 120)) return "Brand name must be 2-120 characters";
  if (b.description && String(b.description).length > 1000) return "Description is too long";
  if (b.website && !normalizePublicUrl(b.website)) return "Website must be a valid link, like example.in";
  if (b.logoUrl && !isValidMediaUrl(b.logoUrl)) return "Logo must be an uploaded image url";
  if (b.category != null && String(b.category).trim().length > 60) return "Category is too long";
  if (b.gstin != null && String(b.gstin).trim() && !/^[0-9A-Z]{15}$/.test(String(b.gstin).trim().toUpperCase()))
    return "GSTIN must be 15 letters/numbers";
  return null;
}
router.get("/pulse/business/profile", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  ok(res, { profile: await myProfile(req.user!.id) });
});
router.post("/pulse/business/profile", authenticate, async (req: Request, res: Response) => {
  const err = validateBusinessInput(req.body ?? {});
  if (err) return res.status(400).json({ success: false, message: err });
  if (!(await guard(res))) return;
  if (await myProfile(req.user!.id)) return res.status(409).json({ success: false, message: "You already have a business profile. Edit it instead." });
  const brand = String(req.body.brandName ?? req.body.business).trim();
  try {
    const r = await pool.query(`INSERT INTO pulse_business_profiles (owner_user_id,brand_name,brand_name_lower,description,website,city,logo_url,category,gstin) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id,owner_user_id,brand_name,description,website,city,logo_url,category,gstin,verification_status,created_at`,
      [req.user!.id, brand, brand.toLowerCase(), String(req.body.description ?? ""), (req.body.website ? normalizePublicUrl(req.body.website) : null), req.body.city ?? null, req.body.logoUrl ?? null, req.body.category != null ? String(req.body.category).trim().slice(0,60) || null : null, req.body.gstin != null ? String(req.body.gstin).trim().toUpperCase() || null : null]);
    ok(res, { profile: r.rows[0] });
  } catch (e: any) {
    if (e?.code === "23505") return res.status(409).json({ success: false, message: "That brand name is already registered by another business", code: "BRAND_NAME_TAKEN" });
    throw e;
  }
});
router.patch("/pulse/business/profile", authenticate, async (req: Request, res: Response) => {
  const err = validateBusinessInput(req.body ?? {}, true);
  if (err) return res.status(400).json({ success: false, message: err });
  if (!(await guard(res))) return;
  const profile = await myProfile(req.user!.id);
  if (!profile) return res.status(404).json({ success: false, message: "No business profile yet. Create one first.", code: "BUSINESS_PROFILE_REQUIRED" });
  const brand = req.body.brandName !== undefined || req.body.business !== undefined ? String(req.body.brandName ?? req.body.business).trim() : profile.brand_name;
  try {
    const r = await pool.query(`UPDATE pulse_business_profiles SET brand_name=$2,brand_name_lower=$3,description=$4,website=$5,city=$6,logo_url=$7,category=$8,gstin=$9,
      verification_status=CASE WHEN $3<>brand_name_lower THEN 'PENDING' ELSE verification_status END,updated_at=now() WHERE id=$1
      RETURNING id,owner_user_id,brand_name,description,website,city,logo_url,category,gstin,verification_status,updated_at`,
      [profile.id, brand, brand.toLowerCase(),
       req.body.description !== undefined ? String(req.body.description) : profile.description,
       req.body.website !== undefined ? (req.body.website ? normalizePublicUrl(req.body.website) : null) : profile.website,
       req.body.city !== undefined ? req.body.city : profile.city,
       req.body.logoUrl !== undefined ? req.body.logoUrl : profile.logo_url,
       req.body.category !== undefined ? (req.body.category == null ? null : String(req.body.category).trim().slice(0,60) || null) : profile.category ?? null,
       req.body.gstin !== undefined ? (req.body.gstin == null ? null : String(req.body.gstin).trim().toUpperCase() || null) : profile.gstin ?? null]);
    ok(res, { profile: r.rows[0] });
  } catch (e: any) {
    if (e?.code === "23505") return res.status(409).json({ success: false, message: "That brand name is already registered by another business", code: "BRAND_NAME_TAKEN" });
    throw e;
  }
});
const TEAM_INVITE_SELECT = `SELECT i.id,i.business_profile_id,i.email,i.role,i.status,i.invited_by,i.accepted_user_id,
  i.expires_at,i.last_sent_at,i.responded_at,i.created_at,i.updated_at,p.brand_name,p.owner_user_id,
  TRIM(CONCAT(u.first_name,' ',u.last_name)) AS inviter_name
  FROM pulse_business_team_invites i
  JOIN pulse_business_profiles p ON p.id=i.business_profile_id
  JOIN users u ON u.id=i.invited_by`;
function inviteView(row: any) {
  const expired = row.status === "PENDING" && teamInviteExpired(row.expires_at);
  return { id: row.id, email: row.email, role: row.role,
    status: expired ? "EXPIRED" : row.status, brandName: row.brand_name,
    inviterName: row.inviter_name, expiresAt: row.expires_at,
    lastSentAt: row.last_sent_at, createdAt: row.created_at };
}
async function sendTeamInviteMail(row: any, token: string): Promise<boolean> {
  const appUrl = (process.env.APP_URL || "https://www.gritandgigs.in").replace(/\/+$/, "");
  try {
    return await sendPulseTeamInviteEmail(row.email, {
      brandName: row.brand_name, inviterName: row.inviter_name || "A business owner",
      role: row.role, inviteUrl: `${appUrl}/?team_invite=${encodeURIComponent(token)}`,
      expiresAt: row.expires_at,
    });
  } catch (e) { logger.warn({ err: e }, "pulse team invite email"); return false; }
}
async function expireStaleTeamInvites(profileId?: string) {
  if (profileId) await pool.query(`UPDATE pulse_business_team_invites SET status='EXPIRED',updated_at=now()
    WHERE business_profile_id=$1 AND status='PENDING' AND expires_at<=now()`, [profileId]);
}
router.get("/pulse/business/team", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const profile = await myProfile(req.user!.id);
  const memberOf = profile ?? (await pool.query(`SELECT p.* FROM pulse_business_profiles p JOIN pulse_business_team t ON t.business_profile_id=p.id WHERE t.user_id=$1 LIMIT 1`, [req.user!.id])).rows[0];
  const plan = await businessPlan(memberOf?.owner_user_id ?? req.user!.id);
  if (!memberOf) return ok(res, { profile: null, team: [], invites: [], isOwner: false, seatsUsed: 0, planTier: plan.tier, isPro: plan.isPro, teamLimit: plan.limits.teamMembers });
  await expireStaleTeamInvites(memberOf.id);
  const r = await pool.query(`SELECT t.user_id,t.role,t.created_at,TRIM(CONCAT(u.first_name,' ',u.last_name)) AS name,u.email,u.profile_photo AS avatar
    FROM pulse_business_team t JOIN users u ON u.id=t.user_id WHERE t.business_profile_id=$1 ORDER BY t.created_at`, [memberOf.id]);
  const owner = await pool.query(`SELECT id AS user_id,'OWNER' AS role,TRIM(CONCAT(first_name,' ',last_name)) AS name,email,profile_photo AS avatar FROM users WHERE id=$1`, [memberOf.owner_user_id]);
  const isOwner = memberOf.owner_user_id === req.user!.id;
  const invites = isOwner
    ? (await pool.query(`${TEAM_INVITE_SELECT} WHERE i.business_profile_id=$1 AND i.status='PENDING' ORDER BY i.created_at DESC`, [memberOf.id])).rows.map(inviteView)
    : [];
  const memberRows = r.rows.filter((m: any) => m.user_id !== memberOf.owner_user_id);
  ok(res, { profile: memberOf, team: [...owner.rows, ...memberRows], invites, isOwner,
    seatsUsed: memberRows.length + invites.length,
    planTier: plan.tier, isPro: plan.isPro, teamLimit: plan.limits.teamMembers });
});
router.post("/pulse/business/team", authenticate, async (req: Request, res: Response) => {
  const err = validateTeamInviteInput(req.body ?? {});
  if (err) return res.status(400).json({ success: false, message: err });
  if (!(await guard(res))) return;
  const profile = await myProfile(req.user!.id);
  if (!profile) return res.status(400).json({ success: false, message: "Create a business profile first", code: "BUSINESS_PROFILE_REQUIRED" });
  const email = normalizeInviteEmail(req.body.email);
  const role = normalizeTeamRole(req.body.role)!;
  if (email === normalizeInviteEmail(req.user!.email))
    return res.status(400).json({ success: false, message: "You are already the business owner" });
  await expireStaleTeamInvites(profile.id);
  const existingMember = await pool.query(`SELECT 1 FROM pulse_business_team t JOIN users u ON u.id=t.user_id
    WHERE t.business_profile_id=$1 AND lower(u.email)=$2`, [profile.id, email]);
  if (existingMember.rows[0])
    return res.status(409).json({ success: false, code: "ALREADY_TEAM_MEMBER", message: "That person is already on your team" });
  const duplicate = await pool.query(`SELECT id FROM pulse_business_team_invites
    WHERE business_profile_id=$1 AND lower(email)=$2 AND status='PENDING'`, [profile.id, email]);
  if (duplicate.rows[0])
    return res.status(409).json({ success: false, code: "INVITE_PENDING", inviteId: duplicate.rows[0].id,
      message: "An invite is already pending for that email. Resend or cancel it below." });
  const plan = await businessPlan(req.user!.id);
  const seats = await pool.query(`SELECT
    (SELECT COUNT(*)::int FROM pulse_business_team WHERE business_profile_id=$1 AND user_id<>$2) +
    (SELECT COUNT(*)::int FROM pulse_business_team_invites WHERE business_profile_id=$1 AND status='PENDING' AND expires_at>now()) AS n`, [profile.id, profile.owner_user_id]);
  if (teamLimitReached(plan.tier, Number(seats.rows[0]?.n ?? 0)))
    return res.status(403).json({ success: false, code: "PLAN_LIMIT",
      message: `Your ${plan.isPro ? "Business Pro" : "Free"} plan allows ${plan.limits.teamMembers} invited teammate${plan.limits.teamMembers === 1 ? "" : "s"} (owner not counted) including pending invites. Upgrade to Business Pro in Business > Billing for multiple team members.` });
  const token = crypto.randomBytes(32).toString("base64url");
  let row: any;
  try {
    const inserted = await pool.query(`INSERT INTO pulse_business_team_invites
      (business_profile_id,email,role,token_hash,invited_by,expires_at,last_sent_at)
      VALUES ($1,$2,$3,$4,$5,now()+($6||' days')::interval,now()) RETURNING id`,
      [profile.id, email, role, teamInviteTokenHash(token), req.user!.id, String(TEAM_INVITE_EXPIRY_DAYS)]);
    row = (await pool.query(`${TEAM_INVITE_SELECT} WHERE i.id=$1`, [inserted.rows[0].id])).rows[0];
  } catch (e: any) {
    if (e?.code === "23505") return res.status(409).json({ success: false, code: "INVITE_PENDING",
      message: "An invite is already pending for that email. Resend or cancel it below." });
    throw e;
  }
  const emailSent = await sendTeamInviteMail(row, token);
  ok(res, { invite: inviteView(row), emailSent,
    message: emailSent ? `Invite emailed to ${email}` :
      "Invite created, but the email could not be sent. Check the mail setup, then resend." });
});
router.post("/pulse/business/team/invites/:id/resend", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const profile = await myProfile(req.user!.id);
  if (!profile || !isUuid(req.params.id)) return res.status(404).json({ success: false, message: "Invite not found" });
  await expireStaleTeamInvites(profile.id);
  const token = crypto.randomBytes(32).toString("base64url");
  const updated = await pool.query(`UPDATE pulse_business_team_invites
    SET token_hash=$3,expires_at=now()+($4||' days')::interval,last_sent_at=now(),updated_at=now()
    WHERE id=$1 AND business_profile_id=$2 AND status='PENDING' RETURNING id`,
    [req.params.id, profile.id, teamInviteTokenHash(token), String(TEAM_INVITE_EXPIRY_DAYS)]);
  if (!updated.rows[0]) return res.status(404).json({ success: false, message: "Pending invite not found" });
  const row = (await pool.query(`${TEAM_INVITE_SELECT} WHERE i.id=$1`, [req.params.id])).rows[0];
  const emailSent = await sendTeamInviteMail(row, token);
  ok(res, { invite: inviteView(row), emailSent,
    message: emailSent ? `Invite resent to ${row.email}` :
      "Invite refreshed, but the email could not be sent. Check the mail setup, then resend." });
});
router.delete("/pulse/business/team/invites/:id", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const profile = await myProfile(req.user!.id);
  if (!profile || !isUuid(req.params.id)) return res.status(404).json({ success: false, message: "Invite not found" });
  const r = await pool.query(`UPDATE pulse_business_team_invites SET status='CANCELLED',responded_at=now(),updated_at=now()
    WHERE id=$1 AND business_profile_id=$2 AND status='PENDING' RETURNING id,email`, [req.params.id, profile.id]);
  if (!r.rows[0]) return res.status(404).json({ success: false, message: "Pending invite not found" });
  ok(res, { inviteId: r.rows[0].id, email: r.rows[0].email, cancelled: true });
});
router.get("/pulse/business/team/invite/:token", optionalAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const token = String(req.params.token ?? "");
  if (token.length < 20 || token.length > 200) return res.status(404).json({ success: false, message: "Invite link is invalid" });
  const row = (await pool.query(`${TEAM_INVITE_SELECT} WHERE i.token_hash=$1`, [teamInviteTokenHash(token)])).rows[0];
  if (!row) return res.status(404).json({ success: false, message: "Invite link is invalid or was replaced by a newer invite" });
  if (row.status === "PENDING" && teamInviteExpired(row.expires_at)) {
    await pool.query(`UPDATE pulse_business_team_invites SET status='EXPIRED',updated_at=now() WHERE id=$1 AND status='PENDING'`, [row.id]);
    row.status = "EXPIRED";
  }
  ok(res, { invite: inviteView(row), signedIn: !!req.user,
    emailMatches: req.user ? normalizeInviteEmail(req.user.email) === normalizeInviteEmail(row.email) : null,
    signedInEmail: req.user?.email ?? null });
});
router.post("/pulse/business/team/invite/:token/respond", authenticate, async (req: Request, res: Response) => {
  const action = String(req.body?.action ?? "").toLowerCase();
  if (!["accept", "decline"].includes(action))
    return res.status(400).json({ success: false, message: "Action must be accept or decline" });
  if (!(await guard(res))) return;
  const token = String(req.params.token ?? "");
  if (token.length < 20 || token.length > 200) return res.status(404).json({ success: false, message: "Invite link is invalid" });
  const client = await pool.connect();
  let result: any = null; let failure: { status: number; message: string; code?: string } | null = null;
  try {
    await client.query("BEGIN");
    const row = (await client.query(`${TEAM_INVITE_SELECT} WHERE i.token_hash=$1 FOR UPDATE OF i`, [teamInviteTokenHash(token)])).rows[0];
    if (!row) failure = { status: 404, message: "Invite link is invalid or was replaced by a newer invite" };
    else if (normalizeInviteEmail(req.user!.email) !== normalizeInviteEmail(row.email))
      failure = { status: 403, code: "INVITE_EMAIL_MISMATCH",
        message: `This invite was sent to ${row.email}. Log out and sign in with that email to respond.` };
    else if (row.status !== "PENDING")
      failure = { status: 409, message: `This invite is already ${String(row.status).toLowerCase()}` };
    else if (teamInviteExpired(row.expires_at)) {
      await client.query(`UPDATE pulse_business_team_invites SET status='EXPIRED',updated_at=now() WHERE id=$1`, [row.id]);
      failure = { status: 410, code: "INVITE_EXPIRED", message: "This invite has expired. Ask the business owner to resend it." };
    } else if (action === "decline") {
      await client.query(`UPDATE pulse_business_team_invites SET status='DECLINED',accepted_user_id=$2,responded_at=now(),updated_at=now() WHERE id=$1`,
        [row.id, req.user!.id]);
      result = { invite: { ...inviteView(row), status: "DECLINED" }, declined: true };
    } else {
      await client.query(`INSERT INTO pulse_business_team (business_profile_id,user_id,role) VALUES ($1,$2,$3)
        ON CONFLICT (business_profile_id,user_id) DO UPDATE SET role=$3`,
        [row.business_profile_id, req.user!.id, row.role]);
      await client.query(`UPDATE pulse_business_team_invites SET status='ACCEPTED',accepted_user_id=$2,responded_at=now(),updated_at=now() WHERE id=$1`,
        [row.id, req.user!.id]);
      result = { invite: { ...inviteView(row), status: "ACCEPTED" }, accepted: true, ownerUserId: row.owner_user_id };
    }
    await client.query(failure && failure.code !== "INVITE_EXPIRED" ? "ROLLBACK" : "COMMIT");
  } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
  if (failure) return res.status(failure.status).json({ success: false, code: failure.code, message: failure.message });
  if (result?.accepted) {
    await notify(result.ownerUserId, "PULSE_TEAM", "Team invite accepted",
      `${req.user!.firstName} ${req.user!.lastName} joined ${result.invite.brandName} as ${result.invite.role}`, "/#business");
    delete result.ownerUserId;
  }
  ok(res, result);
});
router.delete("/pulse/business/team/:userId", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const profile = await myProfile(req.user!.id);
  if (!profile) return res.status(404).json({ success: false, message: "No business profile found" });
  if (!isUuid(req.params.userId)) return res.status(404).json({ success: false, message: "Team member not found" });
  const r = await pool.query(`DELETE FROM pulse_business_team WHERE business_profile_id=$1 AND user_id=$2 RETURNING user_id`, [profile.id, req.params.userId]);
  if (!r.rows[0]) return res.status(404).json({ success: false, message: "Team member not found" });
  ok(res, { userId: req.params.userId, removed: true });
});
router.get("/pulse/business/plan", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const [plan, wallet] = await Promise.all([businessPlan(req.user!.id),
    pool.query(`SELECT balance FROM freelance_wallets WHERE user_id=$1`, [req.user!.id])]);
  ok(res, { ...plan, plans: SUBSCRIPTION_PLANS, proPrice: SUBSCRIPTION_PLANS.pro,
    feeTiers: await campaignFeeTiers(), feeLabel: CAMPAIGN_FEE_LABEL, feeNote: CAMPAIGN_FEE_NOTE,
    walletBalance: Number(wallet.rows[0]?.balance ?? 0) });
});
router.get("/pulse/business/billing", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const [profile, sub, ledgerRows, wallet] = await Promise.all([
    myProfile(req.user!.id),
    pool.query(`SELECT id,plan,amount_inr,status,starts_at,expires_at FROM pulse_subscriptions WHERE user_id=$1 AND status='ACTIVE' AND expires_at>now() ORDER BY expires_at DESC LIMIT 1`, [req.user!.id]),
    pool.query(`SELECT id,kind,amount_inr,method,reference,note,campaign_id,mission_id,created_at FROM pulse_ledger WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100`, [req.user!.id]),
    pool.query(`SELECT balance FROM freelance_wallets WHERE user_id=$1`, [req.user!.id]),
  ]);
  const plan = planGate(planTierOf(sub.rows[0]?.plan));
  ok(res, { profile, subscription: sub.rows[0] ?? null, plans: SUBSCRIPTION_PLANS, proPrice: SUBSCRIPTION_PLANS.pro,
    feeTiers: await campaignFeeTiers(), feeLabel: CAMPAIGN_FEE_LABEL, feeNote: CAMPAIGN_FEE_NOTE,
    planTier: plan.tier, isPro: plan.isPro, limits: plan.limits, features: plan.features, featureTable: plan.featureTable,
    walletBalance: Number(wallet.rows[0]?.balance ?? 0), ledger: ledgerRows.rows });
});
router.post("/pulse/business/subscription", authenticate, async (req: Request, res: Response) => {
  const price = subscriptionPrice(req.body?.plan);
  if (!price) return res.status(400).json({ success: false, message: "Plan must be Business Pro (₹999/month) for 30 days" });
  if (!(await guard(res))) return;
  const profile = await myProfile(req.user!.id);
  if (!profile) return res.status(400).json({ success: false, message: "Create a business profile before subscribing", code: "BUSINESS_PROFILE_REQUIRED" });
  const plan = String(req.body.plan).toLowerCase();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const w = await client.query(`SELECT id,balance FROM freelance_wallets WHERE user_id=$1 FOR UPDATE`, [req.user!.id]);
    // Double-submit guard: an identical purchase moments ago is a retry of
    // the same tap, not a second month. Wallet row lock serialises racers.
    const recent = await client.query(`SELECT id FROM pulse_subscriptions WHERE user_id=$1 AND plan=$2 AND amount_inr=$3 AND created_at>now()-interval '2 minutes' ORDER BY created_at DESC LIMIT 1`,
      [req.user!.id, plan, price]);
    if (recent.rows[0]) { await client.query("ROLLBACK"); return res.status(409).json({ success: false, code: "DUPLICATE_PURCHASE", message: "This Business Pro purchase was just completed. Wait a moment before buying again." }); }
    if (!w.rows[0] || Number(w.rows[0].balance) < price) { await client.query("ROLLBACK"); return res.status(400).json({ success: false, message: "Insufficient wallet balance for this plan" }); }
    const debit = await client.query(`UPDATE freelance_wallets SET balance=balance-$2,bonus_balance=GREATEST(0,COALESCE(bonus_balance,0)-$2),total_spent=total_spent+$2,updated_at=now() WHERE id=$1 AND balance>=$2`, [w.rows[0].id, price]);
    if (!debit.rowCount) { await client.query("ROLLBACK"); return res.status(400).json({ success: false, message: "Insufficient wallet balance for this plan" }); }
    const current = await client.query(`SELECT expires_at FROM pulse_subscriptions WHERE user_id=$1 AND status='ACTIVE' AND expires_at>now() ORDER BY expires_at DESC LIMIT 1`, [req.user!.id]);
    const starts = current.rows[0] ? new Date(current.rows[0].expires_at) : new Date();
    const expires = new Date(starts.getTime() + 30 * 24 * 3600 * 1000);
    const r = await client.query(`INSERT INTO pulse_subscriptions (business_profile_id,user_id,plan,amount_inr,starts_at,expires_at) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id,plan,amount_inr,status,starts_at,expires_at`,
      [profile.id, req.user!.id, plan, price, starts, expires]);
    await ledger(client as unknown as Db, { userId: req.user!.id, kind: "SUBSCRIPTION", amount: -price, method: "wallet", reference: r.rows[0].id, note: `${plan} plan, 30 days` });
    await client.query("COMMIT");
    ok(res, { subscription: r.rows[0] });
  } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
});

// ---- Campaign edit / close+refund / analytics / CSV ----
async function ownCampaign(req: Request, res: Response, allowTeam = false) {
  if (!isUuid(req.params.id)) { res.status(404).json({ success: false, message: "Campaign not found" }); return null; }
  const r = await pool.query(`SELECT c.*,m.title,m.description,m.category,m.reward_inr,m.slots,m.slots_filled,m.location,m.deadline,m.min_grit_score,m.escrow_inr,m.campaign_type,m.type_config,m.cover_url,m.status AS mission_status
    FROM pulse_campaigns c LEFT JOIN pulse_missions m ON m.id=c.mission_id WHERE c.id=$1`, [req.params.id]);
  if (!r.rows[0]) { res.status(404).json({ success: false, message: "Campaign not found" }); return null; }
  if (r.rows[0].business_user_id !== req.user!.id && req.user!.role !== "ADMIN"
      && !(allowTeam && await teamRoleForBusiness(req.user!.id, r.rows[0].business_user_id))) {
    res.status(403).json({ success: false, message: "Only the campaign owner or an admin can do this" }); return null; }
  return r.rows[0];
}
router.patch("/pulse/campaigns/:id", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const c = await ownCampaign(req, res); if (!c) return;
  if (c.status !== "PENDING_PAYMENT" || c.payment_status !== "UNPAID")
    return res.status(409).json({ success: false, message: "Only an unpaid campaign can be edited. Close it to refund unused escrow instead." });
  const merged = { title: req.body?.title ?? c.title, reward: req.body?.reward ?? c.reward_inr, slots: req.body?.slots ?? c.slots };
  const err = validateMissionInput(merged);
  if (err) return res.status(400).json({ success: false, message: err });
  const minGrit = req.body?.minGritScore !== undefined ? Math.floor(Number(req.body.minGritScore)) : c.min_grit_score;
  if (!Number.isInteger(minGrit) || minGrit < 0 || minGrit > 900) return res.status(400).json({ success: false, message: "minGritScore must be 0-900" });
  const deadline = req.body?.deadline !== undefined ? (req.body.deadline ? new Date(req.body.deadline) : null) : c.deadline;
  if (deadline && (Number.isNaN(new Date(deadline).getTime()) || new Date(deadline) <= new Date())) return res.status(400).json({ success: false, message: "Deadline must be in the future" });
  if (usesAdvancedTargeting({ minGritScore: minGrit, audience: req.body?.audience }) && !(await businessPlan(c.business_user_id)).isPro)
    return planRequired(res, "Advanced audience targeting (target audience / minimum GritScore)");
  if (!isValidCoverUrl(req.body?.coverUrl ?? req.body?.cover_url))
    return res.status(400).json({ success: false, message: "Cover image must be an uploaded image" });
  const coverUrl = req.body?.coverUrl !== undefined || req.body?.cover_url !== undefined
    ? normalizeCoverUrl(req.body?.coverUrl ?? req.body?.cover_url) : (c.cover_url ?? null);
  const ownerPlan = await businessPlan(c.business_user_id);
  const pricing = campaignPricing(merged.reward, merged.slots, ownerPlan.isPro, await campaignFeeTiers());
  const budget = pricing.total;
  const feeTotal = pricing.fee;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const lock = await client.query(`SELECT status,payment_status FROM pulse_campaigns WHERE id=$1 FOR UPDATE`, [c.id]);
    if (!lock.rows[0] || lock.rows[0].status !== "PENDING_PAYMENT" || lock.rows[0].payment_status !== "UNPAID") {
      await client.query("ROLLBACK");
      return res.status(409).json({ success: false, message: "Only an unpaid campaign can be edited." });
    }
    await client.query(`UPDATE pulse_missions SET title=$2,description=$3,category=$4,reward_inr=$5,slots=$6,location=$7,deadline=$8,min_grit_score=$9,cover_url=$10 WHERE id=$1`,
      [c.mission_id, String(merged.title).trim(), req.body?.description !== undefined ? String(req.body.description) : c.description,
       req.body?.category !== undefined ? String(req.body.category) : c.category, Number(merged.reward), Number(merged.slots),
       req.body?.location !== undefined ? String(req.body.location) : c.location, deadline, minGrit, coverUrl]);
    await client.query(`UPDATE pulse_campaigns SET name=$2,budget_inr=$3,platform_fee_pct=$4,platform_fee_inr=$5,platform_fee_plan=$6 WHERE id=$1`, [c.id, String(merged.title).trim(), budget, pricing.pct, feeTotal, ownerPlan.isPro ? "pro" : "free"]);
    await client.query("COMMIT");
  } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
  ok(res, { campaignId: c.id, missionId: c.mission_id, title: String(merged.title).trim(), reward: Number(merged.reward), slots: Number(merged.slots), budget, ...feeBreakdown(pricing, ownerPlan.isPro), status: c.status, cover_url: coverUrl });
});

/** Close a campaign and refund unused escrow. Razorpay-paid escrow is refunded
 *  through the Razorpay refund API when keys are configured (and not live-key
 *  blocked); otherwise the amount is credited to the business wallet and the
 *  ledger note says exactly that. Never records a fake gateway refund. */
type CloseResult = { error: 404 | 409; message: string } | { campaignId: string; status: string; refunded: number; refundMethod: string; note: string };
async function closeCampaign(campaignId: string, actorId: string): Promise<CloseResult> {
  const client = await pool.connect();
  let escrow = 0, walletPart = 0, razorpayPart = 0, ownerId = "", missionId: string | null = null;
  let gatewayPaymentId: string | null = null;
  try {
    await client.query("BEGIN");
    // Lock campaign and mission separately: FOR UPDATE cannot be applied
    // to the nullable side of a LEFT JOIN (that made close always 500).
    const c = await client.query(`SELECT id,business_user_id,mission_id,status,payment_status,platform_fee_pct,
      COALESCE(wallet_reserved_inr,0) AS wallet_reserved_inr
      FROM pulse_campaigns WHERE id=$1 FOR UPDATE`, [campaignId]);
    if (!c.rows[0]) { await client.query("ROLLBACK"); return { error: 404 as const, message: "Campaign not found" }; }
    if (c.rows[0].mission_id) {
      const m = await client.query(`SELECT escrow_inr,title FROM pulse_missions WHERE id=$1 FOR UPDATE`, [c.rows[0].mission_id]);
      c.rows[0].escrow_inr = m.rows[0]?.escrow_inr ?? 0;
      c.rows[0].title = m.rows[0]?.title ?? null;
    }
    if (c.rows[0].status === "CLOSED") { await client.query("ROLLBACK"); return { error: 409 as const, message: "Campaign is already closed" }; }
    const inReview = await client.query(`SELECT COUNT(*)::int AS n FROM pulse_submissions WHERE mission_id=$1 AND status='IN_REVIEW'`, [c.rows[0].mission_id]);
    const rewardRow = await client.query(`SELECT reward_inr FROM pulse_missions WHERE id=$1`, [c.rows[0].mission_id]);
    const feePerSlot = c.rows[0].platform_fee_pct == null ? 0
      : feePerApproval(rewardRow.rows[0]?.reward_inr ?? 0, c.rows[0].platform_fee_pct);
    const reservedForReview = Math.min(Math.max(0, Number(c.rows[0].escrow_inr ?? 0)),
      Number(inReview.rows[0]?.n ?? 0) * (Number(rewardRow.rows[0]?.reward_inr ?? 0) + feePerSlot));
    escrow = Math.max(0, Number(c.rows[0].escrow_inr ?? 0) - reservedForReview);
    ownerId = c.rows[0].business_user_id; missionId = c.rows[0].mission_id;
    const pays = await client.query(`SELECT method,amount_inr,gateway_payment_id FROM pulse_payments
      WHERE campaign_id=$1 AND status='PAID' ORDER BY created_at`, [campaignId]);
    const walletPaid = pays.rows.filter((x: any) => x.method === "wallet")
      .reduce((a: number, x: any) => a + Number(x.amount_inr), 0);
    const razorpayPaid = pays.rows.filter((x: any) => x.method === "razorpay")
      .reduce((a: number, x: any) => a + Number(x.amount_inr), 0);
    gatewayPaymentId = pays.rows.find((x: any) => x.method === "razorpay" && x.gateway_payment_id)?.gateway_payment_id ?? null;
    // Split unused escrow back to its sources: wallet money to wallet,
    // Razorpay money through the gateway (never more than was paid there).
    razorpayPart = Math.min(escrow, razorpayPaid);
    walletPart = Math.round((escrow - razorpayPart) * 100) / 100;
    if (walletPaid <= 0 && razorpayPaid <= 0) { walletPart = escrow; razorpayPart = 0; }
    await client.query(`UPDATE pulse_missions SET status='CLOSED',escrow_inr=$2,payment_status='CLOSED',slots_filled=(SELECT COUNT(*) FROM pulse_submissions WHERE mission_id=$1 AND status IN ('IN_REVIEW','APPROVED')) WHERE id=$1`, [missionId, reservedForReview]);
    await client.query(`UPDATE pulse_submissions SET status='CANCELLED',updated_at=now() WHERE mission_id=$1 AND status='ACCEPTED'`, [missionId]);
    await client.query(`UPDATE pulse_campaigns SET status='CLOSED',payment_status='CLOSED',wallet_reserved_inr=0,closed_at=now(),refunded_inr=COALESCE(refunded_inr,0)+$2 WHERE id=$1`, [campaignId, escrow]);
    await client.query(`UPDATE pulse_payments SET status='CANCELLED',updated_at=now()
      WHERE campaign_id=$1 AND method='razorpay' AND status='PENDING'`, [campaignId]);
    if (walletPart > 0) {
      await client.query(`INSERT INTO freelance_wallets (user_id,balance) VALUES ($1,$2)
        ON CONFLICT (user_id) DO UPDATE SET balance=freelance_wallets.balance+$2,updated_at=now()`, [ownerId, walletPart]);
      await ledger(client as unknown as Db, { userId: ownerId, campaignId, missionId,
        kind: "CAMPAIGN_CLOSE_REFUND", amount: walletPart, method: "wallet",
        note: "Unused campaign escrow credited back to wallet",
        metadata: { escrowInr: escrow, walletInr: walletPart, razorpayInr: razorpayPart } });
    }
    await client.query("COMMIT");
  } catch (e) { try { await client.query("ROLLBACK"); } catch { /* committed */ } throw e; } finally { client.release(); }

  let refundMethod = escrow > 0 ? "wallet" : "none";
  let note = escrow > 0 ? "Unused escrow credited back to wallet" : "No unused escrow to refund";
  if (razorpayPart > 0) {
    const keyId = process.env.RAZORPAY_KEY_ID, secret = process.env.RAZORPAY_KEY_SECRET;
    let gatewayRefunded = false;
    if (gatewayPaymentId && keyId && secret && !razorpayKeyBlocked(keyId, process.env.NODE_ENV)) {
      try {
        const auth = Buffer.from(`${keyId}:${secret}`).toString("base64");
        const rz = await fetch(`https://api.razorpay.com/v1/payments/${gatewayPaymentId}/refunds`, {
          method: "POST", headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/json" },
          body: JSON.stringify({ amount: Math.round(razorpayPart * 100), speed: "normal", notes: { campaignId } }),
        });
        if (rz.ok) { gatewayRefunded = true; const refund = await rz.json() as { id?: string };
          refundMethod = walletPart > 0 ? "wallet+razorpay" : "razorpay";
          note = `Unused escrow refunded${walletPart > 0 ? ` ₹${walletPart} to wallet and` : ""} ₹${razorpayPart} via Razorpay${refund.id ? ` (${refund.id})` : ""}`; }
        else note = "Razorpay refund API failed; credited to wallet instead";
      } catch { note = "Razorpay refund request failed; credited to wallet instead"; }
    } else note = "Razorpay refund unavailable; credited to wallet instead";
    if (!gatewayRefunded) {
      await pool.query(`INSERT INTO freelance_wallets (user_id,balance) VALUES ($1,$2)
        ON CONFLICT (user_id) DO UPDATE SET balance=freelance_wallets.balance+$2,updated_at=now()`, [ownerId, razorpayPart]);
      refundMethod = "wallet";
    }
    await ledger(pool as unknown as Db, { userId: ownerId, campaignId, missionId,
      kind: "CAMPAIGN_CLOSE_REFUND", amount: razorpayPart, method: gatewayRefunded ? "razorpay" : "wallet",
      reference: gatewayPaymentId, note, metadata: { escrowInr: escrow, walletInr: walletPart, razorpayInr: razorpayPart } });
  }
  await audit(pool as unknown as Db, actorId, "CAMPAIGN_CLOSED", "CAMPAIGN", campaignId,
    { refunded: escrow, walletRefunded: walletPart, razorpayRefunded: razorpayPart, refundMethod });
  return { campaignId, status: "CLOSED", refunded: escrow, refundMethod, note };
}
router.post("/pulse/campaigns/:id/close", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const c = await ownCampaign(req, res); if (!c) return;
  const result = await closeCampaign(c.id, req.user!.id);
  if ("error" in result) return res.status(result.error).json({ success: false, message: result.message });
  ok(res, result);
});
router.get("/pulse/campaigns/:id/analytics", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const c = await ownCampaign(req, res, true); if (!c) return;
  const counts = await pool.query(`SELECT status,COUNT(*)::int AS n FROM pulse_submissions WHERE mission_id=$1 GROUP BY status`, [c.mission_id]);
  const surveyEv = (c.campaign_type === "Survey" || c.campaign_type === "Field (On-site)")
    ? (await pool.query(`SELECT evidence FROM pulse_submissions WHERE mission_id=$1 AND status='APPROVED'`, [c.mission_id])).rows.map((r: any) => r.evidence) : [];
  const byStatus: Record<string, number> = {};
  for (const row of counts.rows) byStatus[row.status] = row.n;
  const approved = byStatus.APPROVED ?? 0;
  const plan = await businessPlan(c.business_user_id);
  const basic = { campaignId: c.id, missionId: c.mission_id, title: c.title, status: c.status, paymentStatus: c.payment_status,
    budget: Number(c.budget_inr), reward: c.reward_inr, slots: c.slots, slotsFilled: c.slots_filled,
    surveyResults: c.campaign_type === "Survey" ? surveyResults(c.type_config, surveyEv) : null,
    fieldResults: c.campaign_type === "Field (On-site)" ? fieldResults(c.type_config, surveyEv) : null,
    submissions: byStatus, totalSubmissions: Object.values(byStatus).reduce((a, b) => a + b, 0), approved,
    planTier: plan.tier, isPro: plan.isPro };
  if (!plan.isPro && req.user!.role !== "ADMIN")
    return ok(res, { ...basic, advancedLocked: true,
      advancedMessage: "Advanced analytics and detailed research reports are Business Pro features. Upgrade in Business > Billing." });
  ok(res, { ...basic, advancedLocked: false, escrowRemaining: escrowRemaining(c, approved), refunded: Number(c.refunded_inr ?? 0),
    spent: round2(approved * (Number(c.reward_inr) + (c.platform_fee_pct == null ? 0 : feePerApproval(c.reward_inr, c.platform_fee_pct)))),
    rewardTotal: round2(Number(c.reward_inr ?? 0) * Number(c.slots ?? 0)),
    platformFee: Number(c.platform_fee_inr ?? 0),
    platformFeePct: c.platform_fee_pct == null ? null : Number(c.platform_fee_pct),
    feeLabel: CAMPAIGN_FEE_LABEL, totalPayable: Number(c.budget_inr ?? 0),
    approvalRate: pctOrNull(approved, byStatus.REJECTED ?? 0) });
});
router.get("/pulse/campaigns/:id/report.csv", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const c = await ownCampaign(req, res, true); if (!c) return;
  if (req.user!.role !== "ADMIN" && !(await businessPlan(c.business_user_id)).isPro)
    return planRequired(res, "Exporting detailed research reports");
  // Contributor emails are PII: only the business OWNER (or a platform
  // ADMIN) gets the Email column; team REVIEWER/MEMBER exports omit it.
  const includeEmail = req.user!.role === "ADMIN" || c.business_user_id === req.user!.id;
  const r = await pool.query(`SELECT s.id,TRIM(CONCAT(u.first_name,' ',u.last_name)) AS contributor,
    ('G&G-' || upper(substr(replace(u.id::text,'-',''),1,8))) AS gg_id,u.email,u.city,s.status,s.evidence,
    s.created_at,s.updated_at,s.review_note,m.title,m.campaign_type,m.reward_inr
    FROM pulse_submissions s JOIN pulse_missions m ON m.id=s.mission_id JOIN users u ON u.id=s.user_id
    WHERE s.mission_id=$1 ORDER BY s.created_at LIMIT 5000`, [c.mission_id]);
  const ist = (d: any) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(d)) + " IST";
  const header = ["Campaign", "Campaign type", "Contributor", "GG ID", ...(includeEmail ? ["Email"] : []), "City", "Status",
    "Gross reward (₹)", "Summary (approved only)", "Answers (approved only)", "Result link", "Submitted (IST)", "Updated (IST)", "Review note"];
  const lines = r.rows.map((row: any) => [row.title, row.campaign_type ?? "Online", row.contributor, row.gg_id,
    ...(includeEmail ? [row.email] : []), row.city ?? "", row.status, row.reward_inr, row.status==="APPROVED" ? (row.evidence?.summary ?? "") : "",
    row.status==="APPROVED" ? csvAnswers(row.evidence) : "", row.status==="APPROVED" ? (row.evidence?.link ?? row.evidence?.resultLink ?? "") : "", ist(row.created_at), ist(row.updated_at),
    row.review_note ?? ""].map(csvEscape).join(","));
  res.set("Content-Type", "text/csv; charset=utf-8");
  res.set("Content-Disposition", `attachment; filename="pulse-campaign-report.csv"`);
  // UTF-8 BOM + CRLF so Excel opens Tamil/₹ text correctly.
  res.send("\uFEFF" + [header.map(csvEscape).join(","), ...lines].join("\r\n") + "\r\n");
});

// ---- Razorpay webhook ----
async function razorpayWebhook(req: Request, res: Response) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return res.status(503).json({ success: false, message: "Razorpay webhook secret is not configured on the server" });
  const signature = String(req.headers["x-razorpay-signature"] ?? "");
  const raw = (req as { rawBody?: Buffer }).rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
  if (!verifyWebhookHmac(raw, signature, secret)) return res.status(400).json({ success: false, message: "Invalid webhook signature" });
  if (!(await guard(res))) return;
  const event = String(req.body?.event ?? "");
  const payment = req.body?.payload?.payment?.entity;
  const order = req.body?.payload?.order?.entity;
  const refund = req.body?.payload?.refund?.entity;
  try {
    if ((event === "payment.captured" || event === "order.paid") && (payment?.order_id || order?.id)) {
      const orderId = payment?.order_id ?? order?.id;
      const pay = await pool.query(`SELECT campaign_id,amount_inr,status FROM pulse_payments WHERE gateway_order_id=$1 AND method='razorpay' ORDER BY created_at DESC LIMIT 1`, [orderId]);
      const paidPaise = Number(payment?.amount ?? order?.amount_paid ?? order?.amount ?? 0);
      if (pay.rows[0]?.campaign_id && pay.rows[0].status === "PENDING"
        && paidPaise === Math.round(Number(pay.rows[0].amount_inr) * 100)
        && (!payment?.status || payment.status === "captured"))
        await markCampaignPaid(pay.rows[0].campaign_id, "razorpay", payment?.id ?? null, orderId);
    } else if (event.startsWith("refund.") && refund?.payment_id) {
      const pay = await pool.query(`SELECT campaign_id,mission_id,business_user_id FROM pulse_payments WHERE gateway_payment_id=$1 LIMIT 1`, [refund.payment_id]);
      const dup = refund.id ? await pool.query(`SELECT id FROM pulse_ledger WHERE kind='RAZORPAY_REFUND_EVENT' AND reference=$1 LIMIT 1`, [refund.id]) : { rows: [] };
      if (pay.rows[0] && !dup.rows[0]) await ledger(pool as unknown as Db, { userId: pay.rows[0].business_user_id, campaignId: pay.rows[0].campaign_id, missionId: pay.rows[0].mission_id,
        kind: "RAZORPAY_REFUND_EVENT", amount: Number(refund.amount ?? 0) / 100, method: "razorpay", reference: refund.id ?? null, note: `Webhook ${event}` });
    }
  } catch (e) { logger.error({ err: e, event }, "pulse razorpay webhook"); return res.status(500).json({ success: false, message: "Webhook processing failed" }); }
  res.json({ success: true, received: true });
}
router.post("/pulse/payments/razorpay/webhook", razorpayWebhook);
router.post("/pulse/payments/webhook", razorpayWebhook);

// ---- Wallet screen (balance + transaction history), GritScore screen,
// ---- Business dashboard (stat cards + 7-day chart + recent campaigns) ----
async function walletTransactions(userId: string, limit: number, offset: number, statusFilter: string | null) {
  const [ledgerRows, pending] = await Promise.all([
    pool.query(`SELECT l.id,l.kind,l.amount_inr,l.method,l.reference,l.note,l.metadata,l.mission_id,l.campaign_id,l.created_at,
      m.title AS mission_title, wr.status AS withdrawal_status
      FROM pulse_ledger l LEFT JOIN pulse_missions m ON m.id=l.mission_id
      LEFT JOIN withdrawal_requests wr ON l.kind='WITHDRAWAL' AND wr.id::text=l.reference
      WHERE l.user_id=$1 ORDER BY l.created_at DESC LIMIT 500`, [userId]),
    pool.query(`SELECT s.id,s.created_at,s.updated_at,m.id AS mission_id,m.title,m.reward_inr
      FROM pulse_submissions s JOIN pulse_missions m ON m.id=s.mission_id
      WHERE s.user_id=$1 AND s.status='IN_REVIEW' ORDER BY s.updated_at DESC`, [userId]),
  ]);
  const rows = [
    ...ledgerRows.rows.map((r: any) => {
      const t = ledgerTransaction(r.kind, r.withdrawal_status);
      return { id: r.id, kind: r.kind, title: r.mission_title && r.kind === "MISSION_REWARD" ? r.mission_title : (r.note || t.title),
        status: t.status, amount: Number(r.amount_inr), method: r.method, reference: r.reference, note: r.note, metadata: r.metadata,
        missionId: r.mission_id, campaignId: r.campaign_id, created_at: r.created_at };
    }),
    // Submitted-but-undecided rewards are real pending money, not yet in the ledger.
    ...pending.rows.map((r: any) => ({ id: `pending:${r.id}`, kind: "MISSION_PENDING", title: r.title,
      status: "PENDING", amount: Number(r.reward_inr), method: "escrow", reference: r.id,
      missionId: r.mission_id, campaignId: null, created_at: r.updated_at })),
  ].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
   .filter((r,i,all)=>r.kind!=='WITHDRAWAL'||all.findIndex(x=>x.kind==='WITHDRAWAL'&&((r.reference&&x.reference===r.reference)||(Math.abs(Number(x.amount))===Math.abs(Number(r.amount))&&String(x.created_at).slice(0,10)===String(r.created_at).slice(0,10))))===i)
   .filter((r) => !statusFilter || r.status === statusFilter);
  return { transactions: rows.slice(offset, offset + limit), total: rows.length };
}
router.get("/pulse/wallet", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const [w, pending, payouts, withdrawals, settingsRow, kyc] = await Promise.all([
    walletSummary(req.user!.id),
    pool.query(`SELECT COALESCE(SUM(m.reward_inr),0)::int AS amount,COUNT(*)::int AS count FROM pulse_submissions s JOIN pulse_missions m ON m.id=s.mission_id WHERE s.user_id=$1 AND s.status='IN_REVIEW'`, [req.user!.id]),
    pool.query(`SELECT COUNT(*) FILTER (WHERE status='COMPLETED')::int AS completed,COUNT(*) FILTER (WHERE status IN ('PENDING','PROCESSING'))::int AS pending FROM withdrawal_requests WHERE user_id=$1`, [req.user!.id]),
    pool.query(`SELECT id,amount,upi_id,status,created_at,processed_at FROM withdrawal_requests WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20`, [req.user!.id]),
    pool.query(`SELECT prefs FROM pulse_settings WHERE user_id=$1`, [req.user!.id]),
    pool.query(`SELECT kyc_verified FROM users WHERE id=$1`, [req.user!.id]),
  ]);
  const { transactions } = await walletTransactions(req.user!.id, parseLimit(req.query.limit, 50), 0, null);
  const balance=w.balance,bonus=w.bonusBalance;
  ok(res, { balance, withdrawableBalance: Math.max(0, balance - bonus), bonusBalance: bonus,
    pendingApproval: pending.rows[0].amount, pendingCount: pending.rows[0].count,
    totalEarned:w.totalEarned,totalWithdrawn:w.totalWithdrawn,pendingWithdrawn:w.pendingWithdrawn,payoutsCompleted:w.payoutsCompleted,payoutsPending:w.payoutsPending,
    minWithdrawal: MIN_WITHDRAWAL_INR, kycVerified: !!kyc.rows[0]?.kyc_verified,
    defaultUpiId: mergePulseSettings(settingsRow.rows[0]?.prefs).payments.upiId,
    withdrawals: withdrawals.rows, transactions });
});
router.get("/pulse/wallet/transactions", authenticate, async (req: Request, res: Response) => {
  const status = req.query.status ? String(req.query.status).toUpperCase() : null;
  if (status && !["APPROVED", "PENDING", "PAID", "COMPLETED", "FAILED", "PROCESSING"].includes(status))
    return res.status(400).json({ success: false, message: "status must be APPROVED, PENDING, PAID, COMPLETED, FAILED or PROCESSING" });
  if (!(await guard(res))) return;
  const limit = parseLimit(req.query.limit, 50);
  const offset = Math.max(0, Math.floor(Number(req.query.offset)) || 0);
  const { transactions, total } = await walletTransactions(req.user!.id, limit, offset, status);
  ok(res, { transactions, total, hasMore: offset + transactions.length < total });
});

router.get("/pulse/me/gritscore", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const [gs, counts, recent, rankRows] = await Promise.all([
    gritScoreFor(req.user!.id),
    pool.query(`SELECT
      COUNT(*) FILTER (WHERE status='APPROVED')::int AS approved, COUNT(*) FILTER (WHERE status='REJECTED')::int AS rejected,
      COUNT(*) FILTER (WHERE status='CANCELLED')::int AS cancelled, COUNT(*) FILTER (WHERE status='IN_REVIEW')::int AS in_review,
      COUNT(*) FILTER (WHERE status='ACCEPTED')::int AS accepted,
      COUNT(*) FILTER (WHERE status='APPROVED' AND ((evidence->'files') IS NOT NULL AND jsonb_array_length(evidence->'files')>0 OR evidence->>'link' IS NOT NULL))::int AS approved_with_evidence
      FROM pulse_submissions WHERE user_id=$1`, [req.user!.id]),
    pool.query(`SELECT
      (SELECT COUNT(*)::int FROM pulse_submissions WHERE user_id=$1 AND status='APPROVED' AND updated_at>now()-interval '30 days') AS approved,
      (SELECT COUNT(*)::int FROM pulse_submissions WHERE user_id=$1 AND status='REJECTED' AND updated_at>now()-interval '30 days') AS rejected,
      (SELECT COUNT(*)::int FROM pulse_posts WHERE user_id=$1 AND status='ACTIVE' AND created_at>now()-interval '30 days') AS posts,
      (SELECT COUNT(*)::int FROM pulse_comments WHERE user_id=$1 AND created_at>now()-interval '30 days') AS comments`, [req.user!.id]),
    // Rank: one aggregated pass per table joined once, instead of 4 correlated
    // subqueries re-run for every one of the ~647 users.
    pool.query(`SELECT u.id,COALESCE(s.approved,0) AS approved,COALESCE(s.rejected,0) AS rejected,COALESCE(s.cancelled,0) AS cancelled,COALESCE(s.distinct_businesses,0) AS distinct_businesses,COALESCE(s.approved_with_evidence,0) AS approved_with_evidence,COALESCE(s.recent_approved,0) AS recent_approved,COALESCE(s.stale_approved,0) AS stale_approved,
      COALESCE(p.posts,0) AS posts,COALESCE(c.comments,0) AS comments,
      COALESCE(p.likes,0) AS likes,COALESCE(p.votes,0) AS votes
      FROM users u
      LEFT JOIN (SELECT s.user_id,COUNT(*) FILTER (WHERE s.status='APPROVED')::int AS approved,COUNT(*) FILTER (WHERE s.status='REJECTED')::int AS rejected,COUNT(*) FILTER (WHERE s.status='CANCELLED')::int AS cancelled,COUNT(DISTINCT m.business_user_id) FILTER (WHERE s.status='APPROVED' AND m.business_user_id IS DISTINCT FROM s.user_id)::int AS distinct_businesses,COUNT(*) FILTER (WHERE s.status='APPROVED' AND ((s.evidence->'files') IS NOT NULL AND jsonb_array_length(s.evidence->'files')>0 OR NULLIF(s.evidence->>'link','') IS NOT NULL OR NULLIF(s.evidence->>'text','') IS NOT NULL OR (s.evidence->'answers') IS NOT NULL))::int AS approved_with_evidence,COUNT(*) FILTER (WHERE s.status='APPROVED' AND s.updated_at>now()-interval '180 days')::int AS recent_approved,COUNT(*) FILTER (WHERE s.status='APPROVED' AND s.updated_at<=now()-interval '365 days')::int AS stale_approved FROM pulse_submissions s LEFT JOIN pulse_missions m ON m.id=s.mission_id GROUP BY s.user_id) s ON s.user_id=u.id
      LEFT JOIN (SELECT user_id,COUNT(*) FILTER (WHERE status='ACTIVE')::int AS posts,COALESCE(SUM(like_count),0)::int AS likes,COALESCE(SUM(vote_score),0)::int AS votes FROM pulse_posts GROUP BY user_id) p ON p.user_id=u.id
      LEFT JOIN (SELECT user_id,COUNT(*)::int AS comments FROM pulse_comments GROUP BY user_id) c ON c.user_id=u.id
      WHERE u.is_active=true`),
  ]);
  const myPulseScore = computeGritScore(gs.stats).score;
  const scores = rankRows.rows.map((x: any) => computeGritScore(x).score);
  const rank = scores.filter((v: number) => v > myPulseScore).length + 1;
  const c = counts.rows[0];
  ok(res, { ...gs, rank, totalRanked: scores.length, missionsCompleted: c.approved,
    metrics: gritMetrics({ approved: c.approved, rejected: c.rejected, cancelled: c.cancelled,
      inReview: c.in_review, accepted: c.accepted, approvedWithEvidence: c.approved_with_evidence }),
    metricDefinitions: { accuracy: "approved / decided submissions", completion: "approved / finished submissions",
      reliability: "submitted / accepted missions", evidenceQuality: "approved with file or link evidence / approved" },
    // Points earned from activity in the last 30 days (same weights as the
    // score). Not a stored historical score delta - none is recorded.
    activityPointsLast30Days: Math.max(0, computeGritScore({ ...recent.rows[0], likes: 0, votes: 0 }).score - 300) });
});

router.get("/pulse/business/dashboard", authenticate, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const days = Math.min(30, Math.max(1, Math.floor(Number(req.query.days)) || 7));
  const ownerIds = await accessibleBusinessOwnerIds(req.user!.id);
  const [stats, chart, campaigns, profile] = await Promise.all([
    pool.query(`SELECT
      (SELECT COUNT(*)::int FROM pulse_campaigns ac JOIN pulse_missions am ON am.id=ac.mission_id WHERE ac.business_user_id=ANY($1::uuid[]) AND ${activeCampaignWhere("ac", "am")}) AS active_campaigns,
      (SELECT COUNT(*)::int FROM pulse_campaigns WHERE business_user_id=ANY($1::uuid[])) AS total_campaigns,
      COUNT(s.id)::int AS submissions, COUNT(s.id) FILTER (WHERE s.status='APPROVED')::int AS approved,
      COUNT(s.id) FILTER (WHERE s.status='IN_REVIEW')::int AS in_review, COUNT(s.id) FILTER (WHERE s.status='REJECTED')::int AS rejected,
      COALESCE(SUM(m.reward_inr) FILTER (WHERE s.status='APPROVED'),0)::int AS total_spend_inr
      FROM pulse_missions m LEFT JOIN pulse_submissions s ON s.mission_id=m.id WHERE m.business_user_id=ANY($1::uuid[])`, [ownerIds]),
    pool.query(`SELECT d::date AS date,COUNT(s.id)::int AS submissions,
      COUNT(s.id) FILTER (WHERE s.status='APPROVED')::int AS approved
      FROM generate_series(current_date-($2::int-1),current_date,interval '1 day') d
      LEFT JOIN pulse_submissions s ON s.created_at::date=d::date
        AND s.mission_id IN (SELECT id FROM pulse_missions WHERE business_user_id=ANY($1::uuid[]))
      GROUP BY d ORDER BY d`, [ownerIds, days]),
    pool.query(`SELECT c.id,c.name,c.budget_inr,c.status,c.payment_status,c.created_at,m.id AS mission_id,m.title,m.location,m.reward_inr,m.slots,m.escrow_inr,
      (SELECT COUNT(*)::int FROM pulse_submissions s WHERE s.mission_id=m.id) submissions,
      (SELECT COUNT(*)::int FROM pulse_submissions s WHERE s.mission_id=m.id AND s.status='APPROVED') approved
      FROM pulse_campaigns c LEFT JOIN pulse_missions m ON m.id=c.mission_id WHERE c.business_user_id=ANY($1::uuid[]) ORDER BY c.created_at DESC LIMIT 10`, [ownerIds]),
    myProfile(req.user!.id),
  ]);
  const plan = await businessPlan(req.user!.id);
  stats.rows[0].approval_rate = pctOrNull(stats.rows[0].approved, stats.rows[0].rejected);
  ok(res, { profile, stats: stats.rows[0], planTier: plan.tier, isPro: plan.isPro, limits: plan.limits,
    advancedLocked: !plan.isPro,
    chart: !plan.isPro ? [] : chart.rows.map((r: any) => ({ date: new Date(r.date).toISOString().slice(0, 10),
      day: new Date(r.date).toLocaleDateString("en-IN", { weekday: "short", timeZone: "Asia/Kolkata" }),
      submissions: r.submissions, approved: r.approved })),
    recentCampaigns: campaigns.rows.map((c: any) => ({ ...c,
      progressPct: c.slots > 0 ? Math.min(100, Math.round((c.approved / c.slots) * 100)) : 0 })) });
});

// ---- Admin management ----
router.get("/pulse/admin/users", pulseAdminAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const q = String(req.query.q ?? "").trim();
  const like = q ? `%${q.replace(/[\\%_]/g, "\\$&")}%` : null;
  const r = await pool.query(`SELECT id,('G&G-' || upper(substr(replace(id::text,'-',''),1,8))) AS gg_id,email,first_name,last_name,profile_photo AS avatar,city,role,is_active,kyc_verified,created_at,
    (SELECT COUNT(*)::int FROM pulse_posts p WHERE p.user_id=users.id AND p.status='ACTIVE') AS posts,
    (SELECT COUNT(*)::int FROM pulse_submissions s WHERE s.user_id=users.id AND s.status='APPROVED') AS missions_completed
    FROM users WHERE ($1::text IS NULL OR email ILIKE $1 OR first_name ILIKE $1 OR last_name ILIKE $1 OR replace(id::text,'-','') ILIKE replace(replace(replace($1,'G&G-',''),'GG-',''),'%','') || '%')
    ORDER BY created_at DESC LIMIT $2`, [like, parseLimit(req.query.limit, 100)]);
  ok(res, r.rows);
});
router.patch("/pulse/admin/users/:id", pulseAdminAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  if (!isUuid(req.params.id)) return res.status(404).json({ success: false, message: "User not found" });
  const { suspended, role } = req.body ?? {};
  if (suspended !== undefined && typeof suspended !== "boolean") return res.status(400).json({ success: false, message: "suspended must be true or false" });
  if (role !== undefined && !["USER", "ADMIN", "MODERATOR"].includes(String(role))) return res.status(400).json({ success: false, message: "Role must be USER, ADMIN or MODERATOR" });
  if (req.params.id === req.user!.id && (suspended === true || (role !== undefined && role !== "ADMIN")))
    return res.status(403).json({ success: false, message: "You cannot suspend or demote yourself" });
  const r = await pool.query(`UPDATE users SET is_active=COALESCE($2,is_active),role=COALESCE($3::user_role,role),updated_at=now() WHERE id=$1
    RETURNING id,email,first_name,last_name,role,is_active`, [req.params.id, suspended === undefined ? null : !suspended, role ?? null]);
  if (!r.rows[0]) return res.status(404).json({ success: false, message: "User not found" });
  await audit(pool as unknown as Db, req.user!.id, "ADMIN_USER_UPDATED", "USER", String(req.params.id), { suspended, role });
  ok(res, r.rows[0]);
});
router.get("/pulse/admin/businesses", pulseAdminAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const status = req.query.status ? String(req.query.status).toUpperCase() : null;
  const r = await pool.query(`SELECT p.id,p.brand_name,p.description,p.website,p.city,p.logo_url,p.verification_status,p.created_at,p.owner_user_id,
    u.email AS owner_email,TRIM(CONCAT(u.first_name,' ',u.last_name)) AS owner_name,
    (SELECT COUNT(*)::int FROM pulse_campaigns c WHERE c.business_user_id=p.owner_user_id) AS campaigns
    FROM pulse_business_profiles p JOIN users u ON u.id=p.owner_user_id
    WHERE ($1::text IS NULL OR p.verification_status=$1) ORDER BY p.created_at DESC LIMIT 200`, [status]);
  ok(res, r.rows);
});
router.post("/pulse/admin/businesses/:id/verify", pulseAdminAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const status = String(req.body?.status ?? "").toUpperCase();
  if (!["VERIFIED", "REJECTED", "PENDING"].includes(status)) return res.status(400).json({ success: false, message: "Status must be VERIFIED, REJECTED or PENDING" });
  if (!isUuid(req.params.id)) return res.status(404).json({ success: false, message: "Business not found" });
  const r = await pool.query(`UPDATE pulse_business_profiles SET verification_status=$2,updated_at=now() WHERE id=$1 RETURNING id,brand_name,verification_status,owner_user_id`, [req.params.id, status]);
  if (!r.rows[0]) return res.status(404).json({ success: false, message: "Business not found" });
  await audit(pool as unknown as Db, req.user!.id, "BUSINESS_VERIFICATION", "BUSINESS", String(req.params.id), { status });
  await notify(r.rows[0].owner_user_id, "PULSE_BUSINESS_VERIFICATION", "Business verification updated", `${r.rows[0].brand_name} is now ${status.toLowerCase()}`, "/#business");
  ok(res, r.rows[0]);
});
router.get("/pulse/admin/missions", pulseAdminAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const status = req.query.status ? String(req.query.status).toUpperCase() : null;
  const r = await pool.query(`SELECT m.id,m.title,m.business_name,m.business_user_id,m.reward_inr,m.slots,m.slots_filled,m.escrow_inr,m.status,m.payment_status,m.deadline,m.created_at,
    c.id AS campaign_id,(SELECT COUNT(*)::int FROM pulse_submissions s WHERE s.mission_id=m.id) AS submissions
    FROM pulse_missions m LEFT JOIN pulse_campaigns c ON c.mission_id=m.id
    WHERE ($1::text IS NULL OR m.status=$1) ORDER BY m.created_at DESC LIMIT 200`, [status]);
  ok(res, r.rows);
});
router.post("/pulse/admin/missions/:id/close", pulseAdminAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  if (!isUuid(req.params.id)) return res.status(404).json({ success: false, message: "Mission not found" });
  const c = await pool.query(`SELECT id FROM pulse_campaigns WHERE mission_id=$1 ORDER BY created_at DESC LIMIT 1`, [req.params.id]);
  if (c.rows[0]) {
    const result = await closeCampaign(c.rows[0].id, req.user!.id);
    if ("error" in result) return res.status(result.error).json({ success: false, message: result.message });
    return ok(res, { missionId: req.params.id, ...result });
  }
  const m = await pool.query(`UPDATE pulse_missions SET status='CLOSED' WHERE id=$1 RETURNING id`, [req.params.id]);
  if (!m.rows[0]) return res.status(404).json({ success: false, message: "Mission not found" });
  await audit(pool as unknown as Db, req.user!.id, "MISSION_CLOSED", "MISSION", String(req.params.id), {});
  ok(res, { missionId: req.params.id, status: "CLOSED", refunded: 0 });
});
router.get("/pulse/admin/payments", pulseAdminAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const [ledgerRows, payments] = await Promise.all([
    pool.query(`SELECT l.id,l.kind,l.amount_inr,l.method,l.reference,l.note,l.campaign_id,l.mission_id,l.submission_id,l.created_at,l.user_id,
      TRIM(CONCAT(u.first_name,' ',u.last_name)) AS user_name,u.email FROM pulse_ledger l LEFT JOIN users u ON u.id=l.user_id ORDER BY l.created_at DESC LIMIT $1`, [parseLimit(req.query.limit, 200)]),
    pool.query(`SELECT id,campaign_id,mission_id,business_user_id,amount_inr,method,gateway_order_id,gateway_payment_id,status,created_at FROM pulse_payments ORDER BY created_at DESC LIMIT 200`),
  ]);
  ok(res, { ledger: ledgerRows.rows, payments: payments.rows });
});
router.get("/pulse/admin/reports", pulseAdminAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const status = req.query.status ? String(req.query.status).toUpperCase() : null;
  const r = await pool.query(`SELECT r.id,r.target_type,r.target_id,r.reason,r.status,r.resolution,r.created_at,r.reporter_id,
    TRIM(CONCAT(u.first_name,' ',u.last_name)) AS reporter_name FROM pulse_reports r JOIN users u ON u.id=r.reporter_id
    WHERE ($1::text IS NULL OR r.status=$1) ORDER BY r.created_at DESC LIMIT 200`, [status]);
  ok(res, r.rows);
});
router.post("/pulse/admin/reports/:id/resolve", pulseAdminAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const action = String(req.body?.action ?? "").toLowerCase();
  if (!["dismiss", "remove", "suspend_user"].includes(action)) return res.status(400).json({ success: false, message: "Action must be dismiss, remove or suspend_user" });
  if (!isUuid(req.params.id)) return res.status(404).json({ success: false, message: "Report not found" });
  const rep = await pool.query(`SELECT * FROM pulse_reports WHERE id=$1`, [req.params.id]);
  if (!rep.rows[0]) return res.status(404).json({ success: false, message: "Report not found" });
  if (rep.rows[0].status !== "OPEN") return res.status(409).json({ success: false, message: "Report is already resolved" });
  const { target_type: targetType, target_id: targetId } = rep.rows[0];
  const claim = await pool.query(`UPDATE pulse_reports SET status='RESOLVED',resolution=$2,resolved_at=now() WHERE id=$1 AND status='OPEN' RETURNING id,status,resolution`, [req.params.id, action]);
  if (!claim.rows[0]) return res.status(409).json({ success: false, message: "Report is already resolved" });
  if (action === "remove") {
    if (targetType === "POST") await pool.query(`UPDATE pulse_posts SET status='REMOVED' WHERE id=$1`, [targetId]);
    else if (targetType === "COMMENT") await pool.query(`DELETE FROM pulse_comments WHERE id=$1`, [targetId]);
    else if (targetType === "MISSION") {
      const camp = await pool.query(`SELECT id FROM pulse_campaigns WHERE mission_id=$1 ORDER BY created_at DESC LIMIT 1`, [targetId]);
      if (camp.rows[0]) await closeCampaign(camp.rows[0].id, req.user!.id);
      else await pool.query(`UPDATE pulse_missions SET status='CLOSED' WHERE id=$1`, [targetId]);
    }
    else return res.status(400).json({ success: false, message: `Remove is not supported for ${targetType} reports; use suspend_user or dismiss` });
  }
  if (action === "suspend_user") {
    let userId: string | null = targetType === "USER" ? targetId : null;
    if (targetType === "POST") userId = (await pool.query(`SELECT user_id FROM pulse_posts WHERE id=$1`, [targetId])).rows[0]?.user_id ?? null;
    if (targetType === "COMMENT") userId = (await pool.query(`SELECT user_id FROM pulse_comments WHERE id=$1`, [targetId])).rows[0]?.user_id ?? null;
    if (!userId) return res.status(400).json({ success: false, message: "Could not find the user to suspend for this report" });
    if (userId === req.user!.id) return res.status(403).json({ success: false, message: "You cannot suspend yourself" });
    const targetUser = await pool.query(`SELECT role FROM users WHERE id=$1`, [userId]);
    if (targetUser.rows[0]?.role === "ADMIN") return res.status(403).json({ success: false, message: "Admin accounts cannot be suspended from reports" });
    await pool.query(`UPDATE users SET is_active=false,updated_at=now() WHERE id=$1`, [userId]);
  }
  const r = claim;
  await audit(pool as unknown as Db, req.user!.id, "REPORT_RESOLVED", "REPORT", String(req.params.id), { action, targetType, targetId });
  ok(res, r.rows[0]);
});
router.get("/pulse/admin/disputes", pulseAdminAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const status = req.query.status ? String(req.query.status).toUpperCase() : null;
  const r = await pool.query(`SELECT d.id,d.submission_id,d.reason,d.status,d.resolution,d.refund_inr,d.created_at,d.raised_by,
    m.title,m.reward_inr,m.escrow_inr,s.status AS submission_status,s.user_id AS contributor_id,m.business_user_id,
    TRIM(CONCAT(u.first_name,' ',u.last_name)) AS raised_by_name
    FROM pulse_disputes d JOIN pulse_submissions s ON s.id=d.submission_id JOIN pulse_missions m ON m.id=s.mission_id JOIN users u ON u.id=d.raised_by
    WHERE ($1::text IS NULL OR d.status=$1) ORDER BY d.created_at DESC LIMIT 200`, [status]);
  ok(res, r.rows);
});
router.post("/pulse/admin/disputes/:id/resolve", pulseAdminAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const resolution = String(req.body?.resolution ?? "").trim();
  const refund = Math.max(0, Number(req.body?.refund ?? 0));
  if (resolution.length < 3) return res.status(400).json({ success: false, message: "Resolution note is required" });
  if (!Number.isInteger(refund)) return res.status(400).json({ success: false, message: "Refund must be a whole rupee amount" });
  if (!isUuid(req.params.id)) return res.status(404).json({ success: false, message: "Dispute not found" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const d = await client.query(`SELECT d.id,d.status,d.submission_id,s.user_id AS contributor_id,s.status AS submission_status,m.id AS mission_id,m.escrow_inr,m.reward_inr,m.business_user_id,m.title
      FROM pulse_disputes d JOIN pulse_submissions s ON s.id=d.submission_id JOIN pulse_missions m ON m.id=s.mission_id WHERE d.id=$1 FOR UPDATE OF d,m`, [req.params.id]);
    if (!d.rows[0]) { await client.query("ROLLBACK"); return res.status(404).json({ success: false, message: "Dispute not found" }); }
    if (d.rows[0].status !== "OPEN") { await client.query("ROLLBACK"); return res.status(409).json({ success: false, message: "Dispute is already resolved" }); }
    if (refund > Number(d.rows[0].escrow_inr)) { await client.query("ROLLBACK"); return res.status(409).json({ success: false, message: `Refund exceeds remaining escrow of ₹${d.rows[0].escrow_inr}` }); }
    if (refund > Number(d.rows[0].reward_inr)) { await client.query("ROLLBACK"); return res.status(409).json({ success: false, message: "Refund cannot exceed the mission reward" }); }
    if (refund > 0 && !["IN_REVIEW","REJECTED"].includes(d.rows[0].submission_status)) { await client.query("ROLLBACK"); return res.status(409).json({ success: false, message: "Dispute payout is only for submitted evidence in review or rejected after submission" }); }
    if (refund > 0) {
      const prior = await client.query(`SELECT id FROM pulse_ledger WHERE submission_id=$1 AND kind='DISPUTE_REFUND' LIMIT 1`, [d.rows[0].submission_id]);
      if (prior.rows[0]) { await client.query("ROLLBACK"); return res.status(409).json({ success: false, message: "A dispute refund was already paid for this submission" }); }
    }
    if (refund > 0) {
      await client.query(`UPDATE pulse_missions SET escrow_inr=escrow_inr-$2 WHERE id=$1`, [d.rows[0].mission_id, refund]);
      await client.query(`INSERT INTO freelance_wallets (user_id,balance,total_earned) VALUES ($1,$2,$2) ON CONFLICT (user_id) DO UPDATE SET balance=freelance_wallets.balance+$2,total_earned=freelance_wallets.total_earned+$2,updated_at=now()`, [d.rows[0].contributor_id, refund]);
      await ledger(client as unknown as Db, { userId: d.rows[0].contributor_id, missionId: d.rows[0].mission_id, submissionId: d.rows[0].submission_id, kind: "DISPUTE_REFUND", amount: refund, method: "escrow", note: resolution });
      await client.query(`UPDATE pulse_submissions SET status='APPROVED',updated_at=now() WHERE id=$1 AND status<>'APPROVED'`, [d.rows[0].submission_id]);
    }
    const r = await client.query(`UPDATE pulse_disputes SET status='RESOLVED',resolution=$2,refund_inr=$3,resolved_at=now() WHERE id=$1 RETURNING id,status,resolution,refund_inr`, [req.params.id, resolution, refund]);
    await client.query("COMMIT");
    await audit(pool as unknown as Db, req.user!.id, "DISPUTE_RESOLVED", "DISPUTE", String(req.params.id), { refund, resolution });
    await notify(d.rows[0].contributor_id, "PULSE_DISPUTE_RESOLVED", "Dispute resolved", refund > 0 ? `₹${refund} credited for ${d.rows[0].title}` : `Your dispute on ${d.rows[0].title} was resolved`, "/#wallet");
    if (d.rows[0].business_user_id) await notify(d.rows[0].business_user_id, "PULSE_DISPUTE_RESOLVED", "Dispute resolved", `Dispute on ${d.rows[0].title} resolved`, "/#business");
    ok(res, r.rows[0]);
  } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
});
router.get("/pulse/admin/audit-logs", pulseAdminAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const r = await pool.query(`SELECT a.id,a.action,a.target_type,a.target_id,a.detail,a.created_at,a.actor_user_id,
    TRIM(CONCAT(u.first_name,' ',u.last_name)) AS actor_name FROM pulse_audit_logs a LEFT JOIN users u ON u.id=a.actor_user_id
    ORDER BY a.created_at DESC LIMIT $1`, [parseLimit(req.query.limit, 200)]);
  ok(res, r.rows);
});
router.get("/pulse/admin/hubs", pulseAdminAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const r = await pool.query(`SELECT c.id,c.slug,c.name,c.title,c.description,c.category,c.city,c.avatar_url,c.banner_url,c.created_at,c.creator_id,
    TRIM(CONCAT(u.first_name,' ',u.last_name)) AS creator_name,
    (SELECT COUNT(*)::int FROM pulse_community_members m WHERE lower(m.community_slug)=lower(c.slug)) AS members,
    (SELECT COUNT(*)::int FROM pulse_posts p WHERE lower(p.community_slug)=lower(c.slug) AND p.status='ACTIVE') AS posts
    FROM pulse_communities c LEFT JOIN users u ON u.id=c.creator_id ORDER BY c.created_at DESC LIMIT $1`, [parseLimit(req.query.limit, 200)]);
  ok(res, r.rows);
});
router.delete("/pulse/admin/hubs/:id", pulseAdminAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  if (!isUuid(req.params.id)) return res.status(404).json({ success: false, message: "Hub not found" });
  const r = await pool.query(`DELETE FROM pulse_communities WHERE id=$1 RETURNING id,slug,name`, [req.params.id]);
  if (!r.rows[0]) return res.status(404).json({ success: false, message: "Hub not found" });
  await audit(pool as unknown as Db, req.user!.id, "HUB_DELETED", "COMMUNITY", String(req.params.id), { slug: r.rows[0].slug });
  ok(res, r.rows[0]);
});
router.get("/pulse/admin/posts", pulseAdminAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const status = req.query.status ? String(req.query.status).toUpperCase() : null;
  const r = await pool.query(`SELECT p.id,p.community_slug,p.kind,p.title,p.body,p.status,p.like_count,p.vote_score,p.created_at,p.user_id,
    TRIM(CONCAT(u.first_name,' ',u.last_name)) AS author_name,u.email AS author_email,
    (SELECT COUNT(*)::int FROM pulse_comments c WHERE c.post_id=p.id) AS comments,
    (SELECT COUNT(*)::int FROM pulse_reports rp WHERE rp.target_type='POST' AND rp.target_id=p.id::text AND rp.status='OPEN') AS open_reports
    FROM pulse_posts p JOIN users u ON u.id=p.user_id
    WHERE ($1::text IS NULL OR p.status=$1) ORDER BY p.created_at DESC LIMIT $2`, [status, parseLimit(req.query.limit, 200)]);
  ok(res, r.rows);
});
router.post("/pulse/admin/posts/:id/remove", pulseAdminAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  if (!isUuid(req.params.id)) return res.status(404).json({ success: false, message: "Post not found" });
  const r = await pool.query(`UPDATE pulse_posts SET status='REMOVED' WHERE id=$1 RETURNING id,status`, [req.params.id]);
  if (!r.rows[0]) return res.status(404).json({ success: false, message: "Post not found" });
  await audit(pool as unknown as Db, req.user!.id, "POST_REMOVED", "POST", String(req.params.id), {});
  ok(res, r.rows[0]);
});
router.get("/pulse/admin/campaigns", pulseAdminAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const r = await pool.query(`SELECT c.id,c.name,c.budget_inr,c.platform_fee_pct,c.platform_fee_inr,c.platform_fee_plan,c.status,c.payment_status,c.refunded_inr,c.created_at,c.business_user_id,
    TRIM(CONCAT(u.first_name,' ',u.last_name)) AS owner_name,u.email AS owner_email,
    m.id AS mission_id,m.title,m.business_name,m.reward_inr,m.slots,m.slots_filled,m.escrow_inr,m.status AS mission_status,
    (SELECT COUNT(*)::int FROM pulse_submissions s WHERE s.mission_id=m.id) AS submissions,
    (SELECT COUNT(*)::int FROM pulse_submissions s WHERE s.mission_id=m.id AND s.status='APPROVED') AS approved,
    (SELECT COALESCE(SUM(amount_inr),0) FROM pulse_ledger l WHERE l.mission_id=m.id AND l.kind='PLATFORM_FEE') AS commission_inr,
    EXISTS(SELECT 1 FROM pulse_subscriptions s WHERE s.user_id=c.business_user_id AND s.status='ACTIVE' AND s.expires_at>now()) AS is_pro
    FROM pulse_campaigns c JOIN users u ON u.id=c.business_user_id LEFT JOIN pulse_missions m ON m.id=c.mission_id
    ORDER BY c.created_at DESC LIMIT $1`, [parseLimit(req.query.limit, 200)]);
  ok(res, r.rows);
});
router.get("/pulse/admin/plans", pulseAdminAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const [businesses, subs] = await Promise.all([
    pool.query(`SELECT p.id,p.brand_name,p.verification_status,p.city,p.created_at,p.owner_user_id,
      TRIM(CONCAT(u.first_name,' ',u.last_name)) AS owner_name,u.email AS owner_email,
      (SELECT COUNT(*)::int FROM pulse_campaigns c WHERE c.business_user_id=p.owner_user_id) AS campaigns,
      (SELECT COALESCE(SUM(amount_inr),0) FROM pulse_ledger l WHERE l.kind='PLATFORM_FEE' AND l.metadata->>'businessUserId'=p.owner_user_id::text) AS commission_inr,
      s.plan,s.amount_inr AS sub_amount,s.expires_at
      FROM pulse_business_profiles p JOIN users u ON u.id=p.owner_user_id
      LEFT JOIN LATERAL (SELECT plan,amount_inr,expires_at FROM pulse_subscriptions
        WHERE user_id=p.owner_user_id AND status='ACTIVE' AND expires_at>now() ORDER BY expires_at DESC LIMIT 1) s ON true
      ORDER BY p.created_at DESC LIMIT $1`, [parseLimit(req.query.limit, 200)]),
    pool.query(`SELECT id,user_id,plan,amount_inr,status,starts_at,expires_at,created_at FROM pulse_subscriptions ORDER BY created_at DESC LIMIT 100`),
  ]);
  ok(res, { businesses: businesses.rows, subscriptions: subs.rows,
    feeTiers: await campaignFeeTiers(), feeLabel: CAMPAIGN_FEE_LABEL, feeNote: CAMPAIGN_FEE_NOTE,
    commission: { label: CAMPAIGN_FEE_LABEL, tiers: await campaignFeeTiers() } });
});
/** Admin: read / update the tiered PULSE Campaign Service Fee percentages.
 *  Applies to new campaigns (and unpaid drafts repriced at pay/edit) only;
 *  paid campaigns keep their snapshotted percentage. */
router.get("/pulse/admin/fee-tiers", pulseAdminAuth, async (_req: Request, res: Response) => {
  if (!(await guard(res))) return;
  ok(res, { feeTiers: await campaignFeeTiers(), feeLabel: CAMPAIGN_FEE_LABEL, feeNote: CAMPAIGN_FEE_NOTE });
});
router.put("/pulse/admin/fee-tiers", pulseAdminAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const tiers = normalizeCampaignFeeTiers(req.body?.tiers ?? req.body?.feeTiers);
  if (!tiers) return res.status(400).json({ success: false,
    message: "Fee tiers must be 1-8 ascending budget caps (last open-ended) with Free/Pro percentages 0-50" });
  await pool.query(`INSERT INTO pulse_platform_settings (key,value,updated_by,updated_at)
    VALUES ('campaign_fee_tiers',$1,$2,now())
    ON CONFLICT (key) DO UPDATE SET value=$1,updated_by=$2,updated_at=now()`,
    [JSON.stringify({ tiers }), req.user!.id]);
  await audit(pool as unknown as Db, req.user!.id, "CAMPAIGN_FEE_TIERS_UPDATED", "PLATFORM", "campaign_fee_tiers", { tiers });
  ok(res, { feeTiers: tiers, feeLabel: CAMPAIGN_FEE_LABEL, feeNote: CAMPAIGN_FEE_NOTE });
});
/** Manual payout queue. Amount was already debited from the wallet at
 *  request time. Admin pays the full amount (no withdrawal fee) to the
 *  UPI id outside the platform, then confirms here. Reject refunds. */
router.get("/pulse/admin/withdrawals", pulseAdminAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  const status = req.query.status ? String(req.query.status).toUpperCase() : null;
  const r = await pool.query(`SELECT w.id,w.wallet_id,w.user_id,w.amount,w.upi_id,w.bank_name,w.account_number,w.ifsc_code,w.account_name,
      w.status,w.processed_at,w.created_at,TRIM(CONCAT(u.first_name,' ',u.last_name)) AS user_name,u.email,u.kyc_verified,
      fw.balance AS wallet_balance
    FROM withdrawal_requests w JOIN users u ON u.id=w.user_id
    LEFT JOIN freelance_wallets fw ON fw.id=w.wallet_id
    WHERE ($1::text IS NULL OR w.status::text=$1)
    ORDER BY CASE WHEN w.status='PENDING' THEN 0 ELSE 1 END, w.created_at DESC LIMIT $2`,
    [status, parseLimit(req.query.limit, 200)]);
  ok(res, r.rows.map((w: any) => {
    const { feePct, commission: fee, netAmount } = calcWithdrawFee(Number(w.amount));
    return { ...w, feePct, fee, netAmount };
  }));
});
router.post("/pulse/admin/withdrawals/:id/confirm", pulseAdminAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  if (!isUuid(req.params.id)) return res.status(404).json({ success: false, message: "Withdrawal not found" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const w = await client.query(`SELECT id,user_id,amount,upi_id,status FROM withdrawal_requests WHERE id=$1 FOR UPDATE`, [req.params.id]);
    if (!w.rows[0]) { await client.query("ROLLBACK"); return res.status(404).json({ success: false, message: "Withdrawal not found" }); }
    if (!["PENDING","PROCESSING"].includes(w.rows[0].status)) { await client.query("ROLLBACK"); return res.status(409).json({ success: false, message: "Already processed" }); }
    const amount = Number(w.rows[0].amount);
    const { commission: fee, netAmount: net } = calcWithdrawFee(amount);
    await client.query(`UPDATE withdrawal_requests SET status='COMPLETED',processed_at=now() WHERE id=$1`, [w.rows[0].id]);
    await client.query("COMMIT");
    await audit(pool as unknown as Db, req.user!.id, "WITHDRAWAL_CONFIRMED", "WITHDRAWAL", String(w.rows[0].id), { amount, fee, net });
    await notify(w.rows[0].user_id, "WITHDRAWAL_COMPLETED", "Withdrawal approved",
      `₹${net} has been sent to your UPI ${w.rows[0].upi_id ?? ""}. No withdrawal fee was charged. ${WITHDRAWAL_REFLECT_NOTE}`, "/#wallet");
    const wu = await pool.query(`SELECT email FROM users WHERE id=$1`, [w.rows[0].user_id]);
    if (wu.rows[0]?.email) void sendWithdrawalEmail(wu.rows[0].email, { status: "approved", amount, netAmount: net, upiId: w.rows[0].upi_id }).catch(() => {});
    ok(res, { id: w.rows[0].id, status: "COMPLETED", amount, fee, netAmount: net });
  } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
});
router.post("/pulse/admin/withdrawals/:id/reject", pulseAdminAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  if (!isUuid(req.params.id)) return res.status(404).json({ success: false, message: "Withdrawal not found" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const w = await client.query(`SELECT id,wallet_id,user_id,amount,status FROM withdrawal_requests WHERE id=$1 FOR UPDATE`, [req.params.id]);
    if (!w.rows[0]) { await client.query("ROLLBACK"); return res.status(404).json({ success: false, message: "Withdrawal not found" }); }
    if (!["PENDING","PROCESSING"].includes(w.rows[0].status)) { await client.query("ROLLBACK"); return res.status(409).json({ success: false, message: "Already processed" }); }
    const amount = Number(w.rows[0].amount);
    await client.query(`UPDATE withdrawal_requests SET status='FAILED',processed_at=now() WHERE id=$1`, [w.rows[0].id]);
    await client.query(`UPDATE freelance_wallets SET balance=balance+$2,total_withdrawn=GREATEST(0,total_withdrawn-$2),updated_at=now() WHERE id=$1`,
      [w.rows[0].wallet_id, amount]);
    await ledger(client as unknown as Db, { userId: w.rows[0].user_id, kind: "WITHDRAWAL_REFUND", amount, method: "upi",
      reference: w.rows[0].id, note: `Withdrawal rejected by admin, ₹${amount} returned to wallet` });
    await client.query("COMMIT");
    await audit(pool as unknown as Db, req.user!.id, "WITHDRAWAL_REJECTED", "WITHDRAWAL", String(w.rows[0].id), { amount });
    await notify(w.rows[0].user_id, "WITHDRAWAL_REJECTED", "Withdrawal returned",
      `Your withdrawal of ₹${amount} could not be processed and the amount is back in your wallet.`, "/#wallet");
    ok(res, { id: w.rows[0].id, status: "FAILED", refunded: amount });
  } catch (e) { await client.query("ROLLBACK"); throw e; } finally { client.release(); }
});


/** Admin wallet credit/debit adjustment (test credits, corrections).
 *  Whole rupees, reason compulsory, debit can never go negative.
 *  Every adjustment writes a pulse_ledger row + audit log + notification. */
export function parseAdminWalletAdjustment(body: any): { amount: number; reason: string } | string {
  const amount = Number(body?.amount);
  if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 100000)
    return "Amount must be a whole number of rupees between -100000 and 100000 (not zero)";
  const reason = String(body?.reason ?? "").trim();
  if (reason.length < 3 || reason.length > 200) return "A short reason (3-200 characters) is required";
  return { amount, reason };
}
router.post("/pulse/admin/users/:id/wallet-adjust", pulseAdminAuth, async (req: Request, res: Response) => {
  if (!(await guard(res))) return;
  if (!isUuid(req.params.id)) return res.status(404).json({ success: false, message: "User not found" });
  const parsed = parseAdminWalletAdjustment(req.body ?? {});
  if (typeof parsed === "string") return res.status(400).json({ success: false, message: parsed });
  const { amount, reason } = parsed;
  const idemRaw = req.body?.idempotencyKey ?? req.headers["idempotency-key"];
  const idem = idemRaw != null ? normalizeIdempotencyKey(idemRaw) : null;
  if (idemRaw != null && !idem) return res.status(400).json({ success: false, message: "idempotencyKey must be 8-80 letters, numbers or dashes" });
  const idemRef = idem ? `admin-adjust:${idem}` : null;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const u = await client.query(`SELECT id,email FROM users WHERE id=$1 FOR UPDATE`, [req.params.id]);
    if (!u.rows[0]) { await client.query("ROLLBACK"); return res.status(404).json({ success: false, message: "User not found" }); }
    if (idemRef) {
      const dup = await client.query(`SELECT amount_inr,metadata FROM pulse_ledger WHERE user_id=$1 AND reference=$2 AND kind IN ('ADMIN_CREDIT','ADMIN_DEBIT') ORDER BY created_at LIMIT 1`,
        [req.params.id, idemRef]);
      if (dup.rows[0]) { await client.query("COMMIT");
        return ok(res, { userId: req.params.id, ggId: ggId(String(req.params.id)), amount: Number(dup.rows[0].amount_inr),
          balance: Number(dup.rows[0].metadata?.balanceAfter ?? 0), reason, duplicate: true }); }
    }
    await client.query(`INSERT INTO freelance_wallets (user_id,balance) VALUES ($1,0) ON CONFLICT (user_id) DO NOTHING`, [req.params.id]);
    const upd = await client.query(
      `UPDATE freelance_wallets SET balance=balance+$2,bonus_balance=LEAST(COALESCE(bonus_balance,0),GREATEST(0,balance+$2)),updated_at=now() WHERE user_id=$1 AND balance+$2>=0 RETURNING balance`,
      [req.params.id, amount]);
    if (!upd.rows[0]) { await client.query("ROLLBACK"); return res.status(400).json({ success: false, message: "Insufficient wallet balance for this debit" }); }
    const balance = Number(upd.rows[0].balance);
    await ledger(client as unknown as Db, { userId: String(req.params.id),
      kind: amount > 0 ? "ADMIN_CREDIT" : "ADMIN_DEBIT", amount, method: "admin", reference: idemRef,
      note: `Admin ${amount > 0 ? "credit" : "debit"} ₹${Math.abs(amount)}: ${reason}`,
      metadata: { adminUserId: req.user!.id, reason, balanceAfter: balance, ggId: ggId(String(req.params.id)) } });
    await client.query("COMMIT");
    await audit(pool as unknown as Db, req.user!.id, amount > 0 ? "ADMIN_WALLET_CREDIT" : "ADMIN_WALLET_DEBIT",
      "USER", String(req.params.id), { amount, reason, balanceAfter: balance });
    await notify(String(req.params.id), "WALLET_ADJUSTMENT",
      amount > 0 ? "Wallet credited" : "Wallet debited",
      `₹${Math.abs(amount)} ${amount > 0 ? "added to" : "removed from"} your wallet. Reason: ${reason}. New balance ₹${balance}.`, "/#wallet");
    ok(res, { userId: req.params.id, ggId: ggId(String(req.params.id)), amount, balance, reason });
  } catch (e) { await client.query("ROLLBACK").catch(() => {}); throw e; } finally { client.release(); }
});

export default router;
