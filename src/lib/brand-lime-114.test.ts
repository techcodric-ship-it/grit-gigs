import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const html = readFileSync("public/pulse.html", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");
const js = readFileSync("public/pulse/pulse.js", "utf8");
const layer = css.slice(css.indexOf("brand-lime-114: premium login"));
describe("brand-lime-114 premium auth modals", () => {
  it("cache-busts css and js", () => {
    expect(html).toContain("/pulse/pulse.css?v=brand-lime-116");
    expect(html).toContain("/pulse/pulse.js?v=brand-lime-116");
  });
  it("auth hero, tagline, trust row and name row in markup", () => {
    expect(js).toContain('class="auth-hero"');
    expect(js).toContain("Connecting Businesses. Empowering People.");
    expect(js).toContain('class="auth-name-row"');
    expect(js).toContain('class="auth-trust"');
    expect(js).toContain("Create free account");
    expect(js).toContain("Log in to PULSE");
  });
  it("otp modal has shield, big code input and one-time-code autocomplete", () => {
    expect(js).toContain("modal-auth modal-otp");
    expect(js).toContain('class="otp-input"');
    expect(js).toContain('autocomplete="one-time-code"');
    expect(layer).toContain("letter-spacing:.42em!important");
  });
  it("lime primary submit, soft inputs, thin scrollbar", () => {
    expect(layer).toContain("background:#BFFF00!important;color:#000!important");
    expect(layer).toContain("border-radius:16px!important;background:#FAFAFA!important");
    expect(layer).toContain("scrollbar-width:thin");
    expect(layer).toContain("rgba(191,255,0,.45)!important");
  });
});
