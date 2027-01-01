import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const css = readFileSync("public/pulse/pulse.css", "utf8");
const html = readFileSync("public/pulse.html", "utf8");
const js = readFileSync("public/pulse/pulse.js", "utf8");
const layer = css.slice(
  css.indexOf("brand-lime-103: saved bookmark symbol only black"),
  css.indexOf("brand-lime-103: text link hover"),
);

describe("brand-lime-103 saved bookmark", () => {
  it("cache-busts brand-lime-103", () => {
    expect(html).toContain("brand-lime-103");
    expect(html).not.toContain("brand-lime-81");
  });

  it("saved button and Saved text stay neutral, no lime/black pill", () => {
    expect(layer).toContain(".post-actions .act.saved");
    expect(layer).toContain(".save-toggle.saved");
    expect(layer).toContain(".menu button.saved");
    expect(layer).toContain("background:#F5F5F5!important;color:#262626!important");
    expect(layer).toContain("border:1px solid #E5E5E5!important;box-shadow:none!important");
    expect(layer).not.toContain("#BFFF00");
    expect(layer).not.toContain("background:#111111");
  });

  it("only the bookmark symbol is solid black filled", () => {
    expect(layer).toContain(".act.saved svg");
    expect(layer).toContain(".save-toggle.saved svg");
    expect(layer).toContain("fill:#111111!important;stroke:#111111!important;color:#111111!important");
    expect(layer).toContain("svg path");
  });

  it("avatar presence dot is green active, grey inactive, hidden when private", () => {
    expect(js).toContain("function presenceDot(x)");
    expect(js).toContain("x.presence_visible===false");
    expect(js).toContain('class="msg-online-dot"');
    expect(js).toContain('class="msg-offline-dot"');
    expect(js).toContain("${presenceDot(m)}");
    expect(js).toContain("${presenceDot(other)}");
    expect(layer).toContain(".msg-online-dot{background:#22C55E!important}");
    expect(layer).toContain(".msg-offline-dot{background:#A3A3A3!important}");
    expect(layer).toContain(".avatar:has(img){background:#F3F4F6!important}");
  });
});
