import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// A barter post has two halves: what the poster offers and what they want in
// return. The feed only showed the offer, so readers could not tell what to
// bring to the trade. These checks pin the need row to the card, the composer
// requirement, and the edit path for posts saved before the field existed.
//
// They are source-level, like the rest of this suite, because there is no
// route or DOM harness to drive a real request through.

const ROOT = resolve(__dirname, "..", "..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");

const APP = read("public/assets/feed-app.js");
const CSS = read("public/assets/feed.css");
const FEED = read("public/feed.html");
const ROUTES = read("src/routes/community.ts");

describe("barter need on feed cards", () => {
  it("renders the trade box after the caption, below the likes", () => {
    expect(APP).toContain("var needLine = '';");
    expect(APP).toMatch(/caption \+\s*\n\s*needLine \+/);
  });

  it("heads the offer in the right person on the card", () => {
    expect(APP).toContain("var barterHead = isMine ? 'What you offer' : (author.firstName ? 'What ' + esc(author.firstName) + ' offers' : 'What they offer');");
    expect(APP).not.toContain("'<div class=\"barter-sec-label\">What you offer</div>'");
    expect(APP).toContain("var captionName = (kind === 'BARTER') ? '' : '<b>' + esc(author.firstName || 'Hustler') + '</b>';");
  });

  it("heads the box and colours each side of the trade", () => {
    expect(APP).toContain("<div class=\"barter-trade-head\">The trade</div>");
    expect(APP).toContain("barter-trade-row offers");
    expect(APP).toContain("barter-trade-row needs");
    expect(CSS).toContain(".barter-trade-head");
    expect(CSS).toMatch(/\.barter-trade-row\.offers \.barter-need-label/);
    expect(CSS).toMatch(/\.barter-trade-row\.needs \.barter-need-label/);
  });

  it("shows a need row on every barter card, even without a saved want", () => {
    expect(APP).toMatch(/if \(kind === 'BARTER'\) \{/);
    expect(APP).toContain("<span class=\"barter-need-label\">Needs</span>");
    expect(APP).toContain("Not specified yet");
  });

  it("puts the offer next to the need so the trade reads both ways", () => {
    expect(APP).toContain("<span class=\"barter-need-label\">Offers</span>");
    expect(APP).toMatch(/esc\(offerSummary\(p, full\)\)/);
    expect(APP).toMatch(/function offerSummary/);
    // The body is written as a sentence ("I offer web development"), so the
    // lead-in and trailing tags are trimmed for the short label value.
    expect(APP).toContain(".replace(/^i\\s+(?:offer|can|will|do|am\\s+offering)\\s+/i, '')");
    expect(APP).toContain(".replace(/\\s*#[\\w-]+/g, '')");
  });

  it("draws an exchange arrow between the two sides", () => {
    expect(APP).toContain("class=\"barter-swap\"");
    // Green up arrow, PULSE yellow down arrow: an offer goes out, a need comes back.
    expect(APP).toMatch(/barter-swap[\s\S]{0,400}stroke="#22C55E"/);
    expect(APP).toMatch(/barter-swap[\s\S]{0,900}stroke="#FFC400"/);
    expect(CSS).toMatch(/\.barter-swap \{[^}]*border-radius: 50%/);
  });

  it("lets the author add a missing need instead of reposting", () => {
    expect(APP).toContain("data-addneed=");
    expect(APP).toContain("Add what you need");
    expect(APP).toMatch(/api\('\/community\/posts\/' \+ p\.id, \{ method: 'PUT', body: \{ wantText: v\.trim\(\) \} \}\)/);
  });

  it("styles the row as a distinct block, not loose caption text", () => {
    expect(CSS).toMatch(/\.barter-need \{[^}]*padding:/);
    expect(CSS).toMatch(/\.barter-need \{[^}]*border-radius:/);
    expect(CSS).toContain(".barter-need-label");
    expect(CSS).toContain(".barter-trade-row");
    expect(CSS).toContain(".barter-need-add");
  });
});

describe("barter need when posting", () => {
  it("marks the field as required in the composer", () => {
    expect(FEED).toContain("What you need in return *");
  });

  it("blocks a barter post with no need before it leaves the browser", () => {
    expect(FEED).toContain("Say what you need in return.");
    expect(FEED).toMatch(/currentKind === 'BARTER' && !\$\('pWantText'\)\.value\.trim\(\)/);
  });

  it("rejects a barter post with no need on the server too", () => {
    expect(ROUTES).toContain("Barter posts need what you want in return.");
    expect(ROUTES).toMatch(/k === "BARTER" && !\(wantText && String\(wantText\)\.trim\(\)\)/);
  });

  it("lets the author set the need on their own barter post", () => {
    expect(ROUTES).toContain("Only barter posts can have a want");
    expect(ROUTES).toMatch(/patch\.wantText = want\.slice\(0, 200\)/);
  });
});
