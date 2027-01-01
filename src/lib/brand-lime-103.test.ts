import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const html = readFileSync("public/pulse.html", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");
const layer = css.slice(css.indexOf("brand-lime-103: hub banner"));
describe("brand-lime-103 hub banner full image", () => {
  it("cache-busts brand-lime-103", () => {
    expect(html).toContain("brand-lime-103");
    expect(html).not.toContain("brand-lime-102");
  });
  it("hub page banner is contain, not cover/crop", () => {
    expect(layer).toMatch(/\.hub-banner-img\{[^}]*object-fit:contain!important/);
    expect(layer).toMatch(/\.hub-banner-img\{[^}]*height:auto/);
    expect(layer).not.toMatch(/object-fit:cover/);
  });
  it("preview, trending and list-card banners also show full image", () => {
    expect(layer).toMatch(/\.hub-preview-banner\{[^}]*object-fit:contain!important/);
    expect(layer).toMatch(/\.trend-banner-img\{[^}]*object-fit:contain!important/);
    expect(layer).toMatch(/\.community-card-banner\{[^}]*object-fit:contain!important/);
  });
});
