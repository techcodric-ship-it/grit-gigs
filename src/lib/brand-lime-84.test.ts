import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { computeGritScore } from "./pulse-core";
const html = readFileSync("public/pulse.html", "utf8");
const routes = readFileSync("src/routes/pulse.ts", "utf8");
const base = { rejected:0, posts:0, comments:0, likes:0, votes:0 };
describe("brand-lime-103 strict GritScore", () => {
  it("cache-busts brand-lime-103", () => {
    expect(html).toContain("brand-lime-103");
    expect(html).not.toContain("brand-lime-83");
  });
  it("social farming alone earns nothing", () => {
    expect(computeGritScore({ ...base, approved:0, posts:500, comments:500, likes:5000, votes:5000 }).score).toBe(300);
  });
  it("one approval is a small step, ten diverse approvals stay strict", () => {
    const one = computeGritScore({ ...base, approved:1, distinctBusinesses:1, approvedWithEvidence:1, recentApproved:1 });
    const ten = computeGritScore({ ...base, approved:10, distinctBusinesses:10, approvedWithEvidence:10, recentApproved:10, posts:100, comments:100, likes:1000, votes:1000 });
    expect(one.score).toBeLessThan(350);
    expect(ten.score).toBeGreaterThan(580);
    expect(ten.score).toBeLessThan(650);
    expect(ten.breakdown.community).toBeLessThanOrEqual(25);
  });
  it("same-business farming, rejections and decay all cut the score", () => {
    const diverse = computeGritScore({ ...base, approved:20, distinctBusinesses:20, approvedWithEvidence:20, recentApproved:20 });
    const farmed = computeGritScore({ ...base, approved:20, distinctBusinesses:1, approvedWithEvidence:0, recentApproved:20 });
    const rejected = computeGritScore({ ...base, approved:10, rejected:10, distinctBusinesses:10, recentApproved:10 });
    const stale = computeGritScore({ ...base, approved:20, distinctBusinesses:20, approvedWithEvidence:20, recentApproved:0, staleApproved:20 });
    expect(farmed.score).toBeLessThan(diverse.score - 50);
    expect(rejected.score).toBeLessThan(450);
    expect(stale.score).toBeLessThan(diverse.score - 80);
    expect(stale.breakdown.decay).toBeLessThan(0);
  });
  it("queries feed diversity, evidence and decay; legacy card lift is capped", () => {
    expect(routes).toContain("distinct_businesses");
    expect(routes).toContain("approved_with_evidence");
    expect(routes).toContain("stale_approved");
    expect(routes).toContain("pulse.score + 100");
  });
});
