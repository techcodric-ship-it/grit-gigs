import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  campaignBudget, campaignFee, campaignPricing, feePctForBudget, feePerApproval,
  normalizeCampaignFeeTiers, DEFAULT_CAMPAIGN_FEE_TIERS, CAMPAIGN_FEE_LABEL,
} from "./pulse-core";

const html = readFileSync("public/pulse.html", "utf8");
const js = readFileSync("public/pulse/pulse.js", "utf8");
const routes = readFileSync("src/routes/pulse.ts", "utf8");
const admin = readFileSync("public/admin.html", "utf8");

describe("brand-lime-105 tiered PULSE Campaign Service Fee", () => {
  it("cache-busts brand-lime-105", () => {
    expect(html).toContain("brand-lime-105");
    expect(html).not.toContain("brand-lime-95");
  });

  it("tiers by total reward budget: Free 8/6/5/4, Pro 5/4/3/2.5", () => {
    expect(DEFAULT_CAMPAIGN_FEE_TIERS).toEqual([
      { upTo: 5000, freePct: 8, proPct: 5 },
      { upTo: 10000, freePct: 6, proPct: 4 },
      { upTo: 25000, freePct: 5, proPct: 3 },
      { upTo: null, freePct: 4, proPct: 2.5 },
    ]);
    for (const [budget, free, pro] of [
      [5000, 8, 5], [5001, 6, 4], [10000, 6, 4], [10001, 5, 3],
      [25000, 5, 3], [25001, 4, 2.5], [100000, 4, 2.5],
    ] as const) {
      expect(feePctForBudget(budget, false)).toBe(free);
      expect(feePctForBudget(budget, true)).toBe(pro);
    }
  });

  it("spec example: ₹100 x 100 = ₹10,000 rewards, Free ₹10,600 / Pro ₹10,400", () => {
    expect(campaignPricing(100, 100, false)).toMatchObject(
      { rewardTotal: 10000, pct: 6, fee: 600, total: 10600 });
    expect(campaignPricing(100, 100, true)).toMatchObject(
      { rewardTotal: 10000, pct: 4, fee: 400, total: 10400 });
    expect(campaignBudget(100, 100, false)).toBe(10600);
    expect(campaignFee(100, 100, true)).toBe(400);
  });

  it("rounds money to two decimals; contributor reward never deducted", () => {
    expect(campaignPricing(333, 3, false)).toMatchObject({ rewardTotal: 999, pct: 8, fee: 79.92, total: 1078.92 });
    expect(feePerApproval(100, 2.5)).toBe(2.5);
    expect(feePerApproval(25, 2.5)).toBe(0.63);
    expect(routes).toContain("net: Number(s.rows[0].reward_inr)");
    expect(routes).toContain('feeBasis: "owner_on_top"');
  });

  it("admin-configurable tiers are validated", () => {
    expect(normalizeCampaignFeeTiers(DEFAULT_CAMPAIGN_FEE_TIERS)).toEqual(DEFAULT_CAMPAIGN_FEE_TIERS);
    expect(normalizeCampaignFeeTiers([{ upTo: null, freePct: 7, proPct: 3.5 }]))
      .toEqual([{ upTo: null, freePct: 7, proPct: 3.5 }]);
    expect(normalizeCampaignFeeTiers([{ upTo: 5000, freePct: 8, proPct: 5 }])).toBeNull();
    expect(normalizeCampaignFeeTiers([
      { upTo: 10000, freePct: 8, proPct: 5 }, { upTo: 5000, freePct: 6, proPct: 4 },
      { upTo: null, freePct: 4, proPct: 2.5 }])).toBeNull();
    expect(normalizeCampaignFeeTiers([{ upTo: null, freePct: 99, proPct: 5 }])).toBeNull();
    expect(normalizeCampaignFeeTiers("nope")).toBeNull();
    // Custom tiers actually drive pricing.
    const custom = [{ upTo: null, freePct: 10, proPct: 1 }];
    expect(campaignPricing(100, 10, false, custom).fee).toBe(100);
    expect(campaignPricing(100, 10, true, custom).fee).toBe(10);
  });

  it("server calculates + snapshots fee; admin endpoints exist", () => {
    for (const s of ["pulse_platform_settings", "campaignFeeTiers", "campaignPricing(",
      '"/pulse/admin/fee-tiers"', "CAMPAIGN_FEE_TIERS_UPDATED", "platform_fee_plan",
      "ALTER COLUMN platform_fee_pct TYPE REAL", "feeBreakdown"])
      expect(routes, s).toContain(s);
    expect(CAMPAIGN_FEE_LABEL).toBe("PULSE Campaign Service Fee");
  });

  it("budget preview + admin editor show the breakdown", () => {
    for (const s of ["PULSE Campaign Service Fee", "feePctForBudget(subtotal,isProPlan())",
      "This fee covers campaign publishing, contributor discovery, submission management and campaign tracking",
      "Taxes &amp; payment processing (separate)", "data-save-fee-tiers", "Save fee tiers",
      "₹10,600", "₹10,400"])
      expect(js, s).toContain(s);
    expect(js).not.toContain("feePct=isProPlan()?5:10");
    expect(admin).toContain("tiered Free 8%");
    expect(admin).not.toContain("Free 10%, Business Pro 5%");
  });
});
