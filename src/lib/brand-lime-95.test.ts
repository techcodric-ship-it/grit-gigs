import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { campaignBudget, campaignFee, commissionFor, escrowRemaining } from "./pulse-core";

const html = readFileSync("public/pulse.html", "utf8");
const js = readFileSync("public/pulse/pulse.js", "utf8");
const routes = readFileSync("src/routes/pulse.ts", "utf8");
const admin = readFileSync("public/admin.html", "utf8");

describe("brand-lime-103 platform fee on top, paid by campaign owner", () => {
  it("cache-busts brand-lime-103", () => {
    expect(html).toContain("brand-lime-103");
    expect(html).not.toContain("brand-lime-94");
  });

  it("tiered fee on top by reward budget, contributor full reward", () => {
    expect(commissionFor(100, false)).toEqual({ pct: 8, fee: 8, net: 100, total: 108 });
    expect(commissionFor(100, true)).toEqual({ pct: 5, fee: 5, net: 100, total: 105 });
    expect(commissionFor(1000, false)).toEqual({ pct: 8, fee: 80, net: 1000, total: 1080 });
    expect(commissionFor(1000, true)).toEqual({ pct: 5, fee: 50, net: 1000, total: 1050 });
  });

  it("escrow total is rewards + owner fee", () => {
    expect(campaignBudget(100, 1, false)).toBe(108);
    expect(campaignBudget(100, 1, true)).toBe(105);
    expect(campaignBudget(100, 3, false)).toBe(324);
    expect(campaignBudget(100, 3, true)).toBe(315);
    expect(campaignFee(100, 3, false)).toBe(24);
    expect(campaignFee(100, 3, true)).toBe(15);
  });

  it("approval releases reward + snapshotted owner fee, credits full reward", () => {
    expect(routes).toContain("platform_fee_pct");
    expect(routes).toContain('feeBasis: "owner_on_top"');
    expect(routes).toContain("net: Number(s.rows[0].reward_inr)");
    expect(routes).not.toContain("businessPlan(s.rows[0].user_id");
    expect(routes).not.toContain("feeBasis: \"contributor\"");
  });

  it("escrow remaining subtracts reward + fee per approval", () => {
    const base = { status: "ACTIVE", payment_status: "PAID", budget_inr: 330, reward_inr: 100, escrow_inr: 220, refunded_inr: 0, platform_fee_pct: 10 };
    expect(escrowRemaining(base, 1)).toBe(220);
    expect(escrowRemaining({ ...base, platform_fee_pct: null, budget_inr: 300, escrow_inr: 200 }, 1)).toBe(200);
  });

  it("copy says owner pays on top and contributor gets full reward", () => {
    expect(js).toContain("You always receive the full reward");
    expect(js).toContain("PULSE Campaign Service Fee (paid by you)");
    expect(js).toContain("feePctForBudget(subtotal,isProPlan())");
    expect(js).not.toContain("normal contributors");
    expect(js).not.toContain("deducted before credit");
    expect(admin).toContain("tiered Free 8%");
    expect(admin).toContain("Contributor gets full reward");
  });
});
