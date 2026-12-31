import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { dedupePeopleRows, escrowRemaining, pctOrNull } from "./pulse-core";
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("brand-yellow-68 money/hub/sidebar/stat/fade", () => {
  const js = read("public/pulse/pulse.js");
  const css = read("public/pulse/pulse.css");
  const api = read("src/routes/pulse.ts");

  it("cache-busts brand-yellow-68", () => {
    expect(read("public/pulse.html")).toContain("brand-yellow-68");
    expect(js).toContain("brand-yellow-68");
  });

  it("money semantics: mission earnings only, paid vs pending payouts", () => {
    expect(api).toContain("kind IN ('MISSION_REWARD','DISPUTE_REFUND')");
    expect(api).toContain("status='COMPLETED') payouts_completed");
    expect(api).toContain("status IN ('PENDING','PROCESSING')) payouts_pending");
    expect(js).toContain('"Mission earnings"');
    expect(js).toContain("top-ups, admin credit and refunds are not earnings");
    expect(js).toContain('"Withdrawn (paid)"');
    expect(js).toContain('"Completed payouts"');
    expect(js).toContain("pending admin payout");
  });

  it("approval rate needs decided submissions everywhere", () => {
    expect(pctOrNull(0, 0)).toBeNull();
    expect(pctOrNull(1, 0)).toBe(100);
    expect(api).toContain("approval_rate = pctOrNull");
    expect(js).toContain("No decided submissions yet");
    expect(js).not.toContain("Math.round(app/sub*100)");
  });

  it("escrow: closed/unpaid hold none, dispute payout leaves escrow", () => {
    const base = { status: "ACTIVE", payment_status: "PAID", budget_inr: 100, reward_inr: 20, escrow_inr: 100, refunded_inr: 0 };
    expect(escrowRemaining(base, 1)).toBe(80);
    expect(escrowRemaining({ ...base, status: "CLOSED" }, 1)).toBe(0);
    expect(escrowRemaining({ ...base, payment_status: "PENDING" }, 0)).toBe(0);
    expect(escrowRemaining({ ...base, escrow_inr: 60 }, 1)).toBe(60);
    expect(escrowRemaining({ ...base, refunded_inr: 30 }, 1)).toBe(50);
    expect(api).toContain("escrow_remaining:escrowRemaining(c,c.approved)");
    expect(read("src/lib/withdrawals.ts")).toContain("MIN_WITHDRAWAL_INR = 100");
    expect(api).toContain("minWithdrawal: MIN_WITHDRAWAL_INR");
    expect(api).toContain("minimum ₹100");
    expect(js).toContain("w.minWithdrawal||100");
    expect(js).not.toContain("w.minWithdrawal||1)");
    expect(read("public/admin.html")).toContain("(₹, 0 for none)");
    expect(read("public/blog-gritscore-proof-score-freelancers-india-2027.html")).toContain("₹99 once");
    expect(js).toContain("c.escrow_remaining!==undefined");
  });

  it("hub slug canonical: count, feed, composer, buttons agree", () => {
    expect(api).toContain("lower(p.community_slug)=lower(c.slug)");
    expect(api).toContain("lower(p.community_slug)=lower($2)");
    expect(api).toContain("[comm.rows[0].slug, req.user!.id,");
    expect(js).toContain("const slugKey=");
    expect(js).toContain('state.sort==="following"&&!state.community');
    expect(js).toContain("Loading hub…");
    expect(js).toContain('${owner?"":hubJoinBtn(c)}');
    expect(js).toContain("visiblePosts");
  });

  it("duplicate Ajith collapses, same name different city stays", () => {
    const rows = dedupePeopleRows([
      { id: "1", name: "Ajith Kumar", city: "Chennai" },
      { id: "2", name: "Ajith Kumar — Approved", city: "Chennai" },
      { id: "3", name: "Ajith Kumar", city: "Madurai" },
      { id: "4", name: "Srii May", city: "Chennai", email: "a@b.c" },
      { id: "5", name: "Other Name", city: "Salem", email: "A@b.c" },
    ]);
    expect(rows.map((r) => r.id)).toEqual(["1", "3", "4"]);
  });

  it("sidebar settings reachable, stats compact, no fade", () => {
    expect(css).toContain("brand-yellow-68: money/hub/sidebar/stat/fade lock");
    expect(css).toContain("#sideProfile{position:static!important");
    expect(css).toMatch(/@media\(min-width:1101px\)\{[^}]*\.stats-grid\{grid-template-columns:repeat\(4/);
    expect(css).toContain("html body #app *,html body #rightRail *,html body .sidebar *{animation:none!important}");
    expect(css).toContain(".pl-ring{animation:plSpin");
  });
});
