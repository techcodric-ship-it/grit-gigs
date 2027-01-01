import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const api = readFileSync("src/routes/pulse.ts", "utf8");
describe("brand-lime-109 active campaign limit counting", () => {
  it("only live paid open campaigns with a free slot count", () => {
    expect(api).toContain("export function activeCampaignWhere");
    expect(api).toContain("${c}.status='ACTIVE' AND ${c}.payment_status='PAID'");
    expect(api).toContain("${m}.status='OPEN' AND ${m}.payment_status='PAID'");
    expect(api).toContain("${m}.deadline>now()");
    expect(api).toContain("aps.status='APPROVED')<${m}.slots");
  });
  it("publish gate excludes draft closed completed and legacy full rows", () => {
    expect(api).toContain("JOIN pulse_missions m ON m.id=c.mission_id WHERE c.business_user_id=$1 AND c.id<>$2 AND ${activeCampaignWhere()}");
    expect(api).not.toContain("FROM pulse_campaigns WHERE business_user_id=$1 AND status='ACTIVE'");
  });
  it("admin and dashboard active counts use the same definition", () => {
    expect(api).toContain("WHERE ${activeCampaignWhere()}) active_campaigns");
    expect(api).toContain('activeCampaignWhere("ac", "am")');
  });
});
