import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const html = readFileSync("public/pulse.html", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");
const layer = css.slice(css.indexOf("brand-lime-105: Create a Campaign"));
describe("brand-lime-105 create campaign button", () => {
  it("cache-busts brand-lime-105", () => {
    expect(html).toContain("brand-lime-105");
    expect(html).not.toContain("brand-lime-101");
  });
  it("button fits the narrow sidebar card and label can wrap", () => {
    expect(layer).toMatch(/\.create-mission \.cm-btn\{[^}]*width:100%!important/);
    expect(layer).toMatch(/\.cm-btn\{[^}]*min-width:0!important/);
    expect(layer).toMatch(/\.cm-btn\{[^}]*white-space:normal!important/);
    expect(layer).toMatch(/\.cm-btn\{[^}]*overflow:visible!important/);
    expect(layer).not.toMatch(/\.cm-btn\{[^}]*overflow:hidden/);
    expect(layer).toMatch(/\.cm-btn>span:first-child\{[^}]*overflow-wrap:break-word/);
    expect(layer).toMatch(/\.cm-arrow\{flex:0 0 auto\}/);
  });
  it("card itself cannot overflow the sidebar", () => {
    expect(layer).toMatch(/\.sidebar \.create-mission\{[^}]*box-sizing:border-box!important/);
    expect(layer).toMatch(/\.sidebar \.create-mission\{[^}]*min-width:0!important/);
  });
});
