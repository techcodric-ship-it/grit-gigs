import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const pub = (p: string) => readFileSync(join(process.cwd(), "public", p), "utf8");

describe("old-design spots stay fixed", () => {
  it("no Instagram blue left in app CSS/pages", () => {
    for (const f of ["assets/feed.css", "profile.html", "notifications.html", "explore.html"]) {
      expect(pub(f)).not.toMatch(/#0095f6|#2563eb|ico-blue/i);
    }
    expect(pub("assets/feed.css")).toContain("--blue: #BFFF00");
  });

  it("no native confirm/alert/prompt in app flows", () => {
    for (const f of ["assets/feed-app.js", "assets/gritscore.js", "gritscore/index.html", "buy-more.html", "admin.html"]) {
      const s = pub(f).replace(/\/\/.*$/gm, "");
      expect(s, f).not.toMatch(/(^|[^\w.])confirm\s*\(/);
      expect(s, f).not.toMatch(/(^|[^\w.])alert\s*\(/);
      expect(s, f).not.toMatch(/(^|[^\w.])prompt\s*\(/);
    }
    expect(pub("assets/feed-app.js")).toContain("ggConfirm");
    expect(pub("assets/gritscore.js")).toContain("confirmDialog");
    expect(pub("admin.html")).toContain("function ggConfirm");
  });

  it("admin is PULSE black/lime theme", () => {
    const s = pub("admin.html");
    expect(s).toContain("PULSE black/lime admin (brand-lime-100)");
    expect(s.toLowerCase()).not.toContain("violet");
    expect(s).toMatch(/\.sb\{background:linear-gradient\(180deg,#fff/);
  });

  it("admin is PULSE only, old platform tabs removed", () => {
    const s = pub("admin.html");
    expect(s).toContain("Premium White+Lime admin (all tabs)");
    for (const tab of ["users", "reports", "kyc", "pulse-dashboard", "pulse-hubs", "pulse-posts",
      "pulse-campaigns", "pulse-submissions", "pulse-payments", "pulse-withdrawals",
      "pulse-business", "pulse-disputes", "pulse-audit"]) {
      expect(s).toContain(`data-p="${tab}"`);
      expect(s).toContain(`id="ps-${tab}"`);
    }
    for (const gone of ["overview", "logins", "orders", "gritscore", "messages", "email", "activity"]) {
      expect(s).not.toContain(`data-p="${gone}"`);
      expect(s).not.toContain(`id="ps-${gone}"`);
    }
    for (const gone of ["Barter Orders", "Daily Logins", "Live Activity", "Send Email", "gritscoreFrame"])
      expect(s).not.toContain(gone);
  });

  it("admin PULSE endpoint map covers every pulse tab", () => {
    const s = pub("admin.html");
    expect(s).toContain("const PULSE_ADMIN_ENDPOINTS={");
    for (const [tab, ep] of [["pulse-dashboard","/pulse/admin/overview"],["pulse-hubs","/pulse/admin/hubs"],
      ["pulse-posts","/pulse/admin/posts"],["pulse-campaigns","/pulse/admin/campaigns"],
      ["pulse-submissions","/pulse/admin/submissions"],["pulse-payments","/pulse/admin/payments"],
      ["pulse-withdrawals","/pulse/admin/withdrawals"],["pulse-business","/pulse/admin/plans"],
      ["pulse-disputes","/pulse/admin/disputes"],["pulse-audit","/pulse/admin/audit-logs"]])
      expect(s).toContain(`'${tab}':'${ep}'`);
    expect(s).toContain("brand-lime-100");
  });

  it("info pages are PULSE black/lime with current money/KYC facts (brand-lime-100)", () => {
    const pages = ["gritscore/index.html", "about.html", "faq.html", "answers.html", "blog.html", "contact.html"];
    for (const f of pages) {
      const s = pub(f);
      expect(s, f).toContain("Connecting Businesses. Empowering People.");
      expect(s, f).toContain("/css/pulse-info.css?v=brand-lime-100");
      expect(s, f).toContain("/pulse/logo-black.png?v=brand-lime-100");
      expect(s, f).not.toMatch(/<img[^>]+logo-white\.png/);
      if (f !== "gritscore/index.html") expect(s, f).not.toContain('href="/gritscore"');
      expect(s, f).toMatch(/8% \/ 6% \/ 5% \/ 4%.*5% \/ 4% \/ 3% \/ 2.5%/s);
      expect(s, f).toContain("KYC");
      expect(s, f).toContain("42 hours");
      for (const href of ["/about", "/faq", "/blog", "/contact"])
        expect(s, `${f} ${href}`).toContain(`href="${href}"`);
      expect(s, f).not.toMatch(/logo\.svg|explore\?kind=BARTER|India's first platform|zero commission|0% commission|₹500 for every friend|empower 1M/i);
    }
    for (const f of pages.filter((f) => f !== "blog.html"))
      expect(pub(f), f).not.toMatch(/skill barter|skill exchange|#6C3FE8/i);
    expect(pub("css/pulse-info.css")).toContain("brand-lime-100");
  });

  it("footer company/legal pages and blog index are PULSE-clean (brand-lime-100)", () => {
    for (const f of ["about.html","blog.html","careers.html","press.html","contact.html","terms.html","privacy.html","refund.html","cookie.html","faq.html"]) {
      const s = pub(f);
      expect(s, f).toContain("/css/pulse-info.css?v=brand-lime-100");
      expect(s, f).toContain("/pulse/logo-black.png?v=brand-lime-100");
      expect(s, f).not.toMatch(/<img[^>]+logo-white\.png/);
      expect(s, f).not.toContain('href="/gritscore"');
      expect(s, f).not.toMatch(/href="\/(barter|skill-exchange|skill-swap|proof-score|explore)(\?|")/);
      expect(s, f).not.toMatch(/skill barter|microequity investing|5,000 registered|secured funding|YourStory|Hindu BusinessLine/i);
    }
    const blog = pub("blog.html");
    expect(blog).not.toMatch(/1,000\+ Indian Clients|2,21,000|₹8 LPA|Earn ₹10,000|50K–₹2L|Save 75%|1,69,000 lost|vetted bids within 24 hours|Pro at ₹99 once/i);
    for (const f of ["terms.html","refund.html"]) {
      expect(pub(f), f).toMatch(/8% \/ 6% \/ 5% \/ 4%.*5% \/ 4% \/ 3% \/ 2.5%/s);
      expect(pub(f), f).toContain("KYC");
      expect(pub(f), f).toContain("42 hours");
      expect(pub(f), f).toMatch(/escrow/i);
    }
    expect(pub("privacy.html")).toContain("KYC Information");
    expect(pub("css/main.css")).toContain("footer .nav-logo-mark:has(img) img");
    expect(pub("css/main.css")).toContain("width:170px!important");
  });

  it("blog tables scroll on mobile and mockups are noindex", () => {
    expect(pub("css/main.css")).toMatch(/\.page-content table\{display:block;[^}]*overflow-x:auto/);
    for (const f of ["design-preview.html", "design-system.html"]) {
      expect(pub(f)).toContain('content="noindex, nofollow"');
    }
  });

  it("deep-audit leftovers stay fixed", () => {
    // No old blue in compose/story/toast/profile spots
    for (const f of ["assets/feed.css", "feed.html", "profile.html"]) {
      expect(pub(f), f).not.toMatch(/#1d4ed8|#eff6ff|#bfdbfe|#38bdf8|#0284c7|#f0f9ff/i);
    }
    // Admin toast is a premium card, not a dark full-width bar; no emoji icons
    const admin = pub("admin.html");
    expect(admin).toContain(".nb-item{width:min(440px,100%)");
    expect(admin).not.toMatch(/📭|📦|💸|📣|🧮|📢|🔨|🗑|💬|✉️|📄/);
    // Google callback is light White+PULSE lime, not dark plain
    expect(pub("google-callback.html")).not.toContain("#0A0A0F");
    expect(pub("google-callback.html")).toContain('class="card"');
    // Emoji tile placeholders replaced with SVG on explore/profile/buy-more/rate
    for (const f of ["explore.html", "profile.html"]) {
      expect(pub(f), f).not.toMatch(/🔐|💬/);
    }
    expect(pub("buy-more.html")).not.toContain("💡");
    expect(pub("rate-calculator.html")).not.toContain("🎉");
    expect(pub("orders.html")).not.toContain("📦 Shipping");
    // Onboarding brand lockup has no gap; no black icon tiles
    expect(pub("assets/onboarding.js")).not.toContain("margin-left:3px");
    expect(pub("assets/onboarding.js")).not.toContain("background:#0A0A0F;color:#A5B4FC");
    expect(pub("js/main.js")).not.toMatch(/⏱|🔄|📤|📍/);
    expect(pub("feed.html")).toMatch(/onboarding\.js\?v=5/);
  });

  it("post detail, PULSE lime sign-in, no boot flash", () => {
    const app = pub("assets/feed-app.js");
    expect(app).toContain("renderPost(r.d.data, { full: true })");
    expect(app).toContain("post-tappable");
    expect(app).toContain("dd-signin");
    expect(app).toContain("classList.remove('gg-booting')");
    for (const f of ["feed.html","explore.html","profile.html","messages.html","notifications.html","orders.html","settings.html","wallet.html","buy-more.html"]) {
      expect(pub(f), f).toContain("gg-booting");
    }
    for (const f of ["assets/feed.css","orders.html"]) {
      expect(pub(f), f).not.toMatch(/#0069c0|#0072B8|rgba\(0,149,246/i);
    }
  });

  it("already-offered barter post shows disabled Offer sent", () => {
    const app = pub("assets/feed-app.js");
    expect(app).toContain("row.offerSent");
    expect(app).toContain("offer-sent-cta");
    expect(app).toContain("Offer sent");
    expect(app).toContain("function markOfferSent(postId)");
    expect(pub("feed.html")).toContain("c.markOfferSent(postId)");
    const src = readFileSync(join(process.cwd(), "src/routes/community.ts"), "utf8");
    expect(src).toContain("loadMyOfferMap(currentUserId, postIds)");
    expect(src).toContain("offerSent: myOfferMap.has(post.id)");
    expect(app).toContain("Waiting for them to accept");
    expect(app).not.toContain("note: 'Waiting for them to deliver'");
  });

  it("asset versions bumped", () => {
    expect(pub("feed.html")).toMatch(/feed\.css\?v=99/);
    expect(pub("feed.html")).toMatch(/feed-app\.js\?v=80/);
    expect(pub("gritscore/index.html")).toMatch(/gritscore\.css\?v=38/);
    expect(pub("blog.html")).toMatch(/main\.css\?v=brand-lime-100/);
    expect(pub("blog.html")).toMatch(/blog\.css\?v=brand-lime-100/);
  });
});

describe("post author badges", () => {
  it("feed author payload carries kycVerified and isPro", () => {
    const src = readFileSync(join(process.cwd(), "src/routes/community.ts"), "utf8");
    expect(src).toContain("kycVerified: usersTable.kycVerified");
    expect(src).toContain("isPro: proIds.has(post.userId)");
    const app = pub("assets/feed-app.js");
    expect(app).toContain("badgesHtml(author)");
  });

  it("Pro tick only on GritScore cards, KYC badge stays in app", () => {
    // App name spots: no PULSE lime Pro tick anywhere.
    for (const f of ["assets/feed-app.js", "assets/feed.css", "assets/messages.js", "explore.html", "profile.html", "feed.html", "orders.html"]) {
      expect(pub(f), f).not.toMatch(/proTickHtml|PRO_TICK|pProTick|\.ptick/);
    }
    const app = pub("assets/feed-app.js");
    expect(app).toContain("function badgesHtml(u) { return kycBadgeHtml(u); }");
    expect(pub("explore.html")).toContain("KYC_BADGE");
    expect(pub("profile.html")).toContain('id="pVerified"');
    // Card surfaces keep the tick: owner card, public card, sample/preview, share/PDF.
    expect(pub("gritscore/index.html")).toContain("gs-pro-tick");
    // Emma C. sample card: PULSE lime Pro tick on BOTH front and back.
    expect(pub("gritscore/index.html").match(/Emma C\. <svg class="gs-s-verified"/g)).toHaveLength(2);
    // Index Preview User sample: tick on both front and back.
    expect(pub("index.html").match(/Preview User <svg class="pcard-pro-tick"/g)).toHaveLength(2);
    expect(pub("gritscore/score.html")).toContain("gs-pro-tick");
    expect(pub("index.html")).toContain("pcard-pro-tick");
    const card = readFileSync(join(process.cwd(), "src/gritscore/card.ts"), "utf8");
    expect(card).toContain("proTick(");
  });

  it("profile loading is a White+PULSE lime skeleton, not plain text", () => {
    const profile = pub("profile.html");
    expect(profile).not.toContain('id="loading">Loading profile');
    for (const cls of ["psk-banner", "psk-avatar", "psk-name", "psk-actions", "psk-stats"]) {
      expect(profile, cls).toContain(cls);
    }
    expect(profile).toContain("@keyframes pskShimmer");
    expect(profile).toContain("@media(prefers-reduced-motion:reduce){.psk-banner::after,.psk-bar,.psk-btn.solid{animation:none}}");
    expect(profile).toContain('aria-label="Loading profile"');
    // Error state shows the message instead of a stuck skeleton.
    expect(profile).toContain("loadError('No profile selected.')");
    expect(profile).toContain("classList.add('is-error')");
  });
  it("no plain Loading text states, skeletons everywhere", () => {
    const css = pub("assets/feed.css");
    expect(css).toContain("Premium loading skeleton");
    expect(css).toContain("ggLoadShimmer");
    for (const f of ["feed.html","profile.html","wallet.html","buy-more.html","settings.html","messages.html","assets/messages.js","admin.html","gritscore/admin.html","gritscore/index.html","js/main.js"]) {
      const s = pub(f);
      expect(s, f).not.toMatch(/(people-empty|kycsub|gs-muted gs-small|class="empty")[^>]*>Loading/);
      expect(s, f).not.toMatch(/'Loading\.\.\.'|Loading\.\.\.<\/p>/);
    }
    expect(pub("admin.html")).toContain("adm-skel");
    expect(pub("gritscore/admin.html")).toContain("gs-skeleton");
    expect(pub("assets/messages.js")).toContain("gg-skel-rows");
    expect(pub("profile.html")).toContain("#loading::before,#loading::after{display:none}");
  });

});
