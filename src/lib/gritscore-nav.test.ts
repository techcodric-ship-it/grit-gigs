import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (path: string): string =>
  readFileSync(fileURLToPath(new URL(`../../public/${path}`, import.meta.url)), "utf8");
const html = (page: string) => read(page);
const css = () => read("assets/feed.css");

// On a phone the desktop sidebars are hidden, so the top-nav icon is the only
// route into GritScore. The edit-profile page (settings.html) has no sidebar at
// all, so it needs the icon at every width — including desktop.
const APP_PAGES = [
  "feed.html",
  "explore.html",
  "messages.html",
  "notifications.html",
  "orders.html",
  "wallet.html",
  "profile.html",
  "buy-more.html",
  "settings.html",
];

describe("GritScore top-nav link", () => {
  it.each(APP_PAGES)("%s has exactly one GritScore shortcut", (page) => {
    const source = html(page);
    const matches = source.match(/<a[^>]*class="gritscore-nav"[^>]*>/g) ?? [];
    expect(matches, `${page} is missing the GritScore nav icon`).toHaveLength(1);
    expect(matches[0]).toContain('href="/gritscore"');
    expect(matches[0]).toContain('aria-label="GritScore"');
  });

  it("never hides the shortcut on desktop (edit-profile has no sidebar)", () => {
    expect(css()).not.toMatch(/a\.gritscore-nav\s*\{\s*display:\s*none/);
  });

  it("keeps the classic mobile top nav (no frosted redesign)", () => {
    expect(css()).not.toContain("Mobile top nav: premium frosted");
  });
});

describe("GritScore New flag", () => {
  it("lives in the shared sidebars so it does not disappear on /gritscore", () => {
    expect(read("assets/app-left-sidebar.css")).toContain('.app-left-sidebar a[href="/gritscore"] .app-side-label::after');
    expect(read("assets/app-left-sidebar.css")).toMatch(/content:\s*"New";/);
    expect(read("assets/feed-sidebar.css")).toContain('.feed-left-sidebar a[href="/gritscore"] span:last-child::after');
    expect(read("assets/feed-sidebar.css")).toMatch(/content:\s*"New";/);
    expect(css()).not.toContain('a[href="/gritscore"]');
  });

  it("shows a compact flag in the GritScore header when the sidebar is hidden", () => {
    expect(html("gritscore/index.html")).toContain('<span class="gs-new-flag">New</span>');
    expect(read("assets/gritscore.css")).toContain(".gs-new-flag {");
    expect(read("assets/gritscore.css")).toMatch(/\.gs-new-flag[\s\S]{0,260}font-size: 8px/);
    expect(read("assets/gritscore.css")).toMatch(/@media \(min-width: 1000px\) \{\s*\.gs-new-flag \{ display: none; \}/);
  });
});

describe("first-user onboarding", () => {
  it("sets one-time next-step flags on successful signup verification", () => {
    const feedApp = read("assets/feed-app.js");
    const main = read("js/main.js");
    expect(feedApp).toContain("localStorage.setItem('gg_next_steps_feed', '1')");
    expect(feedApp).toContain("localStorage.setItem('gg_gs_tip', '1')");
    expect(main).toContain("localStorage.setItem('gg_next_steps_feed', '1')");
    expect(main).toContain("localStorage.setItem('gg_gs_tip', '1')");
  });

  it("renders one-time onboarding cues in feed", () => {
    const feed = html("feed.html");
    expect(feed).toContain("newUserPostCue");
    expect(feed).toContain("feedGsCue");
    expect(feed).toContain("Post your first barter");
    expect(feed).toContain("Your skills deserve receipts.");
    expect(feed).toContain("Build a proof card people can actually trust");
    expect(feed).toContain("gg_next_steps_feed");
    expect(feed).toContain("gg_gs_tip");
  });

  it("does not consume the GritScore feed cue on the GritScore page", () => {
    const page = html("gritscore/index.html");
    expect(page).not.toContain("try { localStorage.removeItem(key); } catch (e) {}");
  });
});

describe("GritScore public landing indexability", () => {
  const page = html("gritscore/index.html");
  const styles = read("assets/gritscore.css");
  const sitemap = read("sitemap.xml");

  it("is crawlable with a canonical and social metadata", () => {
    expect(page).not.toContain('name="robots" content="noindex');
    expect(page).toContain('<meta name="robots" content="index, follow"/>');
    expect(page).toContain('<link rel="canonical" href="https://www.gritandgigs.in/gritscore"/>');
    expect(page).toContain('<meta property="og:title"');
    expect(page).toContain('<meta name="twitter:card"');
    expect(page).toContain('/logo-og.png?v=6');
  });

  it("ships parseable SoftwareApplication structured data", () => {
    const blocks = [...page.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    // SoftwareApplication + FAQPage (AEO) — both must parse.
    expect(blocks.length).toBe(2);
    const parsed = blocks.map((b) => JSON.parse(b[1]));
    expect(parsed.map((d) => d["@type"])).toContain("FAQPage");
    const data = parsed.find((d) => d["@type"] === "SoftwareApplication");
    expect(data["@type"]).toBe("SoftwareApplication");
    expect(data.name).toBe("GritScore");
    expect(data.url).toBe("https://www.gritandgigs.in/gritscore");
    expect(data.offers).toHaveLength(2);
  });

  it("has one h1 and a real logged-out landing state", () => {
    expect((page.match(/<h1/g) || []).length).toBe(1);
    expect(page).toContain('id="publicLanding"');
    expect(page).toContain("window.GS_PUBLIC_LANDING = !authed;");
    expect(page).toContain("if (window.GS_PUBLIC_LANDING) {");
    expect(page).toContain("Pro ₹99 once for 30 days");
    expect(page).toContain("Evidence beats claims. Not a hiring verdict. Just receipts, scored.");
  });

  it("keeps the app hidden from the public landing state", () => {
    expect(page).toContain('/assets/gritscore.css?v=36');
    expect(styles).toContain("html.gs-app #publicLanding { display: none; }");
    expect(styles).toContain("html.gs-public #listCards,");
    expect(styles).toContain("html.gs-public #createView,");
  });

  it("is discoverable from the sitemap", () => {
    expect(sitemap).toContain('<loc>https://www.gritandgigs.in/gritscore</loc>');
  });
});
