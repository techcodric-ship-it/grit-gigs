import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync("public/pulse.html", "utf8");
const js = readFileSync("public/pulse/pulse.js", "utf8");
const routes = readFileSync("src/routes/pulse.ts", "utf8");

describe("brand-lime-103 edit profile shows existing photo", () => {
  it("cache-busts brand-lime-103", () => {
    expect(html).toContain("brand-lime-103");
    expect(html).not.toContain("brand-lime-92");
  });

  it("settings avatar falls back to profile_photo from /pulse/me", () => {
    expect(js).toContain(
      "u.avatar_url||u.profile_photo||u.profilePhoto||u.avatar||identityUser()?.avatar_url",
    );
    expect(js).not.toContain('trim(),u.avatar_url,"lg")');
  });

  it("/pulse/me aliases profile_photo as avatar_url and avatar", () => {
    expect(routes).toContain(
      "profile_photo,profile_photo AS avatar_url,profile_photo AS avatar",
    );
  });

  it("avatar upload updates me + meFull caches with returned url", () => {
    expect(js).toContain("d?.url||d?.avatar_url||d?.avatar||d?.profile_photo");
    expect(js).toContain("state.cache.meFull.user.profile_photo=photoUrl");
    expect(js).toContain('invalidate("me");invalidate("meFull")');
    expect(routes).toContain(
      "RETURNING id,profile_photo AS avatar,profile_photo AS avatar_url,profile_photo",
    );
  });
});
