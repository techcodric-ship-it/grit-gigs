import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const css = readFileSync("public/pulse/pulse.css", "utf8");
const html = readFileSync("public/pulse.html", "utf8");

function lum(hex: string): number | null {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  if (h.length !== 6) return null;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? cssFiles(join(dir, e.name)) : e.name.endsWith(".css") ? [join(dir, e.name)] : []);
}

describe("brand-lime-100 no black-on-black letters", () => {
  it("cache-busts brand-lime-100", () => {
    expect(html).toContain("brand-lime-100");
    expect(html).not.toContain("brand-lime-77");
  });

  it("no CSS rule pairs a background with unreadable text (<3:1)", () => {
    const bad: string[] = [];
    for (const file of cssFiles("public")) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const bg = m[2].match(/background(?:-color)?\s*:\s*(#[0-9a-fA-F]{3,6})/);
        const col = m[2].match(/(?<!-)color\s*:\s*(#[0-9a-fA-F]{3,6})/);
        if (!bg || !col) continue;
        const l1 = lum(bg[1]), l2 = lum(col[1]);
        if (l1 === null || l2 === null) continue;
        const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
        if (ratio < 3) bad.push(`${file} ${m[1].trim().slice(-60)} ${bg[1]}/${col[1]}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("dark surfaces carry white text/icons, incl. cross-rule cases", () => {
    const layer = css.slice(css.indexOf("brand-lime-100: no black-on-black"));
    for (const sel of [
      ".mission-card2 .mission-reward", ".gg-id-chip", ".rail-rank-score",
      ".stat-ico", ".admin-upi code", ".dpick-nav", ".fq-num", ".ev-file-ico",
      ".pulse-confirm-ic", ".chip-joined", ".msg-reaction-chip.mine",
      ".mission-unavailable", ".act.saved", ".shield-core span",
      ".ev-lightbox-file svg",
    ]) expect(layer).toContain(sel);
    expect(layer).toContain("background:#111111!important;color:#FFFFFF!important");
    expect(css).not.toContain("background:#111111;color:#111111");
    expect(css).not.toContain("background:#111;color:#111111");
  });
});
