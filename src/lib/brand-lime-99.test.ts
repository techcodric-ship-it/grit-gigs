import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync("public/pulse.html", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");
const js = readFileSync("public/pulse/pulse.js", "utf8");

describe("brand-lime-103 Earn mission cards premium redesign", () => {
  it("cache-busts brand-lime-103", () => {
    expect(html).toContain("brand-lime-103");
    expect(html).not.toContain("brand-lime-98");
  });

  it("mission card shows type icon, business, urgency and full-reward panel", () => {
    expect(js).toContain('class="row-card mission mission-card2 earn-card"');
    expect(js).toContain("icon(CAMPAIGN_TYPE_META[t].icon)");
    expect(js).toContain('class="earn-top"');
    expect(js).toContain("Almost full");
    expect(js).toContain("full reward · per approval");
    expect(js).toContain('class="btn small earn-view" data-mission=');
    // 0% match and duplicate category chips are hidden
    expect(js).toContain("Number(m.matchScore)>0");
    expect(js).toContain("CAMPAIGN_TYPE_META[t].short.toLowerCase()");
  });

  it("premium card styling: lime accent rail, reward panel, lime View Details", () => {
    expect(css).toContain("brand-lime-103: Earn mission cards premium redesign");
    expect(css).toMatch(/\.earn-card::before\{[^}]*linear-gradient\(180deg,#BFFF00,#84CC16\)/);
    expect(css).toMatch(/\.earn-card \.mission-side\{[^}]*background:#FAFAFA;border:1px solid #EDEFF1;border-radius:18px/);
    expect(css).toMatch(/\.earn-card \.earn-view\{background:#BFFF00!important;color:#111111!important/);
    expect(css).toMatch(/\.earn-card \.mission-reward\{[^}]*font-size:30px/);
    expect(css).toMatch(/@media\(max-width:680px\)\{\s*html body #app \.earn-card\{grid-template-columns:52px/);
  });
});
