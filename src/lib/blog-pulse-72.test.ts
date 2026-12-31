import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const PUBLIC = resolve(__dirname, "..", "..", "public");
const blogs = readdirSync(PUBLIC).filter((f) => /^blog.*\.html$/.test(f));
const read = (f: string) => readFileSync(resolve(PUBLIC, f), "utf8");

describe("blogs updated for Grit&Gigs PULSE (brand-yellow-74)", () => {
  it("every blog carries the updated PULSE banner and business/earn links", () => {
    expect(blogs.length).toBeGreaterThanOrEqual(50);
    for (const f of blogs) {
      const s = read(f);
      expect(s, f).toContain("Updated 31 December 2026");
      expect(s, f).toContain("online, field, survey and app testing");
      expect(s, f).toContain("never guaranteed");
      expect(s, f).toContain('href="/#business-dashboard"');
      expect(s, f).toContain('href="/#earn"');
      expect(s, f).toContain("GritScore");
      expect(s, f).not.toContain("brand-yellow-71");
    }
  });

  it("no fake scale or guaranteed-income claims in title/meta/H1", () => {
    for (const f of blogs) {
      const s = read(f);
      const head = s.slice(0, s.indexOf("</head>"));
      const h1 = s.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? "";
      const zone = head + h1;
      expect(zone, f).not.toMatch(/1,000\+|50,000\+|Save 75%|Skill Barter Marketplace/);
      expect(zone, f).not.toMatch(/₹[0-9]+K?[-–]₹?[0-9]+K?\s*\/\s*Month/i);
      expect(zone, f).not.toMatch(/Earn ₹500 Per Friend/);
    }
  });

  it("core barter/freelance posts now frame PULSE honestly", () => {
    expect(read("blog-skill-barter.html")).toMatch(/<title>Skill Barter in India — and How Grit&amp;Gigs PULSE Works Now/);
    expect(read("blog-client-trust-india.html")).toMatch(/Escrow, Evidence and KYC/);
    expect(read("blog-client-trust-india.html")).not.toContain("1,000+ Projects");
    expect(read("blog-refer-and-earn.html")).toContain("capped at 10");
    expect(read("blog-refer-and-earn.html")).not.toContain("No limit on how many friends");
    expect(read("blog-microequity-future.html")).toContain("not a Grit");
    expect(read("blog-meet-founder-gritandgigs.html")).not.toContain("MicroEquity</strong> — Invest");
  });

  it("blog JSON-LD parses and sitemap lastmod is current", () => {
    for (const f of blogs) {
      for (const b of read(f).matchAll(/application\/ld\+json">([\s\S]*?)<\/script>/g)) {
        expect(() => JSON.parse(b[1]), f).not.toThrow();
      }
    }
    const sitemap = read("sitemap.xml");
    expect(sitemap).toContain("<loc>https://www.gritandgigs.in/blog-skill-barter</loc>\n    <lastmod>2026-12-31</lastmod>");
  });
});
