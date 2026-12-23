import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Regression guards for the 2026-12-23 backend audit fixes. Source-level,
// matching the rest of this suite (no route harness); each assertion pins a
// check that would be easy to drop by accident and expensive to lose.

const ROOT = resolve(__dirname, "..", "..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("auth token purpose separation", () => {
  const auth = read("src/routes/auth.ts");

  it("mints purpose-prefixed tokens for signup/reset/verify", () => {
    expect(auth).toContain('purposeToken("signup")');
    expect(auth).toContain('purposeToken("reset")');
    expect(auth).toContain('purposeToken("verify")');
  });

  it("requires the matching purpose at redemption", () => {
    expect(auth).toContain('hasPurpose(signupToken, "signup")');
    expect(auth).toContain('hasPurpose(token, "reset")');
    expect(auth).toContain('hasPurpose(token, "verify")');
  });

  it("rate-limits OTP verification and forgot-password", () => {
    expect(auth).toContain('"/auth/verify-signup", verifyOtpLimiter');
    expect(auth).toContain('"/auth/forgot-password", forgotLimiter');
  });
});

describe("token type separation", () => {
  it("user access tokens must carry type access", () => {
    expect(read("src/lib/auth.ts")).toContain('decoded.type !== "access"');
  });

  it("admin login is rate-limited and mints type admin", () => {
    const admin = read("src/routes/admin.ts");
    expect(admin).toContain('"/admin/login", adminLoginLimiter');
    expect(admin).toContain('type: "admin"');
  });

  it("admin user payloads strip passwordHash", () => {
    const admin = read("src/routes/admin.ts");
    expect(admin).toContain("stripHash(u)");
    expect(admin).toContain("stripHash(user)");
    expect(admin).not.toContain("...u, ggId");
  });
});

describe("messages party checks", () => {
  const messages = read("src/routes/messages.ts");

  it("mark-read requires being a party/participant", () => {
    const start = messages.indexOf('"/messages/conversations/:conversationId/read"');
    const block = messages.slice(start, start + 1600);
    expect(block).toContain("conv.user1Id !== req.user!.id");
    expect(block).toContain("conversationParticipantsTable");
  });

  it("work-context chats require both parties to match the context", () => {
    expect(messages).toContain("pair(ordersTable.buyerId, ordersTable.sellerId)");
    expect(messages).toContain("eq(barterMatchesTable.user2Id, otherId)");
  });
});

describe("money transition claims", () => {
  it("project delete claims cancel before refunding escrow, never on COMPLETED", () => {
    const projects = read("src/routes/projects.ts");
    expect(projects).toContain("NOT IN ('CANCELLED', 'COMPLETED')");
    expect(projects).toContain("escrow_amount = 0, escrow_held_at = NULL");
  });

  it("quota verify derives the bundle from the stored amount", () => {
    const community = read("src/routes/community.ts");
    expect(community).toContain("planForAmount(Number(txn.amount))");
    expect(community).not.toContain("const plan = QUOTA_PLANS[bundleId as QuotaPlanId];\n    // Claim");
  });

  it("barter completion/revision transitions are status-guarded", () => {
    const matchComplete = read("src/routes/match-complete.ts");
    expect(matchComplete).toContain('inArray(barterMatchesTable.status, ["IN_PROGRESS", "DELIVERED"])');
  });
});

describe("uploads and webhook", () => {
  it("/uploads is sandboxed against stored XSS", () => {
    const app = read("src/app.ts");
    expect(app).toContain(`"Content-Security-Policy", "default-src 'none'; sandbox"`);
    expect(app).toContain('"X-Content-Type-Options", "nosniff"');
  });

  it("webhook verifies the raw signed bytes, constant-time", () => {
    expect(read("src/routes/payments.ts")).toContain("rawBody");
    expect(read("src/lib/razorpay.ts")).toContain("timingSafeEqual");
  });

  it("socket focus/typing require room membership", () => {
    const socket = read("src/lib/socket.ts");
    expect(socket).toContain("socket.rooms.has(`conv:${conversationId}`)");
    expect(socket).toContain("socket.rooms.has(`focus:${roomId}`)");
  });
});
