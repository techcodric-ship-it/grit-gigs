import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const html = readFileSync("public/pulse.html", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");
const layer = css.slice(css.indexOf("brand-lime-111: Join PULSE Google"));
describe("brand-lime-111 Join PULSE Google overflow fix", () => {
  it("cache-busts css and js", () => {
    expect(html).toContain("/pulse/pulse.css?v=brand-lime-111");
    expect(html).toContain("/pulse/pulse.js?v=brand-lime-111");
  });
  it("widens desktop sidebar and mainwrap follows", () => {
    expect(layer).toContain("html body .sidebar{width:240px!important");
    expect(layer).toContain("html body .mainwrap{margin-left:240px!important}");
  });
  it("card grid and buttons cannot exceed the card", () => {
    expect(layer).toContain("grid-template-columns:minmax(0,1fr)!important");
    expect(layer).toContain("padding:14px 12px!important");
    expect(layer).toContain("overflow:hidden!important");
  });
  it("label shrunk so icon+label fit the 192px button", () => {
    expect(layer).toContain("font-size:11px!important");
    expect(layer).toContain("letter-spacing:-.03em!important");
    expect(layer).toContain("flex:0 0 16px!important");
    expect(layer).toContain("gap:6px!important");
  });
});
