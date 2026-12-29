import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
describe("Daily Match Drop reverted", () => {
  it("is not mounted in feed or routes", () => {
    expect(readFileSync(new URL("../../public/feed.html", import.meta.url), "utf8")).not.toContain("dailyDropCard");
    expect(readFileSync(new URL("./index.ts", import.meta.url), "utf8")).not.toContain("daily-drop");
  });
});
