import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-for-sensitive-files-0123456789";

const ROOT = resolve(__dirname, "..", "..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

let mod: typeof import("./sensitive-files");
beforeAll(async () => {
  mod = await import("./sensitive-files");
});

describe("sensitive stored URL detection", () => {
  it("flags kyc/resumes/gritscore local and supabase URLs", () => {
    expect(mod.sensitiveKindOf("/uploads/kyc/kyc-abc.pdf")).toBe("kyc");
    expect(mod.sensitiveKindOf("/uploads/resumes/123-cv.pdf")).toBe("resumes");
    expect(mod.sensitiveKindOf("/uploads/gritscore/123-proof.png")).toBe("gritscore");
    expect(
      mod.sensitiveKindOf("https://x.supabase.co/storage/v1/object/public/uploads/kyc/1-a.pdf"),
    ).toBe("kyc");
  });

  it("leaves public uploads and external links alone", () => {
    expect(mod.sensitiveKindOf("/uploads/profiles/a.png")).toBeNull();
    expect(mod.sensitiveKindOf("/uploads/community/a.png")).toBeNull();
    expect(mod.sensitiveKindOf("https://example.com/my-resume.pdf")).toBeNull();
    expect(mod.signedSensitiveUrl("https://example.com/my-resume.pdf")).toBe(
      "https://example.com/my-resume.pdf",
    );
    expect(mod.signedSensitiveUrl(null)).toBeNull();
  });
});

describe("signed sensitive URLs", () => {
  it("signs and verifies round-trip, never exposing the raw path", () => {
    const url = mod.signedSensitiveUrl("/uploads/kyc/kyc-secret.pdf")!;
    expect(url.startsWith("/api/files/view?t=")).toBe(true);
    expect(url).not.toContain("kyc-secret");
    const token = url.split("t=")[1];
    expect(mod.verifySensitiveToken(token)).toBe("/uploads/kyc/kyc-secret.pdf");
  });

  it("rejects tampered and expired tokens", () => {
    const url = mod.signedSensitiveUrl("/uploads/resumes/cv.pdf")!;
    const token = url.split("t=")[1];
    expect(mod.verifySensitiveToken(token.slice(0, -2) + "xx")).toBeNull();
    const expired = mod.signedSensitiveUrl("/uploads/resumes/cv.pdf", -10)!;
    expect(mod.verifySensitiveToken(expired.split("t=")[1])).toBeNull();
    expect(mod.verifySensitiveToken("garbage")).toBeNull();
    expect(mod.verifySensitiveToken(null)).toBeNull();
  });
});

describe("auth enforcement wiring (source guards)", () => {
  it("app mounts the guard before static uploads and the signed route", () => {
    const app = read("src/app.ts");
    expect(app.indexOf("sensitiveUploadsGuard")).toBeLessThan(
      app.indexOf('express.static(path.join(rootDir, "uploads"))'),
    );
    expect(app).toContain('app.get("/api/files/view", signedFileHandler)');
  });

  it("guard checks owner/admin for kyc+resumes and public-card for proof", () => {
    const routes = read("src/lib/sensitive-file-routes.ts");
    expect(routes).toContain("viewer.isAdmin || viewer.userId === doc.userId");
    expect(routes).toContain("viewer.isAdmin || viewer.userId === owner.id");
    expect(routes).toContain("scan.isPublic || viewer.isAdmin || viewer.userId === scan.userId");
    // logged-out gets 401, logged-in other user 403
    expect(routes).toContain("viewer.userId || viewer.isAdmin ? 403 : 401");
    // card photos (no proof item) fall through to public static serving
    expect(routes).toContain("next(); // card photo");
  });

  it("sensitive uploads no longer go to the public Supabase bucket", () => {
    expect(read("src/routes/kyc.ts")).not.toContain("uploadToSupabase");
    const users = read("src/routes/users.ts");
    expect(users).toContain("Resumes are sensitive: local disk only");
    expect(read("src/gritscore/router.ts")).toContain("storeProofFile(file, { sensitive: true })");
  });

  it("API responses hand out signed URLs, not raw sensitive paths", () => {
    expect(read("src/routes/kyc.ts")).toContain('withSignedFile(doc, "fileUrl")');
    expect(read("src/routes/admin.ts")).toContain('withSignedFile(d, "fileUrl")');
    expect(read("src/routes/admin.ts")).toContain('withSignedFile(stripHash(u), "resumeUrl")');
    expect(read("src/routes/users.ts")).toContain("resumeUrl: signedSensitiveUrl(user.resumeUrl)");
    expect(read("src/gritscore/router.ts")).toContain(
      "proofFileUrl: signedSensitiveUrl(item.proofFileUrl)",
    );
  });
});
