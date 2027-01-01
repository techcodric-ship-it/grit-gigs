import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const css = readFileSync("public/pulse/pulse.css", "utf8");
const html = readFileSync("public/pulse.html", "utf8");
const blog = readFileSync("public/css/blog.css", "utf8");
const email = readFileSync("src/lib/email.ts", "utf8");

describe("brand-lime-104 electric lime rebrand", () => {
  it("cache-busts brand-lime-104 and uses #BFFF00, no butter yellow left", () => {
    expect(html).toContain("brand-lime-104");
    for (const src of [css, blog, email]) {
      expect(src).toContain("#BFFF00");
      expect(src).not.toContain("#FFC400");
      expect(src).not.toContain("255,196,0");
    }
  });

  it("lime surfaces carry black text for readable contrast", () => {
    expect(css).toContain("Electric lime rebrand contrast (brand-lime-104)");
    expect(css).toContain("html body .sidebar .navitem.active");
    expect(blog).toContain("black text on lime");
  });

  it("logo assets exist at the rebranded paths", () => {
    for (const p of ["public/pulse/logo.png", "public/pulse/logo-black.png", "public/pulse/logo-white.png", "public/pulse/logo-mark.png"]) {
      expect(readFileSync(p).length).toBeGreaterThan(1000);
    }
  });
});
