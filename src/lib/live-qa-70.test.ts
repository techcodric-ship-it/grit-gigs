import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
describe("brand-yellow-75 business/earn deep audit", () => {
  const js = read("public/pulse/pulse.js"), css = read("public/pulse/pulse.css"), api = read("src/routes/pulse.ts");
  it("cache-busts 70", () => { expect(read("public/pulse.html")).toContain("brand-yellow-75"); });
  it("submission reward + admin checklist", () => {
    expect(js).toContain("rs(s.reward??s.reward_inr)");
    expect(js).toContain("APPROVAL_CHECKS[missionType(r)]");
    expect(js).not.toContain("Price in photo matches submitted value");
  });
  it("enter defaults to draft, rejected can resubmit", () => {
    expect(js.indexOf('data-mode="draft"')).toBeLessThan(js.indexOf('data-mode="pay"'));
    expect(js).toContain("Resubmit evidence");
  });
  it("earn chips no stray All, sidebar single column", () => {
    expect(js).not.toContain("All categories");
    expect(css).toContain("brand-yellow-75 business/earn fixes");
    expect(css).toContain(".biz-sub{grid-template-columns:1fr!important}");
  });
  it("business profile + billing renew", () => {
    expect(js).toContain("bizProfile?.profile");
    expect(js).toContain("brandName:d.get");
    expect(js).toContain("Renew / extend");
  });
  it("backend money guards", () => {
    expect(api).toContain("PAYMENT_CAPTURED_UNAPPLIED");
    expect(api).toContain("gateway_order_id IS NULL RETURNING");
    expect(api).toContain("Dispute payout is only for submitted evidence");
    expect(api).toContain('["PENDING","PROCESSING"].includes(w.rows[0].status)');
    expect(api).toContain("Summary (approved only)");
  });
});
