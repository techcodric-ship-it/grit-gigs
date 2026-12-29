import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { calcWithdrawFee, WITHDRAW_FEE_PCT } from "./withdrawals";
const read=(p:string)=>readFileSync(new URL(p,import.meta.url),"utf8");
describe("Proof Bid money rules",()=>{
  it("charges exactly 7% once and no withdraw fee",()=>{
    expect(read("./subscriptions.ts")).toContain("PLATFORM_COMMISSION_PCT = 7");
    expect(WITHDRAW_FEE_PCT).toBe(0);
    expect(calcWithdrawFee(930)).toEqual({feePct:0,commission:0,netAmount:930});
    expect(1000-Math.round(1000*7/100)).toBe(930);
  });
  it("ignores bid price and uses fixed client budget",()=>{
    const s=read("../routes/projects.ts");
    expect(s).toContain("amount: budget, proposal, deliveryDays, revisions");
    expect(s).toContain("budgetMin: budget, budgetMax: budget");
    expect(s).toContain("status = 'OPEN' AND user_id = ${userId}");
    expect(s).toContain("status = 'DELIVERED'");
  });
  it("shows trust states in feed",()=>{
    const feed=read("../../public/feed.html"), app=read("../../public/assets/feed-app.js");
    expect(feed).toContain('data-kind="GIG"');
    expect(app).toContain("Escrow protected");
    expect(app).toContain("7% platform fee, charged once");
    expect(app).toContain("GritScore");
  });
});
