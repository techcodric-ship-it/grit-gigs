import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const html = readFileSync("public/pulse.html", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");
describe("brand-lime-104 mission detail button + platform scale", () => {
  it("cache-busts brand-lime-104", () => {
    expect(html).toContain("brand-lime-104");
    expect(html).not.toContain("brand-lime-99");
  });
  it("mission detail modal scrolls with sticky Accept footer", () => {
    expect(css).toMatch(/\.modal-mission-detail\{overflow-y:auto!important;overflow-x:hidden!important;max-height:calc\(100dvh - 36px\)!important/);
    expect(css).toMatch(/\.modal-mission-detail \.md-actions\{position:sticky;bottom:0/);
    expect(css).toMatch(/\.modal-mission-detail \.md-actions \.btn\{min-height:50px\}/);
  });
  it("platform scale is calmer, inputs stay 16px on mobile", () => {
    expect(css).toContain("text-size-adjust:100%");
    expect(css).toMatch(/html body\{font-size:13\.5px!important/);
    expect(css).toMatch(/\.shell\{max-width:1140px!important;grid-template-columns:minmax\(0,1fr\) 272px!important/);
    expect(css).toContain("input,select,textarea{font-size:16px!important}");
  });
});
