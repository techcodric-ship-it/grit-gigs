import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";

// The blog is the main organic acquisition surface, and every post is hand
// written HTML. These guard the failure modes that are invisible in a browser
// preview but cost real search traffic: a dead internal link, a canonical
// pointing nowhere, or a JSON-LD block that does not parse (which silently
// kills the rich result).

const ROOT = resolve(__dirname, "..", "..");
const PUBLIC = resolve(ROOT, "public");
const posts = readdirSync(PUBLIC).filter((f) => /^blog-.*\.html$/.test(f));

describe("blog posts", () => {
  it("ships more than one post", () => {
    expect(posts.length).toBeGreaterThan(1);
  });

  it.each(posts)("%s has one h1, a description and a canonical", (file) => {
    const s = readFileSync(resolve(PUBLIC, file), "utf8");
    expect((s.match(/<h1/g) || []).length, `${file} must have exactly one h1`).toBe(1);
    const desc = s.match(/<meta name="description" content="([^"]{60,})"/);
    expect(desc, `${file} needs a meta description of at least 60 chars`).not.toBeNull();
    expect(s).toMatch(/<link rel="canonical" href="https:\/\/www\.gritandgigs\.in\/[^"]+"/);
    expect(s).toMatch(/name="viewport"/);
  });

  it.each(posts)("%s has parseable structured data", (file) => {
    const s = readFileSync(resolve(PUBLIC, file), "utf8");
    const blocks = [...s.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    expect(blocks.length, `${file} needs JSON-LD`).toBeGreaterThan(0);
    for (const b of blocks) {
      // Throws on malformed JSON, which is the whole point.
      expect(() => JSON.parse(b[1]), `${file} has malformed JSON-LD`).not.toThrow();
    }
  });

  it.each(posts)("%s is valid UTF-8 with no mangled characters", (file) => {
    const raw = readFileSync(resolve(PUBLIC, file));
    const s = raw.toString("utf8");
    expect(s.includes("\uFFFD"), `${file} contains U+FFFD, so rupee signs or dashes are broken`).toBe(false);
    expect(Buffer.from(s, "utf8").equals(raw), `${file} is not a clean UTF-8 round-trip`).toBe(true);
  });

  it.each(posts)("%s links to no missing page", (file) => {
    const s = readFileSync(resolve(PUBLIC, file), "utf8");
    const links = [...new Set([...s.matchAll(/href="(\/[^"#?]*?)"/g)].map((m) => m[1]))];
    const broken = links.filter((l) => {
      if (l === "/") return false;
      // Strip the leading slash: resolve() treats "/x" as filesystem-absolute
      // and would look outside public/ entirely.
      const rel = l.replace(/^\//, "").replace(/\/$/, "");
      return !existsSync(resolve(PUBLIC, rel + ".html")) && !existsSync(resolve(PUBLIC, rel));
    });
    expect(broken, `${file} links to missing ${broken.join(", ")}`).toEqual([]);
  });

  // og:image lives in a content attribute, so the href check above cannot see
  // it. A dead one still renders fine in a browser and only shows up as a blank
  // card on LinkedIn and WhatsApp, which is where most of these posts are read.
  it.each(posts)("%s points og:image at a file that exists", (file) => {
    const s = readFileSync(resolve(PUBLIC, file), "utf8");
    const img = /<meta property="og:image" content="([^"]+)"/.exec(s)?.[1];
    expect(img, `${file} has no og:image`).toBeTruthy();
    const rel = new URL(img!).pathname.replace(/^\//, "");
    expect(existsSync(resolve(PUBLIC, rel)), `${file} og:image missing: ${img}`).toBe(true);
  });

  it.each(posts)("%s styles itself from a stylesheet that exists", (file) => {
    // Relative hrefs escape the absolute-href check, so a typo'd stylesheet
    // path renders as an unstyled page instead of failing anything.
    const s = readFileSync(resolve(PUBLIC, file), "utf8");
    const sheets = [...s.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]);
    expect(sheets.length, `${file} has no stylesheet`).toBeGreaterThan(0);
    for (const href of sheets) {
      const rel = href.split("?")[0].replace(/^\//, "");
      expect(existsSync(resolve(PUBLIC, rel)), `${file} stylesheet missing: ${href}`).toBe(true);
    }
  });

  // The blog carries two generations of post template. Some posts define
  // page-hero/page-content in their own inline <style>, others rely purely on
  // main.css. So the invariant is not one fixed template, it is that every
  // class a post uses must resolve somewhere. A post written with invented
  // class names resolves nothing, which renders as a page with no column
  // width, no hero padding and a footer with no grid - broken, but not
  // obviously broken enough to catch in a preview.
  it.each(posts)("%s only uses classes that resolve in main.css or its own style", (file) => {
    const s = readFileSync(resolve(PUBLIC, file), "utf8");
    const main = readFileSync(resolve(PUBLIC, "css", "main.css"), "utf8");
    const style = /<style[^>]*>(.*?)<\/style>/s.exec(s)?.[1] ?? "";
    const used = new Set(
      [...s.matchAll(/class="([^"]+)"/g)]
        .flatMap((m) => m[1].split(/\s+/))
        .filter(Boolean),
    );
    const unresolved = [...used].filter(
      (c) => !new RegExp(`\\.${c}(?![\\w-])`).test(main) && !style.includes(`.${c}`),
    );
    expect(unresolved, `${file} uses unstyled classes: ${unresolved.join(", ")}`).toEqual([]);
  });

  it.each(posts)("%s only references CSS variables that exist", (file) => {
    // var(--typo) silently falls back to nothing and paints a rule blank with
    // no error anywhere. blog-freelance-platforms-india had color:#fff on
    // var(--primary), so its comparison-table header was white on white.
    const main = readFileSync(resolve(PUBLIC, "css", "main.css"), "utf8");
    const style = /<style[^>]*>(.*?)<\/style>/s.exec(readFileSync(resolve(PUBLIC, file), "utf8"))?.[1] ?? "";
    const used = new Set([...style.matchAll(/var\((--[\w-]+)\)/g)].map((m) => m[1]));
    const undefinedVars = [...used].filter((v) => !new RegExp(`${v}\\s*:`).test(main));
    expect(undefinedVars, `${file} uses undefined CSS vars: ${undefinedVars.join(", ")}`).toEqual([]);
  });
});

describe("blog index and sitemap", () => {
  const index = readFileSync(resolve(PUBLIC, "blog.html"), "utf8");
  const sitemap = readFileSync(resolve(PUBLIC, "sitemap.xml"), "utf8");

  it("links only to posts that exist", () => {
    const linked = [...new Set([...index.matchAll(/href="(\/blog-[^"#?]*)"/g)].map((m) => m[1]))];
    expect(linked.length).toBeGreaterThan(5);
    for (const l of linked) {
      const rel = l.replace(/^\//, "");
      expect(existsSync(resolve(PUBLIC, rel + ".html")), `blog.html links to missing ${l}`).toBe(true);
    }
  });

  it("only lists sitemap URLs that exist", () => {
    // Match the path only: a bare /(\/[^<]+)/ would capture "//www.host/path"
    // because the origin itself contains slashes.
    const locs = [...new Set(
      [...sitemap.matchAll(/<loc>https:\/\/www\.gritandgigs\.in([^<]*)<\/loc>/g)].map((m) => m[1]),
    )];
    expect(locs.length).toBeGreaterThan(5);
    for (const l of locs) {
      const rel = l.replace(/^\//, "").replace(/\/$/, "");
      // A route can be a flat file (/blog.html) or a directory index
      // (/gritscore/index.html). Accept either, but never a missing path.
      const asFile = rel ? resolve(PUBLIC, rel + ".html") : resolve(PUBLIC, "index.html");
      const asIndex = rel ? resolve(PUBLIC, rel, "index.html") : resolve(PUBLIC, "index.html");
      expect(existsSync(asFile) || existsSync(asIndex), `sitemap lists missing ${l}`).toBe(true);
    }
  });

  it("indexes a post in its sitemap", () => {
    // Any post linked from the index must also be discoverable.
    const linked = [...new Set([...index.matchAll(/href="(\/blog-[^"#?]*)"/g)].map((m) => m[1]))];
    const notMapped = linked.filter((l) => !sitemap.includes(`<loc>https://www.gritandgigs.in${l}</loc>`));
    expect(notMapped, `indexed but absent from sitemap: ${notMapped.join(", ")}`).toEqual([]);
  });
});

describe("GritScore proof-shortage post", () => {
  const slug = "/blog-india-proof-shortage-gritscore";
  const post = readFileSync(resolve(PUBLIC, "blog-india-proof-shortage-gritscore.html"), "utf8");
  const index = readFileSync(resolve(PUBLIC, "blog.html"), "utf8");
  const sitemap = readFileSync(resolve(PUBLIC, "sitemap.xml"), "utf8");

  it("leads with the proof-shortage hook and the exact tagline", () => {
    expect(post).toContain("India Doesn't Have a Talent Shortage.");
    expect(post).toContain("It Has a Proof Shortage.");
    expect(post).toContain("Evidence beats claims. Not a hiring verdict. Just receipts, scored.");
  });

  it("converts to Pro without exposing the scoring formula", () => {
    expect(post).toContain("GritScore Pro — ₹99 once, 30 days, no auto-renewal.");
    expect(post).toContain("Payment-gated through Razorpay.");
    expect(post).toContain("Up to 20 live scorecards instead of 1");
    expect(post).toContain("All five designs: PULSE lime, Gold, Web, Carbon and Arctic");
    expect(post).toContain("Watermark-free cards and PDF export for proposals");
    expect(post).toContain("8 referee invites instead of 2");
    expect(post).not.toContain("300 + 600");
    expect(post).not.toContain("0.30");
  });

  it("is discoverable from the blog index and sitemap", () => {
    expect(index).toContain(`href="${slug}"`);
    expect(sitemap).toContain(`<loc>https://www.gritandgigs.in${slug}</loc>`);
  });
});
describe("blog premium design", () => {
  it("every blog page loads the shared blog stylesheet and progress script", () => {
    const all = readdirSync(PUBLIC).filter((f) => /^blog.*\.html$/.test(f));
    expect(all.length).toBeGreaterThan(50);
    for (const f of all) {
      const html = readFileSync(resolve(PUBLIC, f), "utf8");
      expect(html, f).toContain("/css/blog.css?v=brand-lime-103");
      expect(html, f).toContain("gg-progress");
    }
    const css = readFileSync(resolve(PUBLIC, "css/blog.css"), "utf8");
    expect(css).toContain("Inter");
    expect(css).toContain("#BFFF00");
    expect(css).toContain(".blog-card");
    expect(css).toContain("prefers-reduced-motion");
  });
});
describe("PULSE blog rebrand", () => {
  it("every blog carries PULSE positioning, commission and CTA", () => {
    const all = readdirSync(PUBLIC).filter((f) => /^blog.*\.html$/.test(f));
    for (const f of all) {
      const html = readFileSync(resolve(PUBLIC, f), "utf8");
      expect(html, f).toContain("Connecting Businesses. Empowering People.");
      expect(html, f).toContain("8% / 6% / 5% / 4%");
      expect(html, f).toContain("5%");
      expect(html, f).toContain("Start on Grit&amp;Gigs PULSE");
      expect(html.toLowerCase(), f).not.toContain("zero commission");
      expect(html.toLowerCase(), f).not.toContain("no commission");
    }
  });
});
