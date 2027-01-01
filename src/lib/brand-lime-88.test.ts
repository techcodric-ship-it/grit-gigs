import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync("public/pulse.html", "utf8");
const js = readFileSync("public/pulse/pulse.js", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");
const layer = css.slice(
  css.indexOf("brand-lime-101: reactions in their own colours"),
  css.indexOf("brand-lime-101: settings toggles"),
);

const EXPECTED: Record<string, string[]> = {
  love: ["#E11D48", "#FB7185", "#FFF1F2", "#BE123C", "#FFFFFF"],
  grit: ["#BFFF00", "#84CC16", "#F7FFE0", "#4D7C0F", "#111111"],
  wow: ["#9333EA", "#C084FC", "#FAF5FF", "#7E22CE", "#FFFFFF"],
  respect: ["#F59E0B", "#FACC15", "#FFFBEB", "#B45309", "#111111"],
  funny: ["#F97316", "#FB923C", "#FFF7ED", "#C2410C", "#FFFFFF"],
  support: ["#2563EB", "#38BDF8", "#EFF6FF", "#1D4ED8", "#FFFFFF"],
};

describe("brand-lime-101 coloured reactions", () => {
  it("cache-busts brand-lime-101", () => {
    expect(html).toContain("brand-lime-101");
    expect(html).not.toContain("brand-lime-87");
  });

  it("each reaction carries its own colour palette", () => {
    for (const [key, palette] of Object.entries(EXPECTED)) {
      const row = js.split("\n").find((line) => line.includes(`["${key}",`));
      expect(row, key).toBeTruthy();
      for (const colour of palette) expect(row, `${key} ${colour}`).toContain(`"${colour}"`);
    }
  });

  it("picker icons and labels use the reaction colour", () => {
    expect(layer).toContain("html body .msg-reaction-btn,");
    expect(layer).toContain("background:var(--rc-soft)!important;color:var(--rc-dark)!important");
    expect(layer).toContain("border:1.5px solid var(--rc)!important");
    expect(layer).toContain("fill:var(--rc)!important;fill-opacity:.34!important");
    expect(layer).toContain("html body .msg-reaction-btn span,");
    expect(layer).toContain("color:var(--rc-dark)!important}");
  });

  it("reaction chips under a message use the same colours", () => {
    expect(layer).toContain("html body #app .msg-reaction-chip{");
    expect(layer).toContain("html body #app .msg-reaction-chip svg path{");
    expect(layer).toContain("html body #app .msg-reaction-chip b{color:var(--rc-dark)!important}");
  });

  it("selected reaction is a saturated gradient with readable icon and label", () => {
    expect(layer).toContain("html body .msg-reaction-btn.mine,");
    expect(layer).toContain("background:linear-gradient(135deg,var(--rc),var(--rc2))!important");
    expect(layer).toContain("color:var(--rc-on)!important;border-color:var(--rc-dark)!important");
    expect(layer).toContain("html body .msg-reaction-btn.mine span,");
    expect(layer).toContain("html body #app .msg-reaction-chip.mine b{color:var(--rc-on)!important}");
  });

  it("colour layer wins over the old neutral/black reaction rules", () => {
    expect(css.indexOf("brand-lime-101: reactions in their own colours")).toBeGreaterThan(
      css.indexOf("brand-lime-101: Messages icons"),
    );
    expect(layer).not.toContain("background:#F5F5F5!important");
    expect(layer).not.toContain("background:#111111!important");
  });
});
