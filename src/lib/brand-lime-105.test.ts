import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const html = readFileSync("public/pulse.html", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");
const layer = css.slice(css.indexOf("brand-lime-105: mobile proper pass"));
describe("brand-lime-105 mobile proper pass", () => {
  it("cache-busts brand-lime-105", () => {
    expect(html).toContain("brand-lime-105");
    expect(html).not.toContain("brand-lime-104");
  });
  it("header fits phones: Create hidden, logo capped, 40px actions", () => {
    expect(layer).toMatch(/\.top-create\{display:none!important\}/);
    expect(layer).toMatch(/\.mobile-logo \.logo-img\{[^}]*max-width:38vw!important/);
    expect(layer).toMatch(/\[data-iconbtn\]\{width:40px!important;height:40px!important/);
  });
  it("bottom nav Create never wider than its column", () => {
    expect(layer).toMatch(/\[data-create-menu\]\{width:min\(54px,100%\)!important/);
    expect(layer).toMatch(/\.bottomnav\{grid-template-columns:repeat\(6,minmax\(0,1fr\)\)!important/);
  });
  it("hub banner is full width, identity row below it", () => {
    expect(layer).toMatch(/\.comm-banner\{display:block!important\}/);
    expect(layer).toMatch(/\.comm-banner-main\{display:grid!important;grid-template-columns:56px minmax\(0,1fr\)!important/);
  });
  it("messages composer stays above bottom nav", () => {
    expect(layer).toMatch(/\.msg-wrap\{height:calc\(100dvh - 242px\)!important;min-height:340px!important/);
    expect(layer).toMatch(/\.mainwrap\{padding-bottom:0!important\}/);
  });
  it("modal sheet keeps safe-area padding and 44px close", () => {
    expect(layer).toMatch(/\.modal\{[^}]*env\(safe-area-inset-bottom\)/);
    expect(layer).toMatch(/\.modal-head \.iconbtn[^{]*\{width:44px!important/);
  });
  it("toast clears the bottom nav", () => {
    expect(layer).toMatch(/#toast\{bottom:calc\(92px \+ env\(safe-area-inset-bottom\)\)!important\}/);
  });
});
