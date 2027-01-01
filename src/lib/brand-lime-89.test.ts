import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync("public/pulse.html", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");
const blogHtml = readFileSync("public/blog.html", "utf8");
const blogCss = readFileSync("public/css/blog.css", "utf8");
const blogLayer = blogCss.slice(blogCss.indexOf("brand-lime-103: blog header logo"));
const layer = css.slice(css.indexOf("brand-lime-103: settings toggles"));

describe("brand-lime-103 settings toggles", () => {
  it("cache-busts brand-lime-103", () => {
    expect(html).toContain("brand-lime-103");
    expect(html).not.toContain("brand-lime-88");
  });

  it("OFF toggle is a grey track", () => {
    expect(layer).toContain("html body #app .pref-track{");
    expect(layer).toContain("background:#D9D9DE!important;border:1.5px solid #C4C4CC!important");
  });

  it("ON toggle is an electric lime track, not a black pill", () => {
    expect(layer).toContain("html body #app .pref-switch input:checked+.pref-track{");
    expect(layer).toContain("background:#BFFF00!important;border-color:#111111!important");
    expect(layer).not.toContain("background:#111111!important;border-color:#111111!important");
  });

  it("black knob with a white ring stays visible in both states", () => {
    expect(layer).toContain("html body #app .pref-track i{");
    expect(layer).toContain("background:#111111!important;border:2px solid #FFFFFF!important");
    expect(layer).toContain("html body #app .pref-switch input:checked+.pref-track i{");
    expect(layer).toContain("background:#111111!important;border-color:#FFFFFF!important");
  });

  it("toggle layer wins over the old black-on-black rules and keeps focus visible", () => {
    expect(css.indexOf("brand-lime-103: settings toggles")).toBeGreaterThan(
      css.indexOf(".pref-switch input:checked+.pref-track i{transform:translateX(24px);background:#111111"),
    );
    expect(layer).toContain("html body #app .pref-switch input:focus-visible+.pref-track{");
    expect(layer).toContain("outline:3px solid #111111!important;outline-offset:2px!important");
  });

  it("blog header logo is bigger and centred, not tiny", () => {
    expect(blogLayer).toContain("width:198px!important;min-width:198px!important;height:54px!important");
    expect(blogLayer).toContain("width:170px!important;height:43px!important");
    expect(blogLayer).toContain("align-items:center!important;justify-content:center!important");
    expect(blogLayer).toContain("width:168px!important;min-width:168px!important;height:48px!important");
    expect(blogLayer).toContain("width:140px!important;height:36px!important");
  });

  it("blog sheets are cache-busted so the old tiny-logo CSS cannot serve", () => {
    expect(blogHtml).toContain("css/main.css?v=brand-lime-103");
    expect(blogHtml).toContain("/css/blog.css?v=brand-lime-103");
    expect(blogHtml).not.toContain("css/main.css?v=6");
    expect(blogHtml).not.toContain("/css/blog.css?v=2");
  });
});
