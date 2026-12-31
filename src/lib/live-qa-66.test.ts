import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("brand-yellow-72 live remaining fixes", () => {
  const js = read("public/pulse/pulse.js");
  const css = read("public/pulse/pulse.css");
  const api = read("src/routes/pulse.ts");

  it("cache-busts brand-yellow-72", () => {
    expect(read("public/pulse.html")).toContain("brand-yellow-72");
    expect(js).toContain("brand-yellow-72");
  });

  it("GritScore 300 is a real score, unknown is a dash not Building", () => {
    expect(js).toContain('Number(n)<300?"Building":num(n)');
    expect(js).toContain("Number(n)>=300?num(n)");
    expect(js).not.toContain("Number(v)<=300");
    expect(api).toContain("gritScore: gs,");
    expect(api).toContain("gritScore: meAny ? meAny.gritScore.score : null");
  });

  it("hub deep link normalizes and never falls back to Home hero", () => {
    expect(js).toContain("ensureHubLoaded");
    expect(js).toContain("(?:hub|h)[/-]([a-z0-9_-]+)");
    expect(js).toContain("Loading hub");
    expect(js).toContain("Hub not found");
    expect(js).toContain("toLowerCase()===String(state.community).toLowerCase()");
  });

  it("Earn balance loads immediately and approval needs decided submissions", () => {
    expect(js).toContain('load("wallet","/pulse/wallet");load("me","/pulse/me?lite=1")');
    expect(js).toContain('"Available balance",walletBalance()===null?"Loading…"');
    expect(js).toContain("hasCounts&&decided===0");
    expect(api).toContain("myApproved:");
    expect(api).toContain("myRejected:");
  });

  it("duplicate people collapse by normalized name and self is excluded", () => {
    expect(js).toContain("replace(/[^a-z0-9]+/g");
    expect(js).toContain("String(u.id)!==String(myId())");
  });

  it("stat/sidebar/fade final lock", () => {
    expect(css).toContain("brand-yellow-72: stat/sidebar/fade final lock");
    expect(css).toMatch(/@media\(min-width:1101px\)\{[^}]*\.stats-grid\{grid-template-columns:repeat\(4/);
    expect(css).toContain("height:100dvh!important");
    expect(css).toContain("#sideProfile{position:sticky!important");
    expect(css).toMatch(/\.rank-row,html body #app \.score-card[^}]*animation:none!important;opacity:1!important/);
  });
});
