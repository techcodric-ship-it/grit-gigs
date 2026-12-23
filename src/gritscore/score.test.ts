import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG, EVIDENCE_VALUE } from "./config";
import {
  barterBonusFor,
  buildTips,
  componentBreakdown,
  computeScore,
  dateCoherence,
  scoreTier,
  skillsCoherence,
  toMonthIndex,
  type ScoreItemInput,
} from "./score";

const strong = (over: Partial<ScoreItemInput> = {}): ScoreItemInput => ({
  evidenceType: "liveLink",
  complexity: 5,
  clarity: 5,
  hasQuantifiedImpact: true,
  skills: ["typescript", "react", "postgres"],
  startDate: "2023-01",
  endDate: "2023-12",
  ...over,
});

const weak = (over: Partial<ScoreItemInput> = {}): ScoreItemInput => ({
  evidenceType: "none",
  complexity: 1,
  clarity: 1,
  hasQuantifiedImpact: false,
  skills: [],
  ...over,
});

describe("computeScore", () => {
  it("returns the floor for an empty card, never NaN", () => {
    const r = computeScore({ items: [], verificationTier: "self_reported" });
    expect(r.score).toBe(300);
    expect(r.tier).toBe("Starter");
    expect(r.weightedSum).toBe(0);
    expect(Number.isFinite(r.score)).toBe(true);
  });

  it("no evidence, vague work stays in Starter and is capped", () => {
    const r = computeScore({
      items: [weak(), weak()],
      verificationTier: "self_reported",
    });
    expect(r.components.proof).toBeCloseTo(EVIDENCE_VALUE.none, 5);
    expect(r.components.impact).toBe(0);
    expect(r.score).toBeLessThan(500);
    expect(r.tier).toBe("Starter");
  });

  it("checked links alone cap at 720; Legend needs depth plus a referee", () => {
    const four = computeScore({
      items: [strong(), strong(), strong(), strong()],
      verificationTier: "evidence_checked",
    });
    expect(four.components.proof).toBeCloseTo(0.92, 5);
    expect(four.components.impact).toBe(1);
    expect(four.components.clarity).toBe(1);
    expect(four.score).toBe(720);
    expect(four.capReason).toBe("evidence_checked");

    const legend = computeScore({
      items: Array.from({ length: 6 }, () => strong()),
      verificationTier: "third_party_confirmed",
      confirmedReferees: 2,
      reviewCount: 5,
      reviewAverage: 5,
    });
    expect(legend.score).toBeGreaterThanOrEqual(850);
    expect(legend.tier).toBe("Legend");
    expect(legend.capped).toBe(false);
  });

  it("742 requires five scored items with a referee and reviews", () => {
    const four = computeScore({
      items: Array.from({ length: 4 }, () => strong()),
      verificationTier: "third_party_confirmed",
      confirmedReferees: 1,
      reviewCount: 3,
      reviewAverage: 5,
    });
    expect(four.score).toBeLessThan(742);
    const five = computeScore({
      items: Array.from({ length: 5 }, () => strong()),
      verificationTier: "third_party_confirmed",
      confirmedReferees: 1,
      reviewCount: 3,
      reviewAverage: 5,
    });
    expect(five.score).toBeGreaterThanOrEqual(742);
  });

  it("one decent self-reported item starts around 450-500", () => {
    const decent = computeScore({
      items: [weak({ complexity: 3, clarity: 4, skills: ["react"], startDate: "2024-01", endDate: "2024-03" })],
      verificationTier: "self_reported",
    });
    expect(decent.score).toBeGreaterThanOrEqual(440);
    expect(decent.score).toBeLessThanOrEqual(500);
    const withScreenshot = computeScore({
      items: [weak({ evidenceType: "screenshot", complexity: 3, clarity: 4, skills: ["react"], startDate: "2024-01", endDate: "2024-03" })],
      verificationTier: "self_reported",
    });
    expect(withScreenshot.score).toBeGreaterThanOrEqual(450);
    expect(withScreenshot.score).toBeLessThanOrEqual(500);
  });

  it("mixed evidence lands in the middle of the scale", () => {
    const items = [
      strong(),
      strong({ evidenceType: "file", complexity: 3, clarity: 4, hasQuantifiedImpact: false }),
      weak({ evidenceType: "screenshot", complexity: 3, clarity: 4, skills: ["typescript"] }),
    ];
    const r = computeScore({ items, verificationTier: "evidence_checked" });
    expect(r.score).toBeGreaterThanOrEqual(500);
    expect(r.score).toBeLessThan(850);
  });

  it("each completed barter adds a modest diminishing bonus on top of the cap", () => {
    const base = computeScore({ items: [strong()], verificationTier: "evidence_checked" });
    const one = computeScore({
      items: [strong(), strong({ evidenceType: "barter_completion" })],
      verificationTier: "evidence_checked",
    });
    const two = computeScore({
      items: [strong(), strong({ evidenceType: "barter_completion" }), strong({ evidenceType: "barter_completion" })],
      verificationTier: "evidence_checked",
    });
    expect(one.score - base.score).toBe(18);
    expect(two.score - one.score).toBe(16);
    expect(barterBonusFor(1)).toBe(18);
    expect(barterBonusFor(4)).toBe(60);
    expect(barterBonusFor(20)).toBe(78);
    expect(barterBonusFor(0, 3)).toBe(12);
  });

  it("caps self-reported cards at 540 even when the arithmetic is higher", () => {
    const items = [strong(), strong(), strong(), strong()];
    const r = computeScore({ items, verificationTier: "self_reported" });
    expect(r.rawScore).toBeGreaterThan(540);
    expect(r.score).toBe(540);
    expect(r.capped).toBe(true);
    expect(r.tier).toBe("Rising");
  });

  it("lets a referee lift the cap on the same evidence", () => {
    const items = [strong(), strong(), strong(), strong()];
    const self = computeScore({ items, verificationTier: "self_reported" });
    const confirmed = computeScore({ items, verificationTier: "third_party_confirmed" });
    expect(self.score).toBe(540);
    // Depth ceiling (4 items = 720) still applies after the referee lift.
    expect(confirmed.score).toBe(720);
    expect(confirmed.score).toBeGreaterThan(self.score);
  });

  it("keeps a one-work card strict even with a confirmed referee", () => {
    const r = computeScore({
      items: [strong()],
      verificationTier: "third_party_confirmed",
    });
    expect(r.itemCount).toBe(1);
    expect(r.rawScore).toBeGreaterThan(500);
    expect(r.score).toBe(500);
    expect(r.tier).toBe("Rising");
    expect(r.capped).toBe(true);
    expect(r.capReason).toBe("thin_evidence");
  });

  it("lifts the depth ceiling only as scored work is added", () => {
    const one = computeScore({ items: [strong()], verificationTier: "third_party_confirmed" });
    const two = computeScore({ items: [strong(), strong()], verificationTier: "third_party_confirmed" });
    const three = computeScore({ items: [strong(), strong(), strong()], verificationTier: "third_party_confirmed" });
    const four = computeScore({ items: [strong(), strong(), strong(), strong()], verificationTier: "third_party_confirmed" });
    expect(one.cap).toBe(500);
    expect(two.cap).toBe(590);
    expect(three.cap).toBe(660);
    expect(four.cap).toBe(720);
    expect(four.score).toBeGreaterThan(three.score);
  });

  it("skill depth saturates: two strong items beat ten weak ones", () => {
    const deep = computeScore({ items: [strong(), strong()], verificationTier: "evidence_checked" });
    const wide = computeScore({
      items: Array.from({ length: 10 }, () => weak()),
      verificationTier: "evidence_checked",
    });
    expect(deep.components.skillDepth).toBeGreaterThan(wide.components.skillDepth);
  });

  it("clamps out-of-range complexity and clarity instead of producing nonsense", () => {
    const r = computeScore({
      items: [strong({ complexity: 99, clarity: -4 })],
      verificationTier: "evidence_checked",
    });
    expect(r.components.skillDepth).toBeLessThanOrEqual(1);
    expect(r.components.clarity).toBeGreaterThanOrEqual(0);
    expect(r.score).toBeLessThanOrEqual(900);
  });

  it("never exceeds the 900 ceiling", () => {
    const items = Array.from({ length: 8 }, () => strong());
    const r = computeScore({ items, verificationTier: "third_party_confirmed" });
    expect(r.score).toBeLessThanOrEqual(900);
  });

  it("respects weight overrides without touching the pure function", () => {
    const proofItems = Array.from({ length: 6 }, () => strong());
    const clarityItems = Array.from({ length: 6 }, () => weak({ clarity: 5 }));
    const proofHeavy = computeScore(
      { items: proofItems, verificationTier: "third_party_confirmed" },
      { ...DEFAULT_CONFIG, weights: { proof: 1, skillDepth: 0, impact: 0, consistency: 0, clarity: 0 } },
    );
    const clarityHeavy = computeScore(
      { items: clarityItems, verificationTier: "third_party_confirmed" },
      { ...DEFAULT_CONFIG, weights: { proof: 0, skillDepth: 0, impact: 0, consistency: 0, clarity: 1 } },
    );
    expect(proofHeavy.score).toBeGreaterThan(840);
    expect(clarityHeavy.score).toBe(900);
  });
});

describe("tier cutoffs", () => {
  it.each([
    [300, "Starter"],
    [499, "Starter"],
    [500, "Rising"],
    [649, "Rising"],
    [650, "Solid"],
    [749, "Solid"],
    [750, "Elite"],
    [849, "Elite"],
    [850, "Legend"],
    [900, "Legend"],
  ] as const)("%i → %s", (score, tier) => {
    expect(scoreTier(score)).toBe(tier);
  });
});

describe("date parsing and coherence", () => {
  it("parses year, year-month and full dates", () => {
    expect(toMonthIndex("2024")).toBe(2024 * 12);
    expect(toMonthIndex("2024-06")).toBe(2024 * 12 + 5);
    expect(toMonthIndex("2024-06-15")).toBe(2024 * 12 + 5);
    expect(toMonthIndex("not a date")).toBeNull();
    expect(toMonthIndex("1800-01")).toBeNull();
    expect(toMonthIndex("2024-13")).toBeNull();
  });

  it("scores a continuous timeline above a gappy one", () => {
    const continuous = dateCoherence([
      { ...weak(), startDate: "2021-01", endDate: "2021-12" },
      { ...weak(), startDate: "2022-01", endDate: "2022-12" },
      { ...weak(), startDate: "2023-01", endDate: "2023-12" },
    ]);
    const gappy = dateCoherence([
      { ...weak(), startDate: "2015-01", endDate: "2015-02" },
      { ...weak(), startDate: "2024-01", endDate: "2024-02" },
    ]);
    expect(continuous).toBeGreaterThan(gappy);
  });

  it("penalises impossible ranges", () => {
    const ok = dateCoherence([{ ...weak(), startDate: "2023-01", endDate: "2023-12" }]);
    const bad = dateCoherence([{ ...weak(), startDate: "2023-12", endDate: "2023-01" }]);
    expect(bad).toBeLessThan(ok);
  });

  it("does not crash on undated items", () => {
    expect(dateCoherence([weak()])).toBe(0.3);
  });
});

describe("skills coherence", () => {
  it("rewards overlapping skills and breadth", () => {
    const coherent = skillsCoherence([
      { ...weak(), skills: ["react", "typescript"] },
      { ...weak(), skills: ["react", "node"] },
    ]);
    const scattered = skillsCoherence([
      { ...weak(), skills: ["react"] },
      { ...weak(), skills: ["welding"] },
    ]);
    expect(coherent).toBeGreaterThan(scattered);
  });

  it("returns a neutral baseline when no skills are listed", () => {
    expect(skillsCoherence([weak()])).toBe(0.3);
  });
});

describe("tips and breakdown", () => {
  it("prioritises missing proof and quantifiable impact", () => {
    const items = [weak(), weak()];
    const r = computeScore({ items, verificationTier: "self_reported" });
    const tips = buildTips(r, items);
    expect(tips.length).toBeGreaterThan(0);
    expect(tips.length).toBeLessThanOrEqual(5);
    expect(tips.join(" ").toLowerCase()).toMatch(/proof|link|quantify|hard part/);
  });

  it("explains the self-reported cap instead of hiding it", () => {
    const items = [strong(), strong(), strong(), strong()];
    const r = computeScore({ items, verificationTier: "self_reported" });
    const tips = buildTips(r, items);
    expect(tips[0]).toMatch(/capped at 540/i);
  });

  it("never exposes a numeric formula in the breakdown", () => {
    const r = computeScore({ items: [strong()], verificationTier: "evidence_checked" });
    const breakdown = componentBreakdown(r);
    expect(breakdown).toHaveLength(5);
    expect(JSON.stringify(breakdown)).not.toMatch(/0\.3|weightedSum|300 \+ 600/);
  });
});
