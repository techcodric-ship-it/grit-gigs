import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const css = readFileSync("public/pulse/pulse.css", "utf8");
const html = readFileSync("public/pulse.html", "utf8");
const layer = css.slice(css.indexOf("brand-lime-100: electric lime ONLY"));

describe("brand-lime-100 selective electric lime", () => {
  it("cache-busts brand-lime-100", () => {
    expect(html).toContain("brand-lime-100");
    expect(html).not.toContain("brand-lime-76");
  });

  it("base palette is neutral black/white/grey, no lime tints left", () => {
    expect(css).toContain("--line:#E5E5E5");
    expect(css).toContain("--soft:#F5F5F5");
    expect(css).not.toContain("#F6FFDB");
    expect(css.slice(0, css.indexOf("brand-lime-100: electric lime ONLY"))).not.toContain("#BFFF00");
  });

  it("lime only on hero, active tabs, like/upvote and named CTAs", () => {
    for (const sel of [
      ".hero-btns .btn", ".sidebar .navitem.active", ".feed-tabs button.active",
      ".vote .up.on", ".act.liked", ".top-create", ".pc-btn[data-go=\"profile\"]",
      ".composer-post", "#askForm .btn", ".wallet-add-btn", ".wallet-withdraw-btn",
      ".wallet-earn-btn", "[data-join]:not(.composer-input):not(.soft)",
      "[data-create-community]", ".btn[data-go=\"earn\"]", "[data-upgrade]",
      "[data-subscription=\"pro\"]",
    ]) expect(layer).toContain(sel);
    expect(layer).toContain("background:#BFFF00!important;color:#111111!important");
  });

  it("everything else neutral: badges, bubbles, saved, links", () => {
    expect(layer).toContain(".bubble.mine{background:#111111!important;color:#FFFFFF!important");
    expect(layer).toContain(".save-toggle.saved,\nhtml body #app .menu button.saved");
    expect(layer).toContain("background:#F5F5F5!important;color:#262626!important");
    expect(layer).toContain("::selection{background:#E5E5E5");
  });
});
