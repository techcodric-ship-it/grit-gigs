import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const PUBLIC = resolve(__dirname, "..", "..", "public");
const read = (f: string) => readFileSync(resolve(PUBLIC, f), "utf8");

// Keyword landing pages amu asked for: barter / skill exchange / skill swap /
// GritScore proof score searches should land on Grit&Gigs. These tests guard
// the basics that make that possible — indexable, keyword title, canonical,
// parseable schema, in the sitemap, and linked from the homepage footer.
const LANDING: Array<[string, RegExp]> = [
  ["business.html", /business campaigns/i],
  ["missions.html", /paid missions/i],
  ["how-it-works.html", /how grit&gigs pulse works/i],
];

describe("SEO keyword landing pages", () => {
  it.each(LANDING)("%s is indexable with keyword title, canonical and schema", (file, kw) => {
    expect(existsSync(resolve(PUBLIC, file))).toBe(true);
    const s = read(file);
    const title = s.match(/<title>([^<]+)<\/title>/)?.[1] ?? "";
    expect(title).toMatch(kw);
    expect(title).toMatch(/India|PULSE/);
    expect(s).toMatch(/name="description" content="[^"]{80,}"/);
    expect(s).toMatch(/name="keywords"/);
    expect(s).toMatch(/name="robots" content="index, follow/);
    expect(s).toContain(
      `<link rel="canonical" href="https://www.gritandgigs.in/${file.replace(".html", "")}"/>`,
    );
    expect(s).toMatch(/property="og:title"/);
    expect(s).toMatch(/property="og:image"/);
    expect((s.match(/<h1/g) || []).length).toBe(1);
    const blocks = [...s.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    expect(blocks.length).toBeGreaterThanOrEqual(2);
    for (const b of blocks) expect(() => JSON.parse(b[1])).not.toThrow();
    // Old keyword routes stay indexable, but navigation now points to PULSE.
    for (const href of ["/", "/business", "/missions", "/how-it-works", "/faq"]) {
      expect(s, `${file} must link ${href}`).toContain(`href="${href}"`);
    }
    expect(s).not.toMatch(/href="\/(barter|skill-exchange|skill-swap)"/);
  });

  it("homepage title and footer target the keywords", () => {
    const s = read("index.html");
    expect(s).toMatch(/<title>Grit&Gigs PULSE — Connecting Businesses\. Empowering People\.<\/title>/);
    expect(s).toMatch(/name="description" content="Connecting Businesses\. Empowering People\.[^"]*paid missions[^"]*hubs[^"]*GritScore/);
    expect(s).toMatch(/name="keywords" content="[^"]*paid missions India[^"]*hubs[^"]*GritScore/);
    expect(s).not.toMatch(/href="\/(barter|skill-exchange|skill-swap|proof-score)"/);
    const blocks = [...s.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    for (const b of blocks) expect(() => JSON.parse(b[1])).not.toThrow();
  });

  it("gritscore and blog index carry keyword meta", () => {
    expect(read("gritscore/index.html")).toMatch(/<title>GritScore on Grit&Gigs PULSE — 300–900 Proof Score/);
    expect(read("gritscore/index.html")).toMatch(/name="keywords" content="[^"]*proof score/);
    const blog = read("blog.html");
    expect(blog).toMatch(/<title>[^<]*Grit&Gigs PULSE Blog[^<]*GritScore/);
    expect(blog).toMatch(/property="og:image"/);
    expect(blog).toMatch(/"@type":"Blog"/);
  });

  it("sitemap lists landing pages and robots protects private pages", () => {
    const sitemap = read("sitemap.xml");
    for (const slug of ["gritscore", "blog", "answers", "refer-and-earn"]) {
      expect(sitemap).toContain(`<loc>https://www.gritandgigs.in/${slug}</loc>`);
    }
    expect(sitemap).toContain("<loc>https://www.gritandgigs.in/</loc>");
    for (const priv of ["admin", "messages", "settings", "wallet"]) {
      expect(sitemap).not.toContain(`<loc>https://www.gritandgigs.in/${priv}</loc>`);
    }
    const robots = read("robots.txt");
    expect(robots).toContain("Sitemap: https://www.gritandgigs.in/sitemap.xml");
    expect(robots).toContain("Disallow: /admin");
    expect(robots).not.toMatch(/Disallow: \/$/m);
  });
});

describe("AEO/GEO answer-engine layer", () => {
  it("llms.txt and llms-full.txt carry entity facts", () => {
    const llms = read("llms.txt");
    expect(llms).toMatch(/^# Grit&Gigs PULSE/);
    for (const fact of ["300–900", "₹99", "paid missions", "/answers", "/gritscore", "8% / 6% / 5% / 4%"]) {
      expect(llms).toContain(fact);
    }
    expect(read("llms-full.txt")).toContain("What is Grit&Gigs PULSE?");
    expect(read("llms-full.txt")).not.toContain("skill barter and skill exchange platform");
  });

  it("robots allows AI answer crawlers, sitemap lists answers", () => {
    const robots = read("robots.txt");
    for (const bot of ["GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended"]) {
      expect(robots).toContain(`User-agent: ${bot}`);
    }
    expect(read("sitemap.xml")).toContain("<loc>https://www.gritandgigs.in/answers</loc>");
  });

  it("landing pages have quick-answer blocks and synced FAQ schema", () => {
    for (const [file] of LANDING) {
      const s = read(file);
      expect(s, file).toContain('class="lead"');
      const faq = [...s.matchAll(/application\/ld\+json">(.*?)<\/script>/gs)]
        .map((m) => JSON.parse(m[1])).find((d) => d["@type"] === "FAQPage");
      expect(faq.mainEntity.length).toBeGreaterThanOrEqual(4);
      expect((s.match(/<details>/g) || []).length).toBe(faq.mainEntity.length);
    }
  });

  it("answers hub and faq are current, no stale escrow claims", () => {
    const answers = read("answers.html");
    expect(answers).toMatch(/<title>[^<]*Answers/);
    expect((answers.match(/<details>/g) || []).length).toBeGreaterThanOrEqual(20);
    for (const f of ["faq.html", "about.html"]) {
      expect(read(f).toLowerCase(), f).not.toMatch(/income passport|microequity|skill barter platform/);
    }
  });
});

describe("PULSE SEO rebrand", () => {
  it("pulse homepage has canonical, OG, Twitter and schema graph", () => {
    const s = read("pulse.html");
    expect(s).toMatch(/<title>Grit&Gigs PULSE — Connecting Businesses. Empowering People.<\/title>/);
    expect(s).toContain("Connecting Businesses. Empowering People.");
    expect(s).toContain('<link rel="canonical" href="https://www.gritandgigs.in/">');
    expect(s).toMatch(/name="keywords" content="[^"]*paid missions India[^"]*earn money online India[^"]*GritScore/);
    expect(s).toMatch(/property="og:title" content="[^"]*PULSE/);
    expect(s).toMatch(/name="twitter:card" content="summary_large_image"/);
    expect(s).not.toMatch(/aggregateRating|ratingValue/);
    const blocks = [...s.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    const types = blocks.flatMap((b) => (JSON.parse(b[1])["@graph"] ?? []).map((n: any) => n["@type"]));
    expect(types).toEqual(expect.arrayContaining(["Organization", "WebSite", "WebApplication"]));
    for (const href of ["/business", "/missions", "/how-it-works", "/about", "/faq", "/answers", "/blog", "/contact"]) {
      expect(s).toContain(`href="${href}"`);
    }
    expect(s).toContain("brand-lime-105");
    expect(s).toContain('href="/business"');
    expect(s).toContain('href="/missions"');
    expect(s).toContain('href="/how-it-works"');
    expect(s).not.toContain('hub hubs');
    expect(s).toContain('href="/gritscore"');
    expect(s).not.toContain("brand-yellow-30");
  });
  it("sitemap homepage is fresh and robots blocks api", () => {
    expect(read("sitemap.xml")).toMatch(/<loc>https:\/\/www\.gritandgigs\.in\/<\/loc>\s*<lastmod>2027-01-01<\/lastmod>/);
    expect(read("robots.txt")).toContain("Disallow: /api/");
  });
});
