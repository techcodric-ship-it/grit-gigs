import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const css = readFileSync("public/pulse/pulse.css", "utf8");
const html = readFileSync("public/pulse.html", "utf8");
const js = readFileSync("public/pulse/pulse.js", "utf8");
const layer = css.slice(css.indexOf("brand-lime-104: leaderboard avatars"));
const leaderboardRow = js.slice(
  js.indexOf("function leaderboardRowHtml"),
  js.indexOf("function viewLeaderboard"),
);
const rightRail = js.slice(
  js.indexOf("function renderRight"),
  js.indexOf("function renderChrome"),
);

describe("brand-lime-104 leaderboard avatar circle", () => {
  it("cache-busts brand-lime-104", () => {
    expect(html).toContain("brand-lime-104");
    expect(html).not.toContain("brand-lime-82");
  });

  it("removes the black top-3 badge from leaderboard avatars", () => {
    expect(js).not.toContain("rank-avatar-badge");
    expect(css).not.toContain(".rank-avatar-badge");
    expect(leaderboardRow).toContain('class="rank-avatar"');
    expect(layer).toContain(".leaderboard-list .rank-avatar::after");
    expect(layer).toContain("#rightRail .rail-rank-avatar::after");
    expect(layer).toContain("content:none!important;display:none!important");
  });

  it("keeps presence dots in Messages only", () => {
    expect(leaderboardRow).not.toContain("presenceDot");
    expect(rightRail).not.toContain("presenceDot");
    expect(js.match(/presenceDot\(/g)).toHaveLength(3);
    expect(js).toContain("${presenceDot(m)}");
    expect(js).toContain("${presenceDot(other)}");
    expect(layer).toContain(".leaderboard-list .msg-online-dot");
    expect(layer).toContain("#rightRail .msg-offline-dot");
  });
});
