import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "..", "..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("automatic logoff regression", () => {
  it("refresh rotation keeps a short grace window instead of instant delete", () => {
    const auth = read("src/lib/auth.ts");
    expect(auth).toContain("graceUntil");
    expect(auth).toContain("2 * 60 * 1000");
    expect(auth).not.toContain(
      ".delete(refreshTokensTable)\n    .where(eq(refreshTokensTable.id, stored.id))",
    );
  });

  it("feed-app only clears the session on a definitive refresh failure", () => {
    const feed = read("public/assets/feed-app.js");
    expect(feed).toContain("definitive: res.status === 400 || res.status === 401");
    expect(feed).toContain("if (err && err.definitive) clearSession()");
    expect(feed).toContain("latestRefresh !== rf");
    expect(feed).toContain("setTimeout(resolve, 900)");
    expect(feed).not.toContain("}).catch(function () {\n        clearSession();");
  });

  it("main.js only clears the session on a definitive refresh failure", () => {
    const main = read("public/js/main.js");
    expect(main).toContain("definitive: r2.status === 400 || r2.status === 401");
    expect(main).toContain("clearSessionMainIfDefinitive");
    expect(main).toContain("latestRefresh !== rf");
    expect(main).toContain("setTimeout(resolve, 900)");
  });

  it("se-auth retries transient failures and never clears storage", () => {
    const se = read("public/js/se-auth.js");
    expect(se).toContain("latest !== rt");
    expect(se).toContain("setTimeout(resolve, 900)");
    expect(se).not.toContain("removeItem");
  });

  it("cache versions bumped so browsers load the fixed scripts", () => {
    expect(read("public/feed.html")).toContain("feed-app\.js\?v=80");
    expect(read("public/rate-calculator.html")).toContain("main.js?v=5");
    expect(read("public/gritscore/index.html")).toContain("se-auth.js?v=3");
  });
});
