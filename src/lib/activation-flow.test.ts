import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "..", "..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");

const FEED = read("public/feed.html");
const CSS = read("public/assets/feed.css");
const ROUTE = read("src/routes/activation.ts");
const ROUTES = read("src/routes/index.ts");
const SCHEMA = read("src/db/schema/activation-events.ts");
const BOOT = read("src/index.ts");
const ORDERS = read("public/orders.html");

describe("first-session activation telemetry", () => {
  it("mounts the activation router and creates its table at boot", () => {
    expect(ROUTES).toContain('import activationRouter from "./activation"');
    expect(ROUTES).toContain("router.use(activationRouter)");
    expect(SCHEMA).toContain('"activation_events"');
    expect(BOOT).toContain("CREATE TABLE IF NOT EXISTS activation_events");
    expect(BOOT).toContain("CREATE UNIQUE INDEX IF NOT EXISTS idx_activation_events_session_unique");
  });

  it("accepts only whitelisted, sanitised events", () => {
    expect(ROUTE).toContain('router.post("/activation/event"');
    expect(ROUTE).toContain('"barter_post_submit"');
    expect(ROUTE).toContain('"barter_post_success"');
    expect(ROUTE).toMatch(/test\(rawSessionKey\)/);
    expect(ROUTE).toContain("const refId = rawRefId &&");
  });

  it("tracks compose opens, submits and success in the feed", () => {
    expect(FEED).toContain("trackAct('compose_open'");
    expect(FEED).toContain("trackAct('barter_post_submit'");
    expect(FEED).toContain("trackAct('barter_post_success'");
    expect(FEED).toContain("'/activation/event'");
    expect(FEED).toContain("}).catch(function () {});");
    expect(FEED).toContain("body: { event: event, sessionKey:");
    expect(FEED).not.toContain("body: JSON.stringify({ event: event");
  });
});

describe("instant barter matches", () => {
  it("suggests live ACTIVE barters after a successful post", () => {
    expect(FEED).toContain("showPossibleMatches(r.d.data, body)");
    expect(FEED).toContain("function showPossibleMatches");
    expect(FEED).toContain("'/community/feed?kind=BARTER&limit=25'");
    expect(FEED).toContain("(p.status||'ACTIVE') === 'ACTIVE'");
    expect(FEED).not.toContain("(p.status||'OPEN') === 'OPEN'");
    expect(CSS).toContain(".possible-matches");
  });
});

describe("stale pending-work nudge", () => {
  it("returns counts only, never names or emails", () => {
    expect(ROUTE).toContain('router.get("/activation/pending-work"');
    expect(ROUTE).toContain("AS exchanges");
    expect(ROUTE).toContain("AS offers");
    expect(ROUTE).toContain("authenticate, async");
  });

  it("shows a dismissible in-app banner without sending email", () => {
    expect(FEED).toContain('id="pendingNudge"');
    expect(FEED).toContain("loadPendingNudge()");
    expect(FEED).toContain("gg_pending_nudge");
    expect(FEED).toContain("/orders.html?tab=exchanges");
    expect(FEED).toContain("/orders.html?tab=community&status=PENDING");
    expect(CSS).toContain(".pending-nudge");
    expect(ROUTE).not.toMatch(/sendNotificationEmail|sendResend|resend\.com/);
  });

  it("opens the waiting filter when the banner link is followed", () => {
    expect(ORDERS).toContain("__q.get('status')");
    expect(ORDERS).toContain("status = __st");
  });

  it("retries a transient feed load once, without an infinite loop", () => {
    expect(FEED).toContain("function loadFeed(kind, isRetry)");
    expect(FEED).toContain("if (!isRetry) {");
    expect(FEED).toContain("setTimeout(function () { loadFeed(activeKind, true); }, 700)");
    expect(FEED).toContain('id="feedRetryBtn"');
    expect(FEED).toContain("console.warn('feed load failed'");
    expect(FEED).not.toContain("loadFeed._retried");
  });

  it("uses c.me() instead of an undefined global me in feed handlers", () => {
    expect(FEED).not.toContain("if (!me || !me.id) return;");
    expect(FEED).not.toContain("if (me && me.id && posts.some");
    expect(FEED).not.toContain("var meId = (me && me.id)");
    expect((FEED.match(/var signedIn = c\.me\(\);/g) || []).length).toBe(3);
  });

  it("hides the first-barter hero once the user already has a BARTER post", () => {
    expect(ROUTE).toContain("AS barter_posts");
    expect(ROUTE).toContain("WHERE user_id = $1 AND kind = 'BARTER'");
    expect(ROUTE).toContain("hasBarterPost: Number(row.barter_posts) > 0");
    expect(FEED).toContain("function hideBarterHero()");
    expect(FEED).toContain("if (d.hasBarterPost) hideBarterHero();");
    expect(FEED).toContain("if (body.kind === 'BARTER') { hideBarterHero();");
    expect(FEED).toContain("card.offsetParent === null");
    expect(FEED).toContain("localStorage.removeItem('gg_next_steps_feed')");
  });

  it("never flashes the hero on login before barter state is known", () => {
    // Pre-paint: unknown state (fresh login / new device) hides the hero;
    // only a cached per-user '0' shows it immediately.
    expect(FEED).toContain("'gg_has_barter:'+_u.id");
    expect(FEED).toContain("'gg-hero-checking'");
    expect(FEED).toContain("html.gg-has-barter #startBarterHero,html.gg-hero-checking #startBarterHero{display:none}");
    // Server answer caches both states per user and lifts the checking gate.
    expect(FEED).toContain("function cacheBarterState(has)");
    expect(FEED).toContain("localStorage.setItem('gg_has_barter:' + u.id, has ? '1' : '0')");
    expect(FEED).toContain("classList.remove('gg-hero-checking')");
    expect(FEED).toContain("cacheBarterState(false)");
  });

  it("keeps diagnostics local — no temporary SSH workflow in the repo", () => {
    expect(existsSync(resolve(ROOT, ".github/workflows/diagnose-activation.yml"))).toBe(false);
    expect(existsSync(resolve(ROOT, ".github/workflows/diagnose-pending-work.yml"))).toBe(false);
  });
});
