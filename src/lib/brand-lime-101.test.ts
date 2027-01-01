import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const html = readFileSync("public/pulse.html", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");
const layer = css.slice(css.indexOf("brand-lime-101: default ~80%"));
describe("brand-lime-101 default 80% scale", () => {
  it("cache-busts brand-lime-101", () => {
    expect(html).toContain("brand-lime-101");
    expect(html).not.toContain("brand-lime-100");
  });
  it("80% density without CSS zoom, readable floor kept", () => {
    expect(layer).not.toMatch(/zoom\s*:/);
    expect(layer).toMatch(/html body\{font-size:13\.5px!important/);
    expect(layer).toMatch(/\.sidebar\{width:208px!important/);
    expect(layer).toMatch(/\.shell\{max-width:1140px!important;grid-template-columns:minmax\(0,1fr\) 272px!important/);
    expect(layer).toMatch(/\.page-head h1\{font-size:23px!important\}/);
    expect(layer).toMatch(/\.topbar\{height:58px!important/);
  });
  it("mobile inputs stay 16px and touch targets stay usable", () => {
    expect(layer).toContain("html body input,html body select,html body textarea{font-size:16px!important}");
    expect(layer).toMatch(/#app \.btn\{min-height:42px!important\}/);
  });
});
