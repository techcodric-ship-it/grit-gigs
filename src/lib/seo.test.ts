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
  ["barter.html", /skill barter/i],
  ["skill-exchange.html", /skill exchange/i],
  ["skill-swap.html", /skill swap/i],
  ["proof-score.html", /proof score/i],
];

describe("SEO keyword landing pages", () => {
  it.each(LANDING)("%s is indexable with keyword title, canonical and schema", (file, kw) => {
    expect(existsSync(resolve(PUBLIC, file))).toBe(true);
    const s = read(file);
    const title = s.match(/<title>([^<]+)<\/title>/)?.[1] ?? "";
    expect(title).toMatch(kw);
    expect(title).toMatch(/India/);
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
    // Internal links to the sibling keyword pages + GritScore.
    for (const href of ["/barter", "/skill-exchange", "/skill-swap", "/proof-score", "/gritscore"]) {
      expect(s, `${file} must link ${href}`).toContain(`href="${href}"`);
    }
  });

  it("homepage title and footer target the keywords", () => {
    const s = read("index.html");
    expect(s).toMatch(/<title>[^<]*Skill Barter[^<]*Skill Exchange in India/);
    expect(s).toMatch(/name="keywords" content="[^"]*skill barter[^"]*skill swap[^"]*GritScore/);
    for (const href of ["/barter", "/skill-exchange", "/skill-swap", "/proof-score"]) {
      expect(s).toContain(`href="${href}"`);
    }
    const blocks = [...s.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    for (const b of blocks) expect(() => JSON.parse(b[1])).not.toThrow();
  });

  it("gritscore and blog index carry keyword meta", () => {
    expect(read("gritscore/index.html")).toMatch(/<title>GritScore — Proof Score for Freelancers in India/);
    expect(read("gritscore/index.html")).toMatch(/name="keywords" content="[^"]*proof score/);
    const blog = read("blog.html");
    expect(blog).toMatch(/<title>[^<]*Skill Barter[^<]*GritScore Blog/);
    expect(blog).toMatch(/property="og:image"/);
    expect(blog).toMatch(/"@type":"Blog"/);
  });

  it("sitemap lists landing pages and robots protects private pages", () => {
    const sitemap = read("sitemap.xml");
    for (const slug of ["barter", "skill-exchange", "skill-swap", "proof-score", "gritscore", "blog"]) {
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
