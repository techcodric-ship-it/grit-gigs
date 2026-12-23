import { describe, expect, it } from "vitest";
import {
  findDuplicateReferee,
  isBarterVerifiedItem,
  isOwnRefereeContact,
  isRefereeLinkExpired,
  normaliseRefereeEmail,
  normaliseRefereePhone,
  normaliseRefereeRelation,
  refereeExpiresAt,
} from "./referee";

const now = new Date("2026-12-23T00:00:00Z");

describe("referee anti-abuse", () => {
  it("treats barter completions as platform-verified (no referee needed)", () => {
    expect(isBarterVerifiedItem({ evidenceType: "barter_completion" })).toBe(true);
    expect(isBarterVerifiedItem({ evidenceType: "link" })).toBe(false);
    expect(isBarterVerifiedItem({ evidenceType: null })).toBe(false);
    expect(isBarterVerifiedItem({})).toBe(false);
  });

  it("normalises relation to the allowed set only", () => {
    expect(normaliseRefereeRelation("client")).toBe("Client");
    expect(normaliseRefereeRelation(" Manager ")).toBe("Manager");
    expect(normaliseRefereeRelation("friend")).toBeNull();
    expect(normaliseRefereeRelation("")).toBeNull();
  });

  it("blocks own email/phone including gmail aliases and phone prefixes", () => {
    expect(isOwnRefereeContact({ email: "A.B+ref@gmail.com" }, { email: "ab@googlemail.com" })).toBe(true);
    expect(isOwnRefereeContact({ email: "other@example.com" }, { email: "me@example.com" })).toBe(false);
    expect(isOwnRefereeContact({ phone: "+91 98765 43210" }, { phone: "09876543210" })).toBe(true);
    expect(isOwnRefereeContact({ phone: "9876543211" }, { phone: "9876543210" })).toBe(false);
    expect(normaliseRefereeEmail(" X.Y+z@Gmail.com ")).toBe("xy@gmail.com");
    expect(normaliseRefereePhone("+91-98765-43210")).toBe("9876543210");
  });

  it("expires pending links after 14 days, never answered ones", () => {
    expect(refereeExpiresAt(now).toISOString()).toBe("2027-01-06T00:00:00.000Z");
    expect(isRefereeLinkExpired({ status: "PENDING", expiresAt: "2026-12-22T00:00:00Z" }, now)).toBe(true);
    expect(isRefereeLinkExpired({ status: "PENDING", expiresAt: "2026-12-24T00:00:00Z" }, now)).toBe(false);
    expect(isRefereeLinkExpired({ status: "CONFIRMED", expiresAt: "2020-01-01T00:00:00Z" }, now)).toBe(false);
    // Legacy row without expires_at falls back to created_at + 14d.
    expect(isRefereeLinkExpired({ status: "PENDING", createdAt: "2026-12-01T00:00:00Z" }, now)).toBe(true);
  });

  it("blocks duplicate contact per card in any answered/pending state", () => {
    const existing = [
      { email: "a@example.com", status: "PENDING", expiresAt: "2027-01-01T00:00:00Z" },
      { email: "b@example.com", status: "DECLINED" },
      { phone: "9876543210", status: "CONFIRMED" },
    ];
    expect(findDuplicateReferee(existing, { email: "A@example.com" }, now)?.status).toBe("PENDING");
    expect(findDuplicateReferee(existing, { email: "b@example.com" }, now)?.status).toBe("DECLINED");
    expect(findDuplicateReferee(existing, { phone: "+919876543210" }, now)?.status).toBe("CONFIRMED");
    expect(findDuplicateReferee(existing, { email: "c@example.com" }, now)).toBeNull();
  });

  it("allows re-invite only when the earlier pending link expired unanswered", () => {
    const existing = [{ email: "a@example.com", status: "PENDING", expiresAt: "2026-12-01T00:00:00Z" }];
    expect(findDuplicateReferee(existing, { email: "a@example.com" }, now)).toBeNull();
  });
});
