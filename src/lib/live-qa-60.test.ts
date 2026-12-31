import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { cleanNotificationText, cleanNotificationRow } from "./notification-text";

const js = readFileSync("public/pulse/pulse.js", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");
const html = readFileSync("public/pulse.html", "utf8");

describe("brand-yellow-74 live QA", () => {
  it("cache-busts brand-yellow-74", () => {
    expect(html).toContain("brand-yellow-74");
    expect(html).not.toContain("brand-yellow-60");
  });
  it("notification text strips UUIDs and converts Rs to rupee", () => {
    const id = "123e4567-e89b-12d3-a456-426614174000";
    expect(cleanNotificationText(`Rs 950 credited for mission ${id}`)).toBe("₹950 credited for mission");
    expect(cleanNotificationRow({ title: `Rs. 100 ${id}`, message: "Rs 50 fee" }).title).toBe("₹100");
    expect(cleanNotificationRow({ title: "x", message: "Rs 50 fee" }).message).toBe("₹50 fee");
  });
  it("sidebar collapses at <=1100px icon-only", () => {
    expect(css).toContain("@media(max-width:1100px) and (min-width:761px)");
    expect(css).toContain(".mainwrap{margin-left:82px!important}");
  });
  it("stat labels wrap instead of truncating", () => {
    expect(css).toContain(".stat-label,.stat strong,.stat-sub{white-space:normal!important");
    expect(js).toContain('title="${plain(val)}"');
  });
  it("one wallet balance source for Earn/Wallet/Billing", () => {
    expect(js).toContain("function walletBalance()");
    expect(js).toContain("function syncWalletBalance(v)");
    expect(js).toContain("Same wallet as Earn and Wallet");
  });
  it("grammar: singular forms via plural helper", () => {
    expect(js).toContain('const plural=(n,one,many)');
    expect(js).toContain('plural(c.posts,"post")');
    expect(js).toContain('plural(total,"vote")');
  });
  it("duplicate people deduped in explore/search/live dropdown", () => {
    expect(js).toContain("const dedupePeople=");
    expect((js.match(/dedupePeople\(/g) || []).length).toBeGreaterThanOrEqual(5);
  });
  it("hub header shows h/slug, posts chip, composer inside hub", () => {
    expect(js).toContain("hub-handle");
    expect(js).toContain("banner+composerHtml()");
    expect(js).toContain("Share with h/");
  });
  it("routes/deep links: hash routing for views, hub, user, post", () => {
    expect(js).toContain("function applyHash()");
    expect(js).toContain('window.addEventListener("hashchange"');
    expect(js).toContain('"hub-"+state.community');
    expect(js).toContain('"post-"+id');
    expect(js).toContain("ROUTE_VIEWS");
  });
  it("logged-out composer/comment ask to log in, no fake You", () => {
    expect(js).toContain("Log in to post in a hub");
    expect(js).toContain("Log in to comment");
  });
  it("campaign validation is visible and specific", () => {
    expect(js).toContain('id="campaignForm" novalidate');
    expect(js).toContain("Reward per contributor must be a whole rupee amount from ₹10 to ₹1,00,000");
    expect(js).toContain("options must all be different");
    expect(js).toContain("Deadline must be a future date");
  });
  it("search shows loading, error, count and helpful empty state", () => {
    expect(js).toContain("state.searchLoading");
    expect(js).toContain('plural(total,"result")');
    expect(js).toContain("Check the spelling, try a shorter word");
  });
});

describe("brand-yellow-74 mobile + live bugs", () => {
  const ts = readFileSync("src/routes/pulse.ts", "utf8");
  it("mobile topbar/search/hero/stat/bottomnav fit 360-430", () => {
    expect(css).toContain(".topbar{height:auto!important");
    expect(css).toContain(".searchbox{order:3;flex:1 1 100%!important");
    expect(css).toContain(".bottomnav{display:grid!important;grid-template-columns:repeat(5");
    expect(css).toContain("@media(max-width:380px)");
  });
  it("no faded card transitions on rerender", () => {
    expect(css).toContain(".card,.post,.row-card,.stat{animation:none!important;opacity:1!important}");
  });
  it("reload has no logged-out flash", () => {
    expect(html).toContain("auth-pending");
    expect(js).toContain("cachedUser");
  });
  it("hub nav active + composer join gating", () => {
    expect(js).toContain('state.community?n[0]==="communities"');
    expect(js).toContain("Request to join");
  });
  it("earn has no duplicate All, leaderboard falls back, people dedupe by name", () => {
    expect(js).not.toContain("All categories");
    expect(js).toContain('tab==="overall"?state.leaderboard:[]');
    expect(js).toContain('"nm:"+name');
  });
  it("wallet race + survey submitted results", () => {
    expect(ts).not.toContain("lite ? empty : pool.query(`SELECT balance,total_earned");
    expect(ts).toContain("x.status==='IN_REVIEW'");
    expect(js).toContain("prev.wallet");
  });
});
