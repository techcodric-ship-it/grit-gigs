import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Regression guards for the backend bug batch: escrow-on-reject-after-close,
// CSV answers/PII, evidence ownership, auth pre-hijack, email change,
// notifications mark-all, feed cursor, people privacy, business profile
// category/gstin, double-submit/idempotency, approval-rate null.
const ROOT = resolve(__dirname, "..", "..");
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");
const pulse = read("src/routes/pulse.ts");
async function loadPulse() {
  process.env.DATABASE_URL ??= "postgresql://user:password@localhost:5432/test";
  process.env.JWT_SECRET ??= "test-secret-at-least-32-characters-long";
  return import("../routes/pulse");
}

describe("pure helpers", () => {
  it("csvAnswers uses selectedOption, never [object Object], no duplicates", async () => {
    const m = await loadPulse();
    const ev = {
      surveyAnswers: [
        { question: "How often?", selectedOption: "Weekly", optionIndex: 1 },
        { question: "Matters?", selectedOption: "Price", optionIndex: 0 },
      ],
      answers: [
        { question: "How often?", answer: "Weekly" },
        { question: "Matters?", answer: "Price" },
      ],
      selectedOption: "Weekly",
    };
    expect(m.csvAnswers(ev)).toBe("Q1: How often? = Weekly | Q2: Matters? = Price");
    expect(m.csvAnswers({ answers: [{ question: "Shelf price", answer: "Yes" }] }))
      .toBe("Q1: Shelf price = Yes");
    expect(m.csvAnswers({ selectedOption: "Daily" })).toBe("Daily");
    expect(m.csvAnswers({ answers: [{ nested: true }] })).not.toContain("[object Object]");
    expect(m.csvEscape({ selectedOption: "Weekly" })).toBe("Weekly");
  });

  it("approval rate is null when nothing decided", async () => {
    const m = await loadPulse();
    expect(m.pctOrNull(0, 0)).toBeNull();
    expect(m.pctOrNull(3, 1)).toBe(75);
    expect(m.pctOrNull(0, 2)).toBe(0);
  });

  it("dedupePeopleRows keys on identity and normalized name", async () => {
    const m = await loadPulse();
    const rows = [
      { id: "a", name: "Same Name" },
      { id: "b", name: "Same Name" },
      { id: "a", name: "Same Name" },
      { gg_id: "G&G-1", name: "Other" },
      { gg_id: "G&G-1", name: "Other" },
      { email: "X@Example.com", name: "E" },
      { email: "x@example.com", name: "E" },
    ];
    expect(m.dedupePeopleRows(rows).map((r) => r.id ?? r.gg_id ?? r.email))
      .toEqual(["a", "G&G-1", "X@Example.com"]);
  });
});

describe("escrow, csv, evidence", () => {
  it("reject after close refunds reserved escrow to business wallet + ledger", () => {
    expect(pulse).toContain('s.rows[0].mission_status === "CLOSED"');
    expect(pulse).toContain("Reserved escrow refunded to wallet: submission rejected after campaign closed");
    expect(pulse).toContain("escrowRefunded");
  });
  it("csv caps rows and gates email column to owner/admin", () => {
    expect(pulse).toContain("ORDER BY s.created_at LIMIT 5000");
    expect(pulse).toContain('const includeEmail = req.user!.role === "ADMIN" || c.business_user_id === req.user!.id');
    expect(pulse).toContain("csvAnswers(row.evidence)");
  });
  it("submit checks private evidence ownership; serve sets nosniff + CSP", () => {
    expect(pulse).toContain("purpose='evidence'");
    expect(pulse).toContain("Evidence files must be your own uploads");
    expect(pulse).toContain('res.set("X-Content-Type-Options", "nosniff")');
    expect(pulse).toContain('res.set("Content-Security-Policy", "sandbox")');
  });
});

describe("auth and email change", () => {
  const auth = read("src/routes/auth.ts");
  it("google/supabase linking neutralizes unverified password accounts", () => {
    expect(auth).toContain("neutralizeUnverifiedPasswordAccount");
    expect(auth).toContain("deleteAllRefreshTokens(user.id)");
    expect(auth).toContain("lower(${usersTable.email})");
  });
  it("admin login requires verified + active; refresh rotation checks both", () => {
    expect(read("src/routes/admin.ts")).toContain("!user.emailVerified || user.isActive === false");
    const lib = read("src/lib/auth.ts");
    expect(lib).toContain("owner.isActive === false");
    expect(lib).toContain("!owner.emailVerified && !owner.phoneVerified");
  });
  it("email change lowercases, dedupes case-insensitively, resets verification", () => {
    const users = read("src/routes/users.ts");
    expect(users).toContain("String(newEmail).trim().toLowerCase()");
    expect(users).toContain("lower(${usersTable.email}) = ${normalizedEmail}");
    expect(users).toContain("email: normalizedEmail, emailVerified: false");
    expect(users).toContain("sendEmailVerificationEmail(normalizedEmail, token)");
  });
});

describe("notifications, feed, privacy, business, money guards", () => {
  it("mark-all requires explicit all:true", () => {
    expect(pulse).toContain("else if(req.body?.all===true)");
    expect(pulse).not.toContain("else await pool.query(`UPDATE notifications SET is_read=true WHERE user_id=$1`");
  });
  it("nextCursor only for recent (cursor) sort", () => {
    expect(pulse).toContain('nextCursor: sort === "recent" && hasMore && last');
  });
  it("people lists respect privacy and exclude self in search", () => {
    expect(pulse).toContain("visiblePeopleSql");
    expect(pulse).toContain("showGritExpr");
    expect(pulse).toContain("cityExpr");
    expect(pulse).toContain("u.id<>$4");
  });
  it("business profile persists category/gstin; campaign uses typed name", () => {
    expect(pulse).toContain("ADD COLUMN IF NOT EXISTS category TEXT");
    expect(pulse).toContain("ADD COLUMN IF NOT EXISTS gstin TEXT");
    expect(pulse).toContain("category=$8,gstin=$9");
    expect(pulse).toContain("[req.user!.id, business, String(req.body.title).trim()");
  });
  it("subscription double-submit guard and wallet-adjust idempotency", () => {
    expect(pulse).toContain("DUPLICATE_PURCHASE");
    expect(pulse).toContain("interval '2 minutes'");
    expect(pulse).toContain("admin-adjust:${idem}");
    expect(pulse).toContain("duplicate: true");
  });
  it("env example has placeholders and gitignore covers secrets/uploads", () => {
    const env = read(".env.example");
    expect(env).toContain("DATABASE_URL=postgresql://user:password@localhost:5432/gritgigs");
    expect(env).toContain("JWT_SECRET=change-me-to-a-long-random-secret");
    const gi = read(".gitignore");
    for (const line of ["uploads/", "private-uploads/", ".env.*", "!.env.example", "*.pem", "*.key"])
      expect(gi.split("\n")).toContain(line);
  });
});
