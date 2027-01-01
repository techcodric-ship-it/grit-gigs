import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const css = readFileSync("public/pulse/pulse.css", "utf8");
const js = readFileSync("public/pulse/pulse.js", "utf8");
const html = readFileSync("public/pulse.html", "utf8");
const layer = css.slice(
  css.indexOf("brand-lime-105: profile-card GritScore shield visible"),
  css.indexOf("brand-lime-105: leaderboard gold"),
);

describe("brand-lime-105 profile-card GritScore shield", () => {
  it("cache-busts brand-lime-105", () => {
    expect(html).toContain("brand-lime-105");
    expect(html).not.toContain("brand-lime-79");
  });

  it("profile card renders the shield badge inside pc-score", () => {
    expect(js).toContain('class="pc-score" data-go="gritscore"><span class="shield-badge">${icon("shield")}');
  });

  it("shield icon is electric lime on the black badge, never black-on-black", () => {
    expect(layer).toContain(".profile-card .pc-score .shield-badge{background:#111111!important;color:#BFFF00!important}");
    expect(layer).toContain(".shield-badge svg{color:#BFFF00!important;stroke:#BFFF00!important;fill:none!important");
    expect(layer).toContain(".shield-badge svg path{stroke:#BFFF00!important;fill:none!important}");
    expect(layer).not.toContain("stroke:#111111");
  });

  it("other black icon chips inherit a visible stroke", () => {
    expect(layer).toContain("stroke:currentColor");
  });
});
