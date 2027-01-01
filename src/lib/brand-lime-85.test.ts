import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const html = readFileSync("public/pulse.html", "utf8");
const js = readFileSync("public/pulse/pulse.js", "utf8");
const admin = readFileSync("public/admin.html", "utf8");
const feedApp = readFileSync("public/assets/feed-app.js", "utf8");
const mainJs = readFileSync("public/js/main.js", "utf8");
describe("brand-lime-100 number input wheel guard", () => {
  it("cache-busts brand-lime-100", () => {
    expect(html).toContain("brand-lime-100");
    expect(html).not.toContain("brand-lime-84");
  });
  it("wheel over a focused number input blurs instead of changing the amount", () => {
    for (const src of [js, admin, feedApp, mainJs]) {
      expect(src).toContain("brand-lime-100): mouse wheel");
      expect(src).toContain('t.type==="number"&&document.activeElement===t)t.blur()');
      expect(src).toContain('{passive:true,capture:true}');
    }
  });
  it("comment composer shows the user's photo/initial, never the PULSE P", () => {
    expect(js).toContain("function myAvatar");
    expect(js).toContain('if(!signedIn())return avatar("PULSE",null,cls)');
    expect(js).toContain("u.avatar_url||u.profile_photo||u.profilePhoto||u.avatar");
    expect(js).not.toContain('avatar("PULSE",null,"sm")');
    expect((js.match(/myAvatar\("sm"\)/g) || []).length).toBeGreaterThanOrEqual(4);
  });
  it("campaign reward field is covered by the global guard", () => {
    expect(js).toContain('name="reward" type="number"');
    expect(js.indexOf("brand-lime-100): mouse wheel")).toBeLessThan(js.indexOf('name="reward"'));
  });
});
