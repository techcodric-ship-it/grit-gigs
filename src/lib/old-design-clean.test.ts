import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const pub = (p: string) => readFileSync(join(process.cwd(), "public", p), "utf8");

describe("old-design spots stay fixed", () => {
  it("no Instagram blue left in app CSS/pages", () => {
    for (const f of ["assets/feed.css", "profile.html", "notifications.html", "explore.html"]) {
      expect(pub(f)).not.toMatch(/#0095f6|#2563eb|ico-blue/i);
    }
    expect(pub("assets/feed.css")).toContain("--blue: #6C3FE8");
  });

  it("no native confirm/alert/prompt in app flows", () => {
    for (const f of ["assets/feed-app.js", "assets/gritscore.js", "gritscore/index.html", "buy-more.html", "admin.html"]) {
      const s = pub(f).replace(/\/\/.*$/gm, "");
      expect(s, f).not.toMatch(/(^|[^\w.])confirm\s*\(/);
      expect(s, f).not.toMatch(/(^|[^\w.])alert\s*\(/);
      expect(s, f).not.toMatch(/(^|[^\w.])prompt\s*\(/);
    }
    expect(pub("assets/feed-app.js")).toContain("ggConfirm");
    expect(pub("assets/gritscore.js")).toContain("confirmDialog");
    expect(pub("admin.html")).toContain("await ggConfirm");
  });

  it("admin is White + Violet light theme", () => {
    const s = pub("admin.html");
    expect(s).toContain("White + Violet light theme");
    expect(s).toMatch(/\.sb\{background:linear-gradient\(180deg,#fff/);
  });

  it("blog tables scroll on mobile and mockups are noindex", () => {
    expect(pub("css/main.css")).toMatch(/\.page-content table\{display:block;[^}]*overflow-x:auto/);
    for (const f of ["design-preview.html", "design-system.html"]) {
      expect(pub(f)).toContain('content="noindex, nofollow"');
    }
  });

  it("asset versions bumped", () => {
    expect(pub("feed.html")).toMatch(/feed\.css\?v=86/);
    expect(pub("feed.html")).toMatch(/feed-app\.js\?v=69/);
    expect(pub("gritscore/index.html")).toMatch(/gritscore\.css\?v=32/);
    expect(pub("blog.html")).toMatch(/main\.css\?v=5/);
  });
});
