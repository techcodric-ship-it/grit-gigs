import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (path: string): string =>
  readFileSync(fileURLToPath(new URL(`../../public/${path}`, import.meta.url)), "utf8");

describe("single-box Grit&Gigs logo", () => {
  it("has exactly one white rounded box and no inner stroked border", () => {
    const svg = read("logo.svg");
    const rects = svg.match(/<rect\b/g) || [];
    expect(rects).toHaveLength(1);
    expect(svg).toMatch(/<rect width="512" height="512" rx="112" fill="#FFFFFF"\/>/);
    expect(svg).not.toMatch(/stroke=/);
  });

  it("keeps Syne ExtraBold G&G glyphs in the brand colours", () => {
    const svg = read("logo.svg");
    expect(svg).toMatch(/scale\(0\.6077 1\)/);
    expect(svg).toMatch(/fill="#0A0A0F"/);
    expect(svg).toMatch(/fill="#6C3FE8"/);
    expect((svg.match(/<path\b/g) || []).length).toBe(2);
    expect(read("favicon.svg")).toBe(svg);
  });

  it("does not wrap the logo box in a second nav/footer box", () => {
    for (const sheet of ["assets/feed.css", "css/main.css", "css/professional-platform.css"]) {
      const css = read(sheet);
      expect(css).toMatch(/\.nav-logo-mark:has\(img\)/);
      expect(css).toMatch(/background: transparent !important/);
    }
  });

  it("busts logo, favicon and social-image caches", () => {
    const page = read("index.html");
    expect(page).toMatch(/\/logo\.svg\?v=4/);
    expect(page).toMatch(/\/logo-og\.png\?v=6/);
    expect(page).toMatch(/favicon-32\.png\?v=11/);
    expect(page).toMatch(/apple-touch-icon\.png\?v=5/);
    expect(page).not.toMatch(/\/logo\.svg\?v=3/);
  });
});
