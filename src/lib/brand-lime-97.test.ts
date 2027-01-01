import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync("public/pulse.html", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");
const js = readFileSync("public/pulse/pulse.js", "utf8");

describe("brand-lime-104 Budget Preview amount nowrap", () => {
  it("cache-busts brand-lime-104", () => {
    expect(html).toContain("brand-lime-104");
    expect(html).not.toContain("brand-lime-97");
  });

  it("budget amounts never wrap or split (₹3.5 stays one line)", () => {
    expect(css).toContain("brand-lime-104: Budget Preview amounts never wrap");
    expect(css).toMatch(/\.budget-row>strong,\s*html body \.budget-total>strong\{white-space:nowrap;flex:0 0 auto/);
    expect(css).toMatch(/\.budget-row>span,html body \.budget-total>span\{min-width:0;flex:1 1 auto\}/);
  });

  it("fee, taxes and total rows keep amount in a strong cell", () => {
    expect(js).toContain('<strong id="bpFee">');
    expect(js).toContain("<strong>₹0</strong>");
    expect(js).toContain('<strong id="bpTotal">');
  });
});
