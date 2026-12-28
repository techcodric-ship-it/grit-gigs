import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import crypto from "node:crypto";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-for-security-hardening";
process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://test:test@localhost:5432/test";

const ROOT = resolve(__dirname, "..", "..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("CORS allowlist", () => {
  it("allows own origins + localhost, blocks others, no-Origin passes", async () => {
    const { isAllowedCorsOrigin, allowedCorsOrigins } = await import("./cors-origins");
    expect(isAllowedCorsOrigin("https://www.gritandgigs.in", {})).toBe(true);
    expect(isAllowedCorsOrigin("https://gritandgigs.in", {})).toBe(true);
    expect(isAllowedCorsOrigin("http://localhost:5173", {})).toBe(true);
    expect(isAllowedCorsOrigin("https://evil.example.com", {})).toBe(false);
    expect(isAllowedCorsOrigin(undefined, {})).toBe(true);
    // CORS_ORIGIN extends, never replaces the own-origin defaults.
    const env = { CORS_ORIGIN: "https://partner.example.com/" } as NodeJS.ProcessEnv;
    expect(isAllowedCorsOrigin("https://partner.example.com", env)).toBe(true);
    expect(isAllowedCorsOrigin("https://www.gritandgigs.in", env)).toBe(true);
    expect(allowedCorsOrigins({})).not.toContain("*");
  });

  it("app and socket use the allowlist, not reflect-any-origin", () => {
    expect(read("src/app.ts")).toContain("origin: corsOriginOption()");
    expect(read("src/lib/socket.ts")).toContain("origin: corsOriginOption()");
    expect(read("src/app.ts")).not.toContain('split(",") : true');
    expect(read("src/lib/socket.ts")).not.toContain('split(",") : true');
  });
});

describe("refresh token hashing", () => {
  let hashRefreshToken: (t: string) => string;
  beforeAll(async () => {
    ({ hashRefreshToken } = await import("./auth"));
  });

  it("hash is sha256 hex, deterministic, never the raw token", () => {
    const raw = "some-refresh-token-value";
    const hash = hashRefreshToken(raw);
    expect(hash).toBe(crypto.createHash("sha256").update(raw).digest("hex"));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toBe(raw);
    expect(hashRefreshToken(raw)).toBe(hash);
  });

  it("creation stores the hash; rotation accepts legacy plaintext once", () => {
    const auth = read("src/lib/auth.ts");
    expect(auth).toContain("token: hashRefreshToken(token)");
    expect(auth).toContain("inArray(refreshTokensTable.token, [hashRefreshToken(oldToken), oldToken])");
    // Logout deletes by hash (and legacy plaintext) via the helper.
    expect(read("src/routes/auth.ts")).toContain("await deleteRefreshToken(refreshToken)");
  });
});

describe("orphan gritscore files fail closed", () => {
  it("only DB-known card photos fall through to public serving", () => {
    const guard = read("src/lib/sensitive-file-routes.ts");
    expect(guard).toContain("eq(gritscoreScansTable.photoUrl, stored)");
    expect(guard).toContain("fails closed");
    // The old unconditional fall-through for unattached files is gone.
    expect(guard).not.toContain("card photo or other public gritscore upload");
  });
});

describe("err.message does not leak to clients", () => {
  it("500 responses use generic messages outside messages.ts", () => {
    expect(read("src/routes/users.ts")).not.toContain(
      "res.status(500).json({ success: false, message: msg })",
    );
    expect(read("src/routes/auth.ts")).not.toContain("message: error.message");
    expect(read("src/routes/credits.ts")).not.toContain("message: e.message");
    expect(read("src/lib/razorpay.ts")).not.toContain("error: err.message");
    expect(read("src/routes/kyc.ts")).not.toContain("Upload error: ${err.message}");
  });
});

describe("legacy supabase sensitive migration script", () => {
  it("is dry-run by default and needs service-role env, no baked credentials", () => {
    const script = read("scripts/migrate-sensitive-from-supabase.mjs");
    expect(script).toContain('process.argv.includes("--apply")');
    expect(script).toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(script).toContain("kyc_documents");
    expect(script).toContain("proof_file_url");
    expect(script).not.toMatch(/eyJ[A-Za-z0-9_-]{20,}/); // no JWT-looking secret in code
  });
});

describe("public community feed privacy", () => {
  it("feed serializer never selects or returns author email", () => {
    const community = read("src/routes/community.ts");
    const renderPosts = community.slice(
      community.indexOf("async function renderPosts"),
      community.indexOf("/**\n * Turns one raw search-log term"),
    );
    expect(renderPosts).not.toContain("email: usersTable.email");
    expect(renderPosts).not.toContain("email: string | null");
    expect(renderPosts).not.toContain("email: null");
    // Needed public UI fields stay.
    expect(renderPosts).toContain("firstName: usersTable.firstName");
    expect(renderPosts).toContain("profilePhoto: usersTable.profilePhoto");
    expect(renderPosts).toContain("kycVerified: usersTable.kycVerified");
  });

  it("public profile endpoint never selects or returns user email", () => {
    const community = read("src/routes/community.ts");
    const profile = community.slice(
      community.indexOf('router.get("/community/users/:id"'),
      community.indexOf('router.get("/community/me/liked-posts"'),
    );
    expect(profile).not.toContain("email: usersTable.email");
    // Needed public UI fields stay.
    expect(profile).toContain("firstName: usersTable.firstName");
    expect(profile).toContain("profilePhoto: usersTable.profilePhoto");
    expect(profile).toContain("kycVerified: usersTable.kycVerified");
  });
});
