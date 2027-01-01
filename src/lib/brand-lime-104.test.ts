import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const html = readFileSync("public/pulse.html", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");
const layer = css.slice(css.indexOf("brand-lime-104: profile avatar"));
describe("brand-lime-104 mobile profile avatar ring fill", () => {
  it("cache-busts brand-lime-104", () => {
    expect(html).toContain("brand-lime-104");
    expect(html).not.toContain("brand-lime-103");
  });
  it("profile photo fills the gradient ring instead of shrinking to 36px", () => {
    expect(layer).toMatch(/\.profile-ring \.avatar\.lg\{[^}]*width:100%!important[^}]*height:100%!important/);
    expect(layer).toMatch(/\.profile-ring\{[^}]*overflow:hidden/);
  });
  it("story rings and large avatars keep their sizes too", () => {
    expect(layer).toMatch(/\.ring \.avatar\{[^}]*width:100%!important/);
    expect(layer).toMatch(/\.avatar\.lg\{width:80px!important;height:80px!important\}/);
    expect(layer).toMatch(/\.pc-head \.avatar\.lg\{width:56px!important/);
  });
  it("mobile ring stays 88px with the overlap offset", () => {
    expect(layer).toMatch(/@media\(max-width:760px\)\{[^}]*\.profile-ring\{width:88px;height:88px\}/);
  });
  it("mobile header grows so search never overlaps the page", () => {
    expect(layer).toMatch(/\.topbar\{height:auto!important;min-height:54px!important;flex-wrap:wrap!important/);
    expect(layer).toMatch(/\.searchbox\{order:3;flex:1 1 100%!important/);
  });
  it("mobile hero CTAs stack full-width, decorative art hidden", () => {
    expect(layer).toMatch(/\.hero-slide\{grid-template-columns:minmax\(0,1fr\)!important/);
    expect(layer).toMatch(/\.hero-art\{display:none!important\}/);
    expect(layer).toMatch(/\.hero-btns \.btn[^{]*\{width:100%!important;min-height:48px!important/);
  });
  it("bottom nav: readable inactive, lime active without black blob, Create label fits", () => {
    expect(layer).toMatch(/\.bottomnav button\{color:#595959!important/);
    expect(layer).toMatch(/\.bottomnav button\.active\{background:#BFFF00!important;color:#111111!important/);
    expect(layer).toMatch(/\.bottomnav button\.active svg\{background:transparent!important/);
    expect(layer).toMatch(/\[data-create-menu\]\{width:54px!important;height:60px!important/);
  });
});
