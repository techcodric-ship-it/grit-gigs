import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const html = readFileSync("public/pulse.html", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");
const layer = css.slice(css.indexOf("brand-lime-110: Join PULSE Google"));
describe("brand-lime-110 Join PULSE Google label fit", () => {
  it("cache-busts css and js", () => {
    expect(html).toContain("/pulse/pulse.css?v=brand-lime-110");
    expect(html).toContain("/pulse/pulse.js?v=brand-lime-110");
  });
  it("label fits inside the 208px sidebar button", () => {
    expect(layer).toContain("html body .side-login{padding:14px 10px!important");
    expect(layer).toContain("font-size:11px!important");
    expect(layer).toContain("letter-spacing:-.04em!important");
    expect(layer).toContain("flex:0 0 16px!important");
    expect(layer).toContain("overflow:visible!important");
  });
});
