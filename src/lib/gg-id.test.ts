import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import path from "path";
import { ggId, ggIdSql, ggIdSearchTerm } from "./gg-id";

const root = path.resolve(__dirname, "../..");
const read = (f: string) => readFileSync(path.join(root, f), "utf8");

describe("GG ID", () => {
  it("is stable, unique per user and searchable", () => {
    expect(ggId("48c53628-5922-4279-8abc-1234567890ab")).toBe("G&G-48C53628");
    expect(ggId("48c53628-5922-4279-8abc-1234567890ab")).not.toBe(
      ggId("48c53629-5922-4279-8abc-1234567890ab"));
    expect(ggIdSql("u.id")).toContain("substr(replace(u.id::text,'-',''),1,8)");
    expect(ggIdSearchTerm("G&G-48C5")).toBe("48c5");
    expect(ggIdSearchTerm("GG-48C5")).toBe("48c5");
  });

  it("is exposed on profile/search/leaderboard APIs and shown in UI", () => {
    const routes = read("src/routes/pulse.ts");
    expect(routes.match(/AS (?:contributor_)?gg_id/g)?.length).toBeGreaterThanOrEqual(9);
    const js = read("public/pulse/pulse.js");
    expect(js).toContain("gg-id-chip");
    expect(js).toContain("Unique GG ID");
    expect(js).toContain("submissionProfile");
    expect(js).toContain("contributor_gg_id");
    expect(js).toContain('data-user="${esc(id)}"');
  });

  it("admin wallet adjustment is audited in ledger + audit log", () => {
    const routes = read("src/routes/pulse.ts");
    expect(routes).toContain("/pulse/admin/users/:id/wallet-adjust");
    expect(routes).toContain("ADMIN_CREDIT");
    expect(routes).toContain("ADMIN_DEBIT");
    expect(routes).toContain("ADMIN_WALLET_CREDIT");
    expect(routes).toContain("balance+$2>=0");
    const admin = read("public/admin.html");
    expect(admin).toContain("adminWalletAdjust");
    expect(admin).toContain("Wallet credit / debit");
  });
});
