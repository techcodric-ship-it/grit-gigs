// Chain Barter + Client Unlock — pure logic (no DB), unit-tested.
//
// Normal 1:1 barter stays as-is. When no direct match exists, a chain of
// 3–4 freelancers can still close the loop: each member offers a skill the
// next member needs, and needs a skill the previous member offers.
// No barter credits anywhere: delivery, review and completion all happen
// inside the platform, exactly like a normal barter.
//
// Levels:
//   Level 1 — complete a barter (normal or chain)
//   Level 2 — GritScore proof ready (card carries barter proof)
//   Level 3 — client intro unlock (similar client work only)

export interface ChainRequest {
  id: string;
  userId: string;
  skillOffered: string;
  skillNeeded: string;
  offerCategory?: string | null;
  needCategory?: string | null;
}

const STOP = new Set(["a", "an", "the", "for", "and", "with", "in", "of", "to", "my", "your", "i", "need", "want", "offer", "service", "services", "work", "help"]);

export function skillTokens(raw: string | null | undefined): string[] {
  return String(raw ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9+#/ ]+/g, " ")
    .split(/[\s,/]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 1 && !STOP.has(t));
}

/** Does an offered skill satisfy a needed skill? Token overlap or category. */
export function skillMatches(offered: string, needed: string, offerCategory?: string | null, needCategory?: string | null): boolean {
  if (offerCategory && needCategory && offerCategory.trim().toLowerCase() === needCategory.trim().toLowerCase()) return true;
  const a = new Set(skillTokens(offered));
  const b = skillTokens(needed);
  if (!a.size || !b.length) return false;
  // Exact phrase containment counts (e.g. "logo design" inside "logo design for cafe").
  const ao = offered.toLowerCase().trim();
  const bn = needed.toLowerCase().trim();
  if (ao.length > 2 && bn.includes(ao)) return true;
  if (bn.length > 2 && ao.includes(bn)) return true;
  const hits = b.filter((t) => a.has(t)).length;
  // One shared meaningful token is enough for short skills; longer needs
  // require at least half their tokens to be covered.
  return hits >= Math.max(1, Math.ceil(b.length / 2));
}

/** A gives to B when A's offer matches B's need. */
export function givesTo(a: ChainRequest, b: ChainRequest): boolean {
  return a.userId !== b.userId && skillMatches(a.skillOffered, b.skillNeeded, a.offerCategory, b.needCategory);
}

/** Direct 1:1 match: each side gives the other what they need. */
export function isDirectMatch(a: ChainRequest, b: ChainRequest): boolean {
  return givesTo(a, b) && givesTo(b, a);
}

export interface ChainProposal {
  /** Members in cycle order: member[i] gives to member[i+1], last gives to first. */
  members: ChainRequest[];
  size: number;
}

function cycleKey(members: ChainRequest[]): string {
  return members.map((m) => m.id).sort().join("|");
}

/**
 * Find 3–4 member cycles that include `start` (the request with no direct
 * match). Distinct users only, no member repeated, shortest chains first.
 */
export function findChains(requests: ChainRequest[], startId: string, limit = 5): ChainProposal[] {
  const start = requests.find((r) => r.id === startId);
  if (!start) return [];
  const pool = requests.filter((r) => r.id !== startId);
  const out: ChainProposal[] = [];
  const seen = new Set<string>();

  const dfs = (path: ChainRequest[]) => {
    if (out.length >= limit * 2) return;
    const last = path[path.length - 1];
    // Close the loop back to start (chain of 3 or 4 total).
    if (path.length >= 3 && givesTo(last, start)) {
      const key = cycleKey(path);
      if (!seen.has(key)) {
        seen.add(key);
        out.push({ members: [...path], size: path.length });
      }
      return;
    }
    if (path.length >= 4) return;
    for (const next of pool) {
      if (path.some((p) => p.id === next.id || p.userId === next.userId)) continue;
      if (!givesTo(last, next)) continue;
      // A direct partner of start belongs to normal barter, not a chain.
      if (path.length === 1 && isDirectMatch(start, next)) continue;
      path.push(next);
      dfs(path);
      path.pop();
    }
  };
  dfs([start]);
  return out.sort((a, b) => a.size - b.size).slice(0, limit);
}

/** True when the ordered members form a valid closed cycle. */
export function isValidChain(members: ChainRequest[]): boolean {
  if (members.length < 3 || members.length > 4) return false;
  if (new Set(members.map((m) => m.userId)).size !== members.length) return false;
  return members.every((m, i) => givesTo(m, members[(i + 1) % members.length]));
}

// ── Levels ────────────────────────────────────────────────────────────────

export interface LevelInput {
  completedBarters: number; // normal + chain completions
  hasGritScoreCard: boolean;
  hasBarterProof: boolean; // card carries a barter_completion item
}

export interface LevelState {
  level: 0 | 1 | 2 | 3;
  level1Done: boolean;
  level2Done: boolean;
  clientUnlocked: boolean;
  nextStep: string;
}

export function computeLevel(input: LevelInput): LevelState {
  const level1Done = input.completedBarters >= 1;
  const level2Done = level1Done && input.hasGritScoreCard && input.hasBarterProof;
  const clientUnlocked = level2Done;
  const level = (clientUnlocked ? 3 : level2Done ? 2 : level1Done ? 1 : 0) as LevelState["level"];
  const nextStep = !level1Done
    ? "Complete your first barter — normal or chain — to reach Level 1."
    : !input.hasGritScoreCard
      ? "Create your free GritScore card so your completed barter becomes proof (Level 2)."
      : !input.hasBarterProof
        ? "Open your GritScore card once so your barter proof is added (Level 2)."
        : "Client intros unlocked — similar client work is open for you (Level 3).";
  return { level, level1Done, level2Done, clientUnlocked, nextStep };
}

/** Client work is shown only when its skill is similar to a completed barter skill. */
export function isSimilarClientWork(workSkill: string, completedSkills: string[]): boolean {
  return completedSkills.some((s) => skillMatches(s, workSkill) || skillMatches(workSkill, s));
}

// ── Money ─────────────────────────────────────────────────────────────────

export const WITHDRAWAL_COMMISSION_PCT = 0; // no withdrawal fee

export function withdrawalCommission(amountInr: number): { commission: number; netAmount: number } {
  const amount = Math.max(0, Math.round(amountInr));
  const commission = Math.round((amount * WITHDRAWAL_COMMISSION_PCT) / 100);
  return { commission, netAmount: amount - commission };
}
