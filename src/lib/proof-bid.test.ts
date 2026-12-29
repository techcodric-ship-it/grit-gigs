import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
describe("Paid gigs retired", () => {
  it("keeps project listings and bidding unavailable", () => {
    const s = read("../routes/projects.ts");
    expect(s).toContain("Project listings are no longer available");
    expect(s).toContain("Project bidding is no longer available");
  });
});
