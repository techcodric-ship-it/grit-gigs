import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const css = readFileSync("public/pulse/pulse.css", "utf8");
const js = readFileSync("public/pulse/pulse.js", "utf8");
const html = readFileSync("public/pulse.html", "utf8");
const layer = css.slice(css.indexOf("brand-lime-100: leaderboard gold"));

describe("brand-lime-100 leaderboard medals", () => {
  it("cache-busts brand-lime-100", () => {
    expect(html).toContain("brand-lime-100");
    expect(html).not.toContain("brand-lime-80");
  });

  it("rail ranks show trophy + number with medal class", () => {
    expect(js).toContain('rail-rank-num rail-rank-${r<=3?r:"plain"}');
    expect(js).toContain('${r<=3?icon("trophy"):""}<strong>${r}</strong>');
    expect(js).toContain('rank-medal rank-medal-${rank<=3?rank:"plain"}');
  });

  it("rank 1 gold, rank 2 silver, rank 3 bronze in rail and full rows", () => {
    expect(layer).toContain(".rank-medal-1{background:linear-gradient(145deg,#FFE873,#F5C518");
    expect(layer).toContain(".rank-medal-2{background:linear-gradient(145deg,#FFFFFF,#DDE3EA");
    expect(layer).toContain(".rank-medal-3{background:linear-gradient(145deg,#F2C49B,#CD7F32");
    expect(layer).toContain("#rightRail .rail-rank-1{background:linear-gradient(145deg,#FFE873,#F5C518");
    expect(layer).toContain("#rightRail .rail-rank-2{background:linear-gradient(145deg,#FFFFFF,#DDE3EA");
    expect(layer).toContain("#rightRail .rail-rank-3{background:linear-gradient(145deg,#F2C49B,#CD7F32");
  });

  it("trophy stroke stays visible on every medal", () => {
    expect(layer).toContain("stroke:currentColor!important;fill:none!important");
    expect(layer).toContain("#rightRail .rail-rank-num svg{width:15px;height:15px;stroke:currentColor");
  });
});
