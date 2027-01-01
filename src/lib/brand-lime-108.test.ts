import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const html = readFileSync("public/pulse.html", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");
const js = readFileSync("public/pulse/pulse.js", "utf8");
const api = readFileSync("src/routes/pulse.ts", "utf8");
const layer = css.slice(css.indexOf("brand-lime-108: escrow info card"));
describe("brand-lime-108 escrow card + business tabs + completed campaign", () => {
  it("cache-busts css and js", () => {
    expect(html).toContain("/pulse/pulse.css?v=brand-lime-108");
    expect(html).toContain("/pulse/pulse.js?v=brand-lime-108");
  });
  it("escrow info is structured, not a wall of text", () => {
    expect(js).toContain('class="escrow-info"');
    expect(js).toContain("How escrow &amp; the fee work");
    expect(js).toContain("escrow-fee-row");
    expect(js).toContain("₹5,001–₹10,000");
    expect(js).toContain("Free total <strong>₹10,600</strong>");
    expect(js).not.toContain('class="budget-info"');
    expect(layer).toContain(".escrow-fee-row{display:grid");
  });
  it("business tabs stay one row, Billing never wraps below", () => {
    expect(layer).toContain("html body #app .biz-tabs{display:flex!important;flex-wrap:nowrap!important");
    expect(layer).toContain("overflow-x:auto!important");
    expect(layer).toContain(".biz-tabs button.active{background:#BFFF00!important;color:#111111!important");
  });
  it("1/1 approved campaign shows Completed, not Live", () => {
    expect(js).toContain("approved>=slots&&pay===\"PAID\"");
    expect(js).toContain('label=completed?"Completed"');
    expect(layer).toContain(".camp-chip.completed");
  });
  it("backend completes campaign when approvals fill slots", () => {
    expect(api).toContain("UPDATE pulse_campaigns SET status='COMPLETED'");
    expect(api).toContain("campaignCompleted");
  });
});
