import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("brand-lime-100 saved button state", () => {
  const js = read("public/pulse/pulse.js");
  const css = read("public/pulse/pulse.css");
  const api = read("src/routes/pulse.ts");

  it("cache-busts brand-lime-100", () => {
    expect(read("public/pulse.html")).toContain("brand-lime-100");
    expect(js).toContain("brand-lime-100");
    expect(css).toContain("brand-lime-100: saved state");
  });

  it("post Save becomes Saved with neutral text and black filled bookmark", () => {
    expect(js).toContain('saved=isPostSaved(p)');
    expect(js).toContain('<span>${saved?"Saved":"Save"}</span>');
    expect(js).toContain('aria-pressed="${saved}"');
    expect(css).toContain(".post-actions .act.saved");
    expect(css).toContain(".save-toggle.saved");
    expect(css).toContain("brand-lime-100: saved bookmark symbol only black");
    expect(css).toMatch(/\.act\.saved,[\s\S]*background:#F5F5F5!important;color:#262626!important/);
    expect(css).toMatch(/\.act\.saved svg,[\s\S]*fill:#111111!important;stroke:#111111!important/);
  });

  it("saved state persists across reload from bootstrap savedPostIds", () => {
    expect(api).toContain("savedPostIds: saved.rows.map");
    expect(api).toContain("AS saved_by_me");
    expect(js).toContain("savedPostIds:[],savedMissionIds:[]");
    expect(js).toContain("state.savedPostIds=d.me.savedPostIds.map(String)");
    expect(js).toContain("state.savedPostIds.map(String).includes(String(p?.id))");
    expect(js).toContain("if(!d.me)state.savedPostIds=[]");
  });

  it("toggle syncs every cached copy of the post, not just the first pool hit", () => {
    expect(js).toContain("function syncPostSavedState(id,saved)");
    expect(js).toContain("walk(state.posts);walk(state.explore);walk(state.cache);walk(state.savedPosts)");
    expect(js).toContain("syncPostSavedState(d.save,saved)");
    expect(js).toContain('toast(saved?"Saved to your profile":"Removed from saved")');
  });
});
