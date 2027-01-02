import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync("public/pulse.html", "utf8");
const js = readFileSync("public/pulse/pulse.js", "utf8");
const routes = readFileSync("src/routes/pulse.ts", "utf8");

describe("brand-lime-116 home feed refresh keeps posts", () => {
  it("cache-busts brand-lime-116", () => {
    expect(html).toContain("pulse.js?v=brand-lime-116");
    expect(html).toContain("pulse.css?v=brand-lime-116");
  });

  it("feed loader reads the posts array from the API wrapper", () => {
    // GET /pulse/posts answers { posts, hasMore, nextCursor }.
    expect(routes).toContain("ok(res, { posts: page, hasMore,");
    // Reading the wrapper itself as a list returned [] and wiped the
    // bootstrap posts, so refresh sometimes showed "No posts yet".
    expect(js).toContain("const rows=asList(d?.posts||d);");
    expect(js).not.toContain("const rows=asList(d);");
  });
});
