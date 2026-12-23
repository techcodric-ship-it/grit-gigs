import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { cleanNotificationText, cleanNotificationRow } from "./notification-text";

describe("cleanNotificationText", () => {
  it("legacy barter share text becomes a clean label, no URL", () => {
    expect(cleanNotificationText(
      "Barter by Ajith Kumar on Grit&Gigs https://www.gritandgigs.in/explore.html?post=abc123",
    )).toBe("Shared a Barter post");
  });
  it("other kinds + note preserved", () => {
    expect(cleanNotificationText("Clip by Emma on Grit&Gigs https://www.gritandgigs.in/explore.html?post=x check this"))
      .toBe("Shared a clip: check this");
    expect(cleanNotificationText("Post by druvv designs Choudhary on Grit&Gigs..."))
      .toBe("Shared a post: ...");
  });
  it("bare gritandgigs links labelled, external URLs stripped", () => {
    expect(cleanNotificationText("https://www.gritandgigs.in/profile.html?id=1")).toBe("Shared a profile");
    expect(cleanNotificationText("see https://example.com/x please")).toBe("see please");
    expect(cleanNotificationText("www.gritandgigs.in/score/emma-1")).toBe("Shared a GritScore card");
  });
  it("normal text untouched", () => {
    expect(cleanNotificationText("Amuthavanan liked your post on the Hustle Feed."))
      .toBe("Amuthavanan liked your post on the Hustle Feed.");
    expect(cleanNotificationText("hi")).toBe("hi");
    expect(cleanNotificationText("")).toBe("");
    expect(cleanNotificationText(null)).toBe("");
  });
  it("row cleans title+message (old rows)", () => {
    const r = cleanNotificationRow({ title: "New message from Amuthavanan", message: "Barter by Ajith Kumar on Grit&Gigs https://www.gritandgigs.in/explore.h" });
    expect(r.message).toBe("Shared a Barter post");
    expect(r.title).toBe("New message from Amuthavanan");
  });
  it("wired at creation + read + client", () => {
    const read = (p: string) => readFileSync(p, "utf8");
    expect(read("src/routes/messages.ts")).toContain("cleanNotificationText((finalText");
    expect(read("src/lib/socket.ts")).toContain("cleanNotificationText(messageTextClean)");
    expect(read("src/routes/community.ts")).toContain("rows.map(cleanNotificationRow)");
    expect(read("src/routes/users.ts")).toContain("notifications.map(cleanNotificationRow)");
    expect(read("public/notifications.html")).toContain("cleanNotifText(n.message)");
  });
});
