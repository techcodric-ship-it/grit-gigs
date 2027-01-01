import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const html = readFileSync("public/pulse.html", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");
describe("brand-lime-103 text link hover", () => {
  it("cache-busts brand-lime-103", () => {
    expect(html).toContain("brand-lime-103");
    expect(html).not.toContain("brand-lime-86");
  });
  it("hover/focus is black underlined text on electric lime, never white", () => {
    const layer = css.slice(css.indexOf("brand-lime-103: text link hover"), css.indexOf("brand-lime-103: Messages icons"));
    expect(layer).toContain("html body .text-link:hover");
    expect(layer).toContain("html body .text-link:focus-visible");
    expect(layer).toContain("background:#BFFF00!important;color:#111111!important");
    expect(layer).toContain("text-decoration:underline!important");
    expect(layer).not.toContain("color:#FFFFFF");
    expect(layer).not.toContain("color:#fff");
  });
  it("hover layer wins over the old white hover and neutral background rules", () => {
    expect(css.indexOf("brand-lime-103: text link hover")).toBeGreaterThan(
      css.indexOf(".text-link:hover{background:#111111;color:#FFFFFF!important}"),
    );
    expect(css.indexOf("brand-lime-103: text link hover")).toBeGreaterThan(
      css.indexOf("html body .text-link{background:#F5F5F5!important"),
    );
  });
  it("visited text links stay black", () => {
    expect(css).toContain("html body .text-link:visited{color:#111111!important}");
  });
});
