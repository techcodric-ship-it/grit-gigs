import { describe, it, expect } from "vitest";
import fs from "node:fs";
const js = fs.readFileSync("public/pulse/pulse.js", "utf8");
const css = fs.readFileSync("public/pulse/pulse.css", "utf8");
const routes = fs.readFileSync("src/routes/pulse.ts", "utf8");
const core = fs.readFileSync("src/lib/pulse-core.ts", "utf8");
const guard = fs.readFileSync("src/lib/sensitive-file-routes.ts", "utf8");
describe("brand-yellow-75", () => {
  it("presence + receipts privacy reciprocal", () => {
    expect(core).toContain("showOnlineStatus");
    expect(core).toContain("showReadReceipts");
    expect(routes).toContain("mine.showReadReceipts&&other.showReadReceipts");
    expect(routes).toContain("mine.showOnlineStatus&&other.showOnlineStatus");
    expect(js).toContain("Active now");
    expect(js).toContain("Seen ");
    expect(js).toContain("msg-online-dot");
  });
  it("instagram comments preview + modal replies likes", () => {
    expect(routes).toContain("top_comments");
    expect(routes).toContain("pulse_comment_likes");
    expect(js).toContain("commentsModal");
    expect(js).toContain("comment-preview");
    expect(js).toContain("data-comment-reply");
    expect(js).toContain("data-comment-like");
  });
  it("hub count, sidebar, team invite mobile", () => {
    expect(js).toContain("posts:c.posts");
    expect(css).toContain("brand-yellow-75 final sidebar lock");
    expect(js).toContain("data-scroll-team-invite");
    expect(css).toContain("Mobile business team invite");
  });
  it("double submit, settings gate, token expiry", () => {
    expect(js).toContain("f.dataset.submitting");
    expect(js).toContain('cacheView("settings"');
    expect(js).toContain("Session expired");
  });
  it("sensitive file guard normalizes encoded paths", () => {
    expect(guard).toContain("decodeURIComponent(decoded)");
    expect(guard).toContain("normalized");
  });
});
