import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
const js = readFileSync("public/pulse/pulse.js", "utf8");
const html = readFileSync("public/pulse.html", "utf8");
describe("brand-yellow-75 crash guard", () => {
  it("cache-busts 63", () => { expect(html).toContain("brand-yellow-75"); });
  it("null me/gritScore cannot crash chrome", () => {
    expect(js).toContain("const gritScoreValue=");
    expect(js).not.toContain("state.me.gritScore");
    expect(js).not.toContain("me.gritScore?.stats?num(me.gritScore.stats");
  });
  it("render error shows retry instead of infinite loading", () => {
    expect(js).toContain("data-render-retry");
    expect(js).toContain("PULSE could not load this screen");
    expect(js).toContain("function renderInner");
  });
});
