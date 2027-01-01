import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const js = readFileSync("public/pulse/pulse.js", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");
const html = readFileSync("public/pulse.html", "utf8");
const routes = readFileSync("src/routes/pulse.ts", "utf8");

describe("brand-lime-105 leaderboard rail rank + profile photo", () => {
  it("cache-busts brand-lime-105", () => {
    expect(html).toContain("brand-lime-105");
    expect(css).toContain("brand-lime-105");
  });

  it("rail reads the profile photo the backend actually sends (avatar)", () => {
    // Backend leaderboard rows carry profile_photo as avatar (+ avatar_url alias).
    expect(routes).toContain("u.profile_photo AS avatar,u.profile_photo AS avatar_url");
    expect(js).toContain("avatar(n,x.avatar_url||x.avatar||x.profile_photo,\"sm\")");
    expect(js).not.toContain('avatar(n,x.avatar_url,"sm")');
    // Full leaderboard row keeps the same fallback chain.
    expect(js).toContain("avatar(name,x.avatar_url||x.avatar||x.profile_photo)");
  });

  it("avatar photo shows, broken photo falls back to the initial", () => {
    expect(js).toContain('class="avatar-initial"');
    expect(js).toContain('onerror="this.remove()"');
    expect(css).toContain("html body .avatar img{position:absolute;inset:0");
  });

  it("rank number is a centred grid circle, row never clips it", () => {
    expect(css).toContain("html body #rightRail .rail-rank{display:grid!important;grid-template-columns:28px 46px minmax(0,1fr) auto");
    expect(css).toContain("html body #rightRail .rail-rank-num{display:grid!important;place-items:center;width:28px;height:28px");
    expect(css).toContain("overflow:visible}");
    expect(js).toContain('class="rail-rank-num rail-rank-${r<=3?r:"plain"}" aria-label="Rank ${r}"');
    expect(js).toContain('class="rail-rank-avatar" data-user="${x.id}"');
  });
});
