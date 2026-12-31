import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const PUBLIC = fileURLToPath(new URL("../../public/", import.meta.url));
const read = (path: string): string => readFileSync(join(PUBLIC, path), "utf8");

const htmlPages = (dir = ""): string[] =>
  readdirSync(join(PUBLIC, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? htmlPages(join(dir, e.name)) : e.name.endsWith(".html") ? [join(dir, e.name)] : [],
  );

describe("single-box Grit&Gigs logo", () => {
  it("has exactly one white rounded box and no inner stroked border", () => {
    const svg = read("logo.svg");
    const rects = svg.match(/<rect\b/g) || [];
    expect(rects).toHaveLength(1);
    expect(svg).toMatch(/<rect width="512" height="512" rx="112" fill="#FFFFFF"\/>/);
    expect(svg).not.toMatch(/stroke=/);
  });

  it("keeps ExtraBold G&G glyphs in the brand colours", () => {
    const svg = read("logo.svg");
    expect(svg).toMatch(/scale\(0\.6077 1\)/);
    expect(svg).toMatch(/fill="#0A0A0F"/);
    expect(svg).toMatch(/fill="#6C3FE8"/);
    expect((svg.match(/<path\b/g) || []).length).toBe(2);
    // Root favicon now carries the black/yellow PULSE logo-mark, not old G&G.
    expect(read("favicon.svg")).toContain("data:image/png;base64,");
    expect(read("favicon.svg")).not.toContain("#6C3FE8");
  });

  it("does not wrap the logo box in a second nav/footer box", () => {
    for (const sheet of ["assets/feed.css", "css/main.css", "css/professional-platform.css"]) {
      const css = read(sheet);
      // High specificity is required: many pages carry inline !important rules.
      expect(css).toMatch(/html body \.nav-logo \.nav-logo-mark:has\(img\)/);
      expect(css).toContain("white-logo pill + readable dark CTA (brand-yellow-60)");
      expect(css).toMatch(/\.pulse-cta-card p[^}]*color:#ffffff!important/);
      expect(css).toMatch(/\.nav-logo-mark:has\(img\)[^}]*background:#ffffff!important/);
    }
  });

  it("covers every page that renders the logo image", () => {
    for (const page of htmlPages()) {
      const s = read(page);
      if (!/<div class="nav-logo-mark"><img/.test(s)) continue;
      const shared = /feed\.css\?v=|css\/main\.css\?v=|professional-platform\.css\?v=|pulse-info\.css\?v=|gritscore\.css\?v=/.test(s);
      const local = /\.nav-logo-mark:has\(img\)/.test(s);
      expect(shared || local, `${page} has no single-box nav rule`).toBe(true);
    }
  });

  it("busts logo, favicon and social-image caches", () => {
    const page = read("index.html");
    expect(page).not.toContain("/logo.svg");
    expect(page).toContain("/pulse/logo-black.png?v=brand-yellow-60");
    expect(page).not.toContain("/logo-og.png");
    expect(page).toMatch(/favicon\.ico\?v=brand-yellow-60/);
    expect(page).toMatch(/favicon-32\.png\?v=brand-yellow-60/);
    expect(page).toMatch(/apple-touch-icon\.png\?v=brand-yellow-60/);
    expect(page).toMatch(/professional-platform\.css\?v=7/);
    expect(read("feed.html")).toMatch(/feed\.css\?v=99/);
    expect(page).not.toMatch(/\/logo\.svg\?v=3/);
  });

  it("keeps the desktop pricing example card full size and uses the bust CSS", () => {
    const page = read("index.html");
    const css = read("css/pricing-reveal.css");
    expect(page).toMatch(/pricing-reveal\.css\?v=8/);
    expect(page).toMatch(/main #pricing\{max-width:940px/);
    expect(css).toMatch(/flex: 1 1 260px; min-width: 220px/);
  });

  it("lets the example card flip once automatically, then manually", () => {
    const page = read("index.html");
    const css = read("css/pricing-reveal.css");
    expect(page).toMatch(/pcard-float" role="button" tabindex="0"/);
    expect(page).toMatch(/function toggleManual\(e\)/);
    expect(page).toMatch(/manual = true;\s*card\.classList\.add\('manual-flip'\)/);
    expect(page).toMatch(/mouseenter.*showBackSoon\(850\)/);
    expect(css).not.toMatch(/:hover \.pcard-flip/);
    expect(css).toMatch(/pcard-float:focus-visible/);
  });

  it("presents the preview score as a polished metric panel", () => {
    const page = read("index.html");
    const css = read("css/pricing-reveal.css");
    expect(page).toMatch(/pcard-score-eyebrow">GritScore</);
    expect(page).toMatch(/pcard-score-main"><b>742<\/b><span class="pcard-score-den">\/ 900/);
    expect(page).toMatch(/pcard-score-caption">Evidence score</);
    expect(page).toMatch(/gg-pricing-arc/);
    expect(css).toMatch(/\.pcard-score \{[^}]*backdrop-filter:blur\(7px\)/);
    expect(css).toMatch(/\.pcard-score-main b \{ font:800 30px\/1 'Inter'/);
    expect(page).not.toMatch(/<small>of 900<\/small>/);
  });

  it("renders auth buttons without mojibake symbols", () => {
    const page = read("index.html");
    expect(page).toMatch(/function startLoading\(btn, txt\) \{ btn\.disabled = true; btn\.textContent = txt; \}/);
    expect(page).toMatch(/Creating account'\);/);
    expect(page).toMatch(/Log in with your email and password/);
    expect(page).not.toMatch(/Creating accountâ|Logging inâ|All fields required â/);
  });
});
