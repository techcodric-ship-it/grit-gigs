import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "..", "..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const FEED = read("public/feed.html");
const CSS = read("public/assets/feed.css");

describe("clean premium feed UI", () => {
  it("renders the six filter chips in order with an active All and a Barter accent", () => {
    expect(FEED).toContain("lbl: 'All'");
    expect(FEED).toContain("lbl: 'Barter'");
    expect(FEED).toContain("lbl: 'Wins'");
    expect(FEED).toContain("lbl: 'Tips'");
    expect(FEED).toContain("lbl: 'Posts'");
    expect(FEED).toContain("lbl: 'Clips'");
    expect(FEED).toContain("st.dataset.kind = s.k;");
    expect(FEED).toContain("!s.k ? ' active' : s.k === 'BARTER' ? ' barter' : ' new'");
    expect(CSS).toContain(".story.active");
    expect(CSS).toContain(".story.barter");
    expect(CSS).not.toContain("conic-gradient(from 180deg, var(--story-a)");
  });

  it("keeps the exact Start here hero copy and clean light card styling", () => {
    expect(FEED).toContain('<div class="sbh-badge">Start here</div>');
    expect(FEED).toContain('<div class="sbh-title">Post your first barter in 30 seconds.</div>');
    expect(FEED).toContain('Offer a skill. Ask for what you need. Let the right person find you — no pitching, no payment.');
    expect(FEED).toContain('<span>What you can offer</span>');
    expect(FEED).toContain('<span>What you need back</span>');
    expect(FEED).toContain('<span>Get offers in feed</span>');
    expect(CSS).toContain(".start-barter-hero");
    expect(FEED).toMatch(/feed\.css\?v=62/);
    expect(CSS).not.toContain(".story.active .lbl{color:#4c2ab8");
  });

  it("uses a product-preview activation hero with a full-width step track and no glass", () => {
    expect(FEED).toContain('<div class="sbh-top">');
    expect(FEED).toContain('<div class="sbh-preview" aria-hidden="true">');
    expect(FEED).toContain('<span>Example barter</span><span class="sbh-preview-tag">No payment</span>');
    expect(FEED).toContain('<span class="sbh-tile-label">You offer</span><b>Logo design</b>');
    expect(FEED).toContain('<span class="sbh-tile-label">You need</span><b>Landing page</b>');
    expect(FEED).toContain('<div class="sbh-swap-icon">');
    expect(CSS).toContain(".sbh-top{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(250px,.85fr);}");
    expect(CSS).toContain(".sbh-preview{display:flex;flex-direction:column;justify-content:center;gap:14px;padding:22px 24px;background:#f8f6fd;border-left:1px solid #ebe6f7;}");
    expect(CSS).toContain(".sbh-swap{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:9px;}");
    expect(CSS).toContain(".sbh-steps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border-top:1px solid #eeeaf7;background:#fff;}");
    expect(CSS).toContain(".sbh-step:last-child{border-right:0;}");
    expect(CSS).toContain("@media (max-width:760px){");
    const heroCss = CSS.slice(CSS.indexOf("/* === Activation / barter-first hero"), CSS.indexOf("/* Composer barter templates"));
    expect(heroCss).not.toContain("backdrop-filter");
    expect(heroCss).not.toContain("radial-gradient");
    expect(heroCss).not.toContain(".sbh-rail");
    expect(heroCss).not.toContain(".start-barter-hero::before");
  });

  it("ships no mojibake in public HTML, CSS or JS", () => {
    const bad = [
      "â€”", "â€¦", "â€¢", "â†—", "â–¶", "âœ“", "âœ‰",
      "â˜…", "â˜†", "âŸ·", "â¤", "Â·", "Â©", "ï¼‹",
      "ðŸ’¬", "ðŸ‘¤", "ðŸ“¦", "ðŸ“‹", "ðŸ””", "ðŸ”\u0081",
    ];
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const ent of readdirSync(resolve(ROOT, dir), { withFileTypes: true })) {
        const rel = `${dir}/${ent.name}`;
        if (ent.isDirectory()) walk(rel);
        else if (/\.(html|css|js)$/.test(ent.name)) files.push(rel);
      }
    };
    walk("public");
    for (const file of files) {
      const text = read(file);
      for (const needle of bad) {
        expect(text.includes(needle), `${file} contains ${needle}`).toBe(false);
      }
    }
    expect(read("public/explore.html")).toContain('title="Share" aria-label="Share"><svg');
    expect(read("public/profile.html")).toContain('title="Share" aria-label="Share"><svg');
  });
});
