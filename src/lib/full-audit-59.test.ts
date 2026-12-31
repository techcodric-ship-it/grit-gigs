import { describe, it, expect } from "vitest";
import fs from "node:fs";
const read = (f: string) => fs.readFileSync(f, "utf8");
describe("full audit brand-yellow-68", () => {
  const pulse = read("src/routes/pulse.ts");
  const js = read("public/pulse/pulse.js");
  const css = read("public/pulse/pulse.css");
  it("blocks self-review and team self-accept", () => {
    expect(pulse).toContain("You cannot review your own submission");
    expect(pulse).toContain("Business team members cannot accept");
  });
  it("evidence files cannot be arbitrary https (SSRF)", async () => {
    process.env.JWT_SECRET ??= "test-secret-at-least-32-characters-long";
    process.env.DATABASE_URL ??= "postgres://u:p@127.0.0.1:5432/x";
    const m = await import("../routes/pulse");
    expect(m.evidenceFileAllowed("https://evil.example/storage/v1/object/public/uploads/pulse/x")).toBe(false);
    expect(m.csvEscape("=2+2")).toBe("'=2+2");
  });
  it("feed sort aliases and analytics mobile grid", () => {
    expect(pulse).toContain('sortRaw === "hot"');
    expect(js).toContain("analytics-grid");
    expect(css).toContain(".analytics-grid{grid-template-columns:repeat(2,minmax(0,1fr))");
  });
  it("secret files removed from repo tree", () => {
    expect(fs.existsSync("deploy/grit-survey.js")).toBe(false);
    expect(fs.existsSync("summary.md")).toBe(false);
  });
});
