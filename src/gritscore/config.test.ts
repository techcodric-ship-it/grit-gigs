import { describe, expect, it } from "vitest";
import {
  CARD_TEMPLATES,
  CARD_TEMPLATE_IDS,
  DEFAULT_CARD_TEMPLATE,
  DEPTH_CAPS,
  EVIDENCE_VALUE,
  GRITSCORE_PRO,
  SCORE_ENGINE_VERSION,
  depthCapForItemCount,
  isCardTemplate,
  normaliseCardTemplate,
} from "./config";

describe("card templates", () => {
  it("offers exactly one free design and four Pro designs", () => {
    const free = CARD_TEMPLATES.filter((t) => !t.pro);
    expect(free).toHaveLength(1);
    expect(free[0].id).toBe(DEFAULT_CARD_TEMPLATE);
    expect(CARD_TEMPLATES.filter((t) => t.pro)).toHaveLength(4);
    expect(CARD_TEMPLATE_IDS).toEqual(["violet", "gold", "spider", "carbon", "arctic"]);
  });

  it("keeps ids unique and URL-safe", () => {
    expect(new Set(CARD_TEMPLATE_IDS).size).toBe(CARD_TEMPLATE_IDS.length);
    for (const id of CARD_TEMPLATE_IDS) expect(id).toMatch(/^[a-z]+$/);
  });

  it("accepts only known template ids", () => {
    for (const id of CARD_TEMPLATE_IDS) expect(isCardTemplate(id)).toBe(true);
    expect(isCardTemplate("neon")).toBe(false);
    expect(isCardTemplate(null)).toBe(false);
    expect(isCardTemplate(42)).toBe(false);
  });

  it("moves retired designs to the closest live design", () => {
    expect(normaliseCardTemplate("ink")).toBe("gold");
    expect(normaliseCardTemplate("paper")).toBe("arctic");
    expect(normaliseCardTemplate("ocean")).toBe("violet");
    expect(normaliseCardTemplate("space")).toBe("violet");
    expect(normaliseCardTemplate("ember")).toBe("carbon");
    expect(normaliseCardTemplate("mono")).toBe("carbon");
    expect(normaliseCardTemplate("gold")).toBe("gold");
    expect(normaliseCardTemplate("neon")).toBe(DEFAULT_CARD_TEMPLATE);
    expect(normaliseCardTemplate(undefined)).toBe(DEFAULT_CARD_TEMPLATE);
  });

  it("keeps GritScore Pro separate from the platform Pro price", () => {
    expect(GRITSCORE_PRO.priceInr).toBe(99);
    expect(GRITSCORE_PRO.scope).toBe("gritscore");
  });

  it("values platform-recorded barter evidence without changing the score scale", () => {
    expect(EVIDENCE_VALUE.barter_completion).toBe(0.9);
    expect(EVIDENCE_VALUE.barter_review).toBe(0.6);
    // Professional curve: even checked links are not worth a perfect 1.0.
    expect(EVIDENCE_VALUE.liveLink).toBe(0.92);
    expect(EVIDENCE_VALUE.file).toBe(0.6);
    expect(EVIDENCE_VALUE.screenshot).toBe(0.38);
    expect(EVIDENCE_VALUE.none).toBe(0.06);
  });

  it("strictly ceilings thin cards and unlocks full range at six scored works", () => {
    expect(depthCapForItemCount(0)).toBe(300);
    expect(depthCapForItemCount(1)).toBe(500);
    expect(depthCapForItemCount(2)).toBe(590);
    expect(depthCapForItemCount(3)).toBe(660);
    expect(depthCapForItemCount(4)).toBe(720);
    expect(depthCapForItemCount(5)).toBe(790);
    expect(depthCapForItemCount(6)).toBeNull();
    expect(depthCapForItemCount(8)).toBeNull();
    expect(DEPTH_CAPS[DEPTH_CAPS.length - 1]).toBe(790);
  });

  it("has a version stamp so rule changes refresh stored cards automatically", () => {
    expect(SCORE_ENGINE_VERSION).toBeGreaterThanOrEqual(2);
  });
});
