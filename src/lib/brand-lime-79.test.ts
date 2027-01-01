import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const css = readFileSync("public/pulse/pulse.css", "utf8");
const js = readFileSync("public/pulse/pulse.js", "utf8");
const html = readFileSync("public/pulse.html", "utf8");
const layer = css.slice(css.indexOf("brand-lime-100: premium campaign cards"));

describe("brand-lime-100 premium campaign cards", () => {
  it("cache-busts brand-lime-100", () => {
    expect(html).toContain("brand-lime-100");
    expect(html).not.toContain("brand-lime-78");
  });

  it("cover is short with a visible icon, never black-on-black", () => {
    expect(layer).toContain(".camp-cover{position:relative;height:104px");
    expect(layer).toContain(".camp-cover-icon{position:absolute;top:14px;left:14px");
    expect(layer).toContain("color:#BFFF00");
    expect(layer).not.toContain("box-shadow:6px 6px 0");
  });

  it("stats are 2x2 with non-wrapping labels, actions equal width", () => {
    expect(layer).toContain(".camp-stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))");
    expect(layer).toContain(".camp-stat span{display:block");
    expect(layer).toContain("white-space:nowrap;overflow:hidden;text-overflow:ellipsis");
    expect(layer).toContain(".camp-actions{margin-top:auto");
    expect(js).toContain('stat("Submitted"');
    expect(js).not.toContain('stat("Submissions"');
  });

  it("title/meta clamp for alignment, mobile single column", () => {
    expect(layer).toContain("-webkit-line-clamp:2");
    expect(layer).toContain("@media(max-width:760px)");
    expect(layer).toContain(".camp-cards{grid-template-columns:minmax(0,1fr)");
    expect(layer).toContain(".camp-chip.live{background:#BFFF00;color:#111111");
  });
});
