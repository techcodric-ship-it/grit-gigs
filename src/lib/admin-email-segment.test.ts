import { describe, expect, it } from "vitest";
import { parseAdminEmailSegment, capAdminEmailRecipients } from "./admin-email-segment";
describe("admin email segment", () => {
  it("parses newest-3", () => { expect(parseAdminEmailSegment("newest-3")).toBe("newest-3"); });
  it("defaults unknown to all", () => { expect(parseAdminEmailSegment("x")).toBe("all"); });
  it("caps newest-3 to exactly 3 unique", () => {
    expect(capAdminEmailRecipients("newest-3", ["a@x.com","b@x.com","c@x.com","d@x.com","a@x.com"])).toEqual(["a@x.com","b@x.com","c@x.com"]);
  });
  it("does not cap all", () => { expect(capAdminEmailRecipients("all", ["a@x.com","b@x.com","c@x.com","d@x.com"])).toHaveLength(4); });
});
