import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync("public/pulse.html", "utf8");
const js = readFileSync("public/pulse/pulse.js", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");

describe("brand-lime-104 My Missions + popups redesign", () => {
  it("cache-busts brand-lime-104", () => {
    expect(html).toContain("brand-lime-104");
    expect(html).not.toContain("brand-lime-93");
  });

  it("My Missions cards have thumb, reward, timeline and View details", () => {
    expect(js).toContain("my-missions-page");
    expect(js).toContain("my-mission-thumb");
    expect(js).toContain("my-mission-reward");
    expect(js).toContain("my-mission-timeline");
    expect(js).toContain('data-mission="${m.mission_id||m.id}">View details');
    expect(js).toContain("my-mission-submit");
  });

  it("mission details popup is a designed sheet and opens from My Missions", () => {
    expect(js).toContain("modal-mission-detail");
    expect(js).toContain("md-hero");
    expect(js).toContain("md-facts");
    expect(js).toContain("md-steps");
    expect(js).toContain('k.startsWith("myMissions:")');
  });

  it("submit-proof popup has header, steps and lime submit", () => {
    expect(js).toContain("modal-evidence-submit");
    expect(js).toContain("ev-head");
    expect(js).toContain("ev-steps");
    expect(js).toContain("ev-actions");
    expect(css).toContain(".ev-actions .ev-submit");
  });

  it("no grey blob stats or thick black progress on My Missions", () => {
    expect(css).toContain(".my-missions-stats .stat::before");
    expect(css).toContain("linear-gradient(90deg,#BFFF00,#84CC16)");
    expect(css).toContain(".status-pill.st-in_review");
    expect(css).toContain(".status-pill.st-approved");
  });
});
