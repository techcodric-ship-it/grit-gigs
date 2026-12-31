import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { normalizePublicUrl } from "./public-url";

const js = readFileSync("public/pulse/pulse.js", "utf8");
const html = readFileSync("public/pulse.html", "utf8");

describe("brand-yellow-75 public link normalization", () => {
  it("cache-busts brand-yellow-75", () => {
    expect(html).toContain("brand-yellow-75");
    expect(js).toContain("brand-yellow-75");
  });

  it("accepts bare, www, http and https links on any TLD, normalized to https", () => {
    expect(normalizePublicUrl("example.in")).toBe("https://example.in/");
    expect(normalizePublicUrl("www.example.com/product")).toBe("https://www.example.com/product");
    expect(normalizePublicUrl("http://shop.example.co.in/item?id=3")).toBe("https://shop.example.co.in/item?id=3");
    expect(normalizePublicUrl("https://sub.example.dev/path#top")).toBe("https://sub.example.dev/path#top");
    expect(normalizePublicUrl("//example.museum/x")).toBe("https://example.museum/x");
    expect(normalizePublicUrl("  EXAMPLE.IN/Path  ")).toBe("https://example.in/Path");
    expect(normalizePublicUrl("example.com.")).toBe("https://example.com/");
    expect(normalizePublicUrl("http://example.com:80/a")).toBe("https://example.com/a");
  });

  it("rejects unsafe or non-public links (SSRF guard)", () => {
    for (const bad of [
      "", "example", "http://localhost/admin", "localhost:3000", "127.0.0.1",
      "http://127.0.0.1/admin", "http://10.0.0.5/", "http://192.168.1.1/",
      "http://[::1]/", "http://metadata.google.internal/", "foo.local",
      "foo.internal", "javascript:alert(1)", "data:text/html,hi", "ftp://example.com/x",
      "mailto:a@example.com", "https://user:pass@example.com/", "example.com:8080/x",
      "exa mple.com", "example..com", "-example.com", "example.c", "example.123",
    ]) expect(normalizePublicUrl(bad), bad).toBeNull();
  });

  it("campaign, app, evidence and field links all normalize", async () => {
    process.env.DATABASE_URL ||= "postgres://test:test@localhost:5432/test";
    process.env.JWT_SECRET ||= "test-only-secret-for-unit-tests-0123456789";
    const pulse = await import("../routes/pulse");
    expect(pulse.normalizeCampaignConfig("Online", { websiteUrl: "www.shop.example.in/p", checkItems: "Price" }).config)
      .toMatchObject({ websiteUrl: "https://www.shop.example.in/p" });
    expect(pulse.normalizeCampaignConfig("App Testing", { appName: "App", appLink: "http://play.example.com/x", testSteps: "Sign up" }).config)
      .toMatchObject({ appLink: "https://play.example.com/x" });
    expect(pulse.validateSubmissionEvidence("Online", {}, { summary: "Checked the price today", link: "example.in/result" }, []).evidence)
      .toMatchObject({ link: "https://example.in/result" });
    expect(pulse.validateSubmissionEvidence("Online", {}, { summary: "Checked the price today", link: "http://127.0.0.1/x" }, []).error)
      .toMatch(/valid link/);
    const field = pulse.validateSubmissionEvidence("Field (On-site)", {}, {
      summary: "Visited and checked", visitedPlace: "Shop", link: "javascript:alert(1)",
    }, ["/uploads/pulse/photo.jpg"]);
    expect(field.error).toMatch(/valid link/);
  });

  it("frontend accepts the same forms and never demands https", () => {
    expect(js).toContain("function normalizePublicLink");
    expect(js).not.toContain("must start with https://");
    expect(js).not.toContain("Only https evidence links");
    expect(js).not.toContain('type="url"');
    expect(js).toContain("example.in/result");
  });
});
