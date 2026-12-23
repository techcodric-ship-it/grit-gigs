// GritScore — single source of truth for every tunable number.
//
// One rule the whole feature depends on: the score is arithmetic, never an AI
// opinion. Weights, evidence values, tier cutoffs and verification caps all
// live here so the score can be explained and audited in one place. Admin
// overrides are validated against this file (see getScoreConfig).

export type EvidenceType =
  | "liveLink"
  | "github"
  | "published"
  | "certificate"
  | "file"
  | "screenshot"
  // Platform-recorded barter outcomes. Derived from completed deals / received
  // reviews, never from text the card owner typed, so the API is the source.
  | "barter_completion"
  | "barter_review"
  | "none";

export type VerificationTier =
  | "self_reported"
  | "evidence_checked"
  | "third_party_confirmed";

export type TierName = "Starter" | "Rising" | "Solid" | "Elite" | "Legend";

export const SCORE_MIN = 300;
export const SCORE_RANGE = 600;
export const SCORE_MAX = SCORE_MIN + SCORE_RANGE;

/** Bump when the scoring rules change. ensureGritScoreDb() stamps this into
 *  gritscore_config and moves updated_at, so every stored card refreshes on
 *  its next read without anyone pressing Recompute. */
export const SCORE_ENGINE_VERSION = 3;

/** Thin-file discipline: one work item plus one referee is still thin evidence.
 *  A confirmed referee lifts the self-report cap, but not the depth ceiling. */
export const DEPTH_CAPS: readonly (number | null)[] = Object.freeze([
  300, // no scored work
  500, // 1 item — a starter card, however polished
  590, // 2 items
  660, // 3 items
  720, // 4 items — 742 needs five scored items and a referee
  790, // 5 items — 850 needs six or more
  // 6+ items stay uncapped; Legend also needs a referee (see caps below).
]);

export function depthCapForItemCount(count: number): number | null {
  if (!Number.isFinite(count) || count <= 0) return DEPTH_CAPS[0] ?? 300;
  if (count >= DEPTH_CAPS.length) return null;
  return DEPTH_CAPS[count] ?? null;
}

/** Evidence strength, 0..1. A link that can be opened beats a screenshot of a
 *  link; an unverifiable claim is worth almost nothing but is never zero, so a
 *  single weak item does not produce a misleading 300. */
export const EVIDENCE_VALUE: Record<EvidenceType, number> = {
  liveLink: 0.92,
  github: 0.92,
  published: 0.92,
  certificate: 0.92,
  // A completed barter needs BOTH parties to accept the other's delivery, so
  // it is recorded evidence rather than a self-claim. A review the owner
  // *received* is real feedback but easier to farm, hence the lower value.
  barter_completion: 0.9,
  barter_review: 0.6,
  file: 0.6,
  screenshot: 0.38,
  none: 0.06,
};

export interface ScoreWeights {
  proof: number;
  skillDepth: number;
  impact: number;
  consistency: number;
  clarity: number;
}

/** Weights sum to 1. Freeze so an accidental mutation cannot silently change
 *  every score in the product. */
export const DEFAULT_WEIGHTS: Readonly<ScoreWeights> = Object.freeze({
  proof: 0.3,
  skillDepth: 0.25,
  impact: 0.2,
  consistency: 0.15,
  clarity: 0.1,
});

export interface ScoreConfig {
  weights: ScoreWeights;
  evidenceValue: Record<EvidenceType, number>;
  caps: Record<VerificationTier, number | null>;
  tiers: { name: TierName; min: number }[];
  /** skillDepth saturates with item count: 1 - exp(-n / saturateAfter). */
  saturateAfter: number;
  /** When admin weights were last saved. Cards older than this are stale and
   *  refresh themselves on the next read — no manual recompute required. */
  configUpdatedAt: Date | null;
}

export const DEFAULT_CONFIG: ScoreConfig = {
  weights: { ...DEFAULT_WEIGHTS },
  evidenceValue: { ...EVIDENCE_VALUE },
  caps: {
    self_reported: 540,
    // Checked links alone top out at 720: 742+ requires a confirmed
    // referee, and Legend (850+) requires deep evidence on top of that.
    evidence_checked: 720,
    third_party_confirmed: null,
  },
  tiers: [
    { name: "Legend", min: 850 },
    { name: "Elite", min: 750 },
    { name: "Solid", min: 650 },
    { name: "Rising", min: 500 },
    { name: "Starter", min: 300 },
  ],
  saturateAfter: 3.2,
  configUpdatedAt: null,
};

/** GritScore Pro is a separate entitlement — never user_subscriptions.planId,
 *  because the platform Pro plan is ₹499/month and ₹99 must not unlock it. */
export const GRITSCORE_PRO = {
  priceInr: 99,
  days: 30,
  scope: "gritscore",
  name: "GritScore Pro",
} as const;

export const LIMITS = {
  resumeBytes: 5 * 1024 * 1024,
  proofBytes: 5 * 1024 * 1024,
  maxItems: 8,
  maxSkillsPerItem: 12,
  /** Free tier: one scorecard in total. */
  freeScans: 1,
  /** Pro: generous but bounded, so abuse stays cheap to stop. */
  proScans: 20,
  /** New scans per hour, before the plan quota is even considered. */
  scansPerHour: 6,
  /** Public reviews per IP per hour. */
  reviewsPerHour: 5,
  /** A single card may invite this many referees before the plan cap applies. */
  maxRefereeInvites: 8,
  /** Lowercase, URL-safe slug base; a random suffix keeps it unique. */
  slugLength: 10,
} as const;

/** Public card designs. The first one is the free default: one polished card
 *  is included on every plan. The rest are Pro-only so the upgrade has a
 *  visible, useful benefit instead of a vague "more features" promise. */
export const CARD_TEMPLATES = [
  { id: "violet", name: "Violet", mood: "Confident and modern", pro: false },
  { id: "gold", name: "Gold", mood: "Obsidian black with 24k accents", pro: true },
  { id: "spider", name: "Web", mood: "Crimson and cobalt comic energy", pro: true },
  { id: "carbon", name: "Carbon", mood: "Carbon fibre and racing orange", pro: true },
  { id: "space", name: "Space", mood: "Deep space and a ringed planet", pro: true },
  { id: "arctic", name: "Arctic", mood: "Glacier light and sharp ice", pro: true },
] as const;

export type CardTemplate = (typeof CARD_TEMPLATES)[number]["id"];
export const DEFAULT_CARD_TEMPLATE: CardTemplate = "violet";
export const CARD_TEMPLATE_IDS = CARD_TEMPLATES.map((t) => t.id) as CardTemplate[];

export function isCardTemplate(value: unknown): value is CardTemplate {
  return typeof value === "string" && (CARD_TEMPLATE_IDS as string[]).includes(value);
}

/** Designs that were retired when the Pro set was narrowed to five. Cards
 *  saved on one of them keep their look by moving to the closest new design
 *  instead of snapping back to the free card. */
const RETIRED_TEMPLATES: Record<string, CardTemplate> = {
  ink: "gold",
  paper: "arctic",
  ocean: "space",
  ember: "carbon",
  mono: "carbon",
};

/** Accepts a current or retired design id and always returns a live design. */
export function normaliseCardTemplate(value: unknown): CardTemplate {
  if (isCardTemplate(value)) return value;
  if (typeof value === "string" && Object.prototype.hasOwnProperty.call(RETIRED_TEMPLATES, value)) {
    return RETIRED_TEMPLATES[value];
  }
  return DEFAULT_CARD_TEMPLATE;
}

export const PUBLIC_LABELS = {
  scoreName: "Proof Score",
  disclaimer:
    "This is a self-declared Proof Score, not a hiring verdict, background check or credit score. It summarises evidence a person chose to show.",
  watermark: "Grit&Gigs",
} as const;

/** Exact score is shown publicly only once enough items carry checked
 *  evidence; below that the tier is shown so a thin profile cannot present
 *  itself as a precise number. */
export const EXACT_SCORE_MIN_VERIFIED = 3;
