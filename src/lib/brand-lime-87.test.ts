import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const html = readFileSync("public/pulse.html", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");
const layer = css.slice(css.indexOf("brand-lime-105: Messages icons"));
describe("brand-lime-105 messages icon contrast", () => {
  it("cache-busts brand-lime-105", () => {
    expect(html).toContain("brand-lime-105");
    expect(html).not.toContain("brand-lime-86");
  });
  it("message actions are black dots on white, white dots on black hover", () => {
    expect(layer).toContain("html body #app .msg-actions-btn{");
    expect(layer).toContain("background:#FFFFFF!important;color:#111111!important");
    expect(layer).toContain("html body #app .msg-actions-btn:hover svg path");
    expect(layer).toContain("stroke:#FFFFFF!important;fill:none!important");
  });
  it("send and attach icons are white on black", () => {
    expect(layer).toContain("html body #app .msg-send,");
    expect(layer).toContain("html body #app .msg-attach-btn{");
    expect(layer).toContain("html body #app .msg-send svg path");
  });
  it("own reaction pill shows white icon and count on black", () => {
    expect(layer).toContain("html body #app .msg-reaction-chip.mine{");
    expect(layer).toContain("html body #app .msg-reaction-chip.mine b{color:#FFFFFF!important}");
    expect(layer).toContain("html body .msg-reaction-btn.mine span{color:#FFFFFF!important}");
  });
  it("menu rows keep readable icons and text", () => {
    expect(layer).toContain("html body .msg-menu>button{color:#111111!important");
    expect(layer).toContain("html body .msg-menu>button svg path");
    expect(layer).toContain("stroke:#404040!important");
  });
  it("fix layer wins over the old black-stroke icon rules", () => {
    expect(css.indexOf("brand-lime-105: Messages icons")).toBeGreaterThan(
      css.indexOf(".msg-reaction-chip.mine svg{fill:#111111!important"),
    );
    expect(css.indexOf("brand-lime-105: Messages icons")).toBeGreaterThan(
      css.indexOf(".msg-send svg,.bottomnav button[data-create-menu] svg"),
    );
  });
});
