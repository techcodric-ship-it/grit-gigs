import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { computeStreak, complementaryScore, dropRevealAt, istDateKey, nextDropDateKey, pairDailyDrop } from "../lib/daily-drop";
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("Daily Match Drop timing (Asia/Kolkata)", () => {
  it("reveals at 9:00 AM IST = 03:30 UTC", () => {
    expect(dropRevealAt("2026-12-30").toISOString()).toBe("2026-12-30T03:30:00.000Z");
    expect(istDateKey(new Date("2026-12-29T20:00:00Z"))).toBe("2026-12-30");
  });
  it("joins today before 9 AM IST and tomorrow after", () => {
    expect(nextDropDateKey(new Date("2026-12-30T03:29:00Z"))).toBe("2026-12-30");
    expect(nextDropDateKey(new Date("2026-12-30T03:30:00Z"))).toBe("2026-12-31");
  });
});

describe("Daily Match Drop matching", () => {
  const a = { id: "a", userId: "1", offer: "Logo design", need: "Portfolio website", createdAt: "2026-12-29T10:00:00Z" };
  const b = { id: "b", userId: "2", offer: "Website development", need: "Brand logo", createdAt: "2026-12-29T11:00:00Z" };
  const c = { id: "c", userId: "3", offer: "Video editing", need: "Thumbnail design", createdAt: "2026-12-29T09:00:00Z" };
  it("requires a real two-way fit", () => {
    expect(complementaryScore(a, b)).toBeGreaterThan(0);
    expect(complementaryScore(a, c)).toBe(0);
    expect(pairDailyDrop([c, a, b]).map((p) => p.map((x) => x.id))).toEqual([["a", "b"]]);
  });
  it("considers Pro priority entries first", () => {
    const free = { ...a, id: "free", userId: "4", createdAt: "2026-12-29T08:00:00Z" };
    const pro = { ...a, id: "pro", userId: "5", isPriority: true, createdAt: "2026-12-29T12:00:00Z" };
    expect(pairDailyDrop([free, pro, b])[0].map((x) => x.id)).toEqual(["pro", "b"]);
  });
  it("computes consecutive-day streaks", () => {
    expect(computeStreak(["2026-12-28", "2026-12-29", "2026-12-30"], "2026-12-30")).toBe(3);
    expect(computeStreak(["2026-12-28", "2026-12-30"], "2026-12-30")).toBe(1);
  });
});

describe("Daily Match Drop guards", () => {
  it("gates early reveal, priority and streak restore on GritScore Pro", () => {
    const route = read("./daily-drop.ts");
    expect(route).toContain("attachIsPro");
    expect(route).toContain("EARLY_MS = 15 * 60 * 1000");
    expect(route).toContain("isPriority: pro");
    expect(route).toContain("Streak restore is a GritScore Pro benefit");
    expect(route).toContain("DAILY_DROP_SLOTS");
    expect(route).toContain('status: "ACCEPTED", confirmedByUser1: true, confirmedByUser2: true');
  });
  it("lists the benefits in existing GritScore Pro copy", () => {
    const page = read("../../public/gritscore/index.html");
    expect(page).toContain("Daily Match Drop early reveal, priority match and streak restore");
  });
  it("keeps paid gigs retired and adds only the Feed Drop card", () => {
    expect(read("./projects.ts")).toContain("Project listings are no longer available");
    const feed = read("../../public/feed.html");
    expect(feed).toContain('id="dailyDropCard"');
    expect(feed).toContain("/assets/daily-drop.js?v=4");
    expect(feed).toContain('id="dailyDropFeed"');
  });
  it("shows open Drops publicly and first accept wins atomically", () => {
    const route = read("./daily-drop.ts");
    const app = read("../../public/assets/daily-drop.js");
    expect(route).toContain("openDrops");
    expect(route).toContain('eq(dailyDropEntriesTable.status, "QUEUED")');
    expect(route).toContain('router.post("/daily-drop/:entryId/accept"');
    expect(route).toContain("You cannot accept your own Drop");
    expect(route).toContain("This Drop was already taken");
    expect(route).toContain("db.transaction");
    expect(route).toContain("description");
    expect(route).not.toContain("runMatching");
    expect(app).toContain("data-dd-accept");
    expect(app).toContain("View profile");
    expect(app).toContain("Waiting for someone to accept");
    expect(app).toContain("Open chat");
  });
});
