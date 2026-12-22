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
    expect(FEED).toMatch(/feed\.css\?v=60/);
    expect(CSS).not.toContain(".story.active .lbl{color:#4c2ab8");
  });

  it("uses a light frosted-glass hero with translucent layers and glossy accents", () => {
    expect(CSS).toContain("backdrop-filter:blur(20px) saturate(165%)");
    expect(CSS).toContain("-webkit-backdrop-filter:blur(20px) saturate(165%)");
    expect(CSS).toContain(".start-barter-hero::before");
    expect(CSS).toContain(".start-barter-hero::after");
    expect(CSS).toContain("rgba(255,255,255,.74)");
    expect(CSS).toContain("inset 0 1px 0 rgba(255,255,255,.95)");
    expect(CSS).toContain("backdrop-filter:blur(10px)");
    expect(CSS).toContain("linear-gradient(135deg,#7c52ec 0%,#6C3FE8 55%,#5b2fd4 100%)");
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
