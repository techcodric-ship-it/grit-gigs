import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync("public/pulse.html", "utf8");
const js = readFileSync("public/pulse/pulse.js", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");
const routes = readFileSync("src/routes/pulse.ts", "utf8");
const migration = readFileSync("migrations/migrate-pulse.sql", "utf8");
const layer = css.slice(css.indexOf("brand-lime-101: hub profile pic"));

describe("brand-lime-101 hub profile pic + banner", () => {
  it("cache-busts brand-lime-101", () => {
    expect(html).toContain("brand-lime-101");
    expect(html).not.toContain("brand-lime-89");
  });

  it("hubs table gains avatar_url and banner_url in DDL and migration", () => {
    for (const src of [routes, migration]) {
      expect(src).toContain("ALTER TABLE pulse_communities ADD COLUMN IF NOT EXISTS avatar_url TEXT");
      expect(src).toContain("ALTER TABLE pulse_communities ADD COLUMN IF NOT EXISTS banner_url TEXT");
    }
  });

  it("create and edit accept only uploaded image urls, null clears", () => {
    expect(routes).toContain("export function isValidHubImageUrl");
    expect(routes).toContain("Hub profile pic must be an uploaded image");
    expect(routes).toContain("Hub banner must be an uploaded image");
    expect(routes).toContain("INSERT INTO pulse_communities (slug,name,title,description,category,city,creator_id,avatar_url,banner_url)");
    expect(routes).toContain("avatar_url=$6,banner_url=$7");
    // edit keeps the saved image when the field is not sent
    expect(routes).toContain("avatarIn !== undefined ? normalizeHubImageUrl(avatarIn) : (c.avatar_url ?? null)");
    expect(routes).toContain("bannerIn !== undefined ? normalizeHubImageUrl(bannerIn) : (c.banner_url ?? null)");
  });

  it("every hub list payload carries pic and banner", () => {
    const selects = routes.match(/c\.avatar_url,c\.banner_url/g) ?? [];
    expect(selects.length).toBeGreaterThanOrEqual(6);
  });

  it("create/edit modal has pic + banner upload with live preview and remove", () => {
    expect(js).toContain('id="hubIdentityPreview"');
    expect(js).toContain('fileDrop("hubAvatar","image/*"');
    expect(js).toContain('fileDrop("hubBanner","image/*"');
    expect(js).toContain("Hub profile pic");
    expect(js).toContain("Remove current profile pic");
    expect(js).toContain("Remove current banner");
    expect(js).toContain("function updateHubIdentityPreview(input)");
    expect(js).toContain("updateHubIdentityPreview(e.target)");
  });

  it("submit uploads images first, then sends avatarUrl/bannerUrl", () => {
    expect(js).toContain('payload.avatarUrl=await uploadFile(avatarFile,"/pulse/uploads?purpose=avatar")');
    expect(js).toContain('payload.bannerUrl=await uploadFile(bannerFile,"/pulse/uploads?purpose=avatar")');
    expect(js).toContain('else if(d.get("removeHubAvatar"))payload.avatarUrl=null');
    expect(js).toContain('else if(d.get("removeHubBanner"))payload.bannerUrl=null');
  });

  it("banner shows on hub page, hub card and trending card; pic rides avatar spots", () => {
    expect(js).toContain('class="hub-banner-img"');
    expect(js).toContain('class="community-card-banner"');
    expect(js).toContain('class="trend-banner-img"');
    expect(js).toContain("banner_url:c.banner_url||null");
    expect(layer).toContain(".hub-banner-img{display:block;width:100%;height:150px;object-fit:cover}");
    expect(layer).toContain(".hub-preview-avatar .avatar.lg{width:64px;height:64px");
    expect(layer).toContain("@media(max-width:640px)");
  });
});
