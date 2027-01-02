import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const admin = readFileSync("public/admin.html", "utf8");
const routes = readFileSync("src/routes/admin.ts", "utf8");
const email = readFileSync("src/lib/email.ts", "utf8");

describe("brand-lime-116 admin send email UI", () => {
  it("shows a Send Email button and form in Full Control Actions", () => {
    expect(admin).toContain("openUserDetail('${u.id}','actions')\">Send Email");
    expect(admin).toContain('id="adminEmailSubject"');
    expect(admin).toContain('id="adminEmailMessage"');
    expect(admin).toContain("Use Welcome Template");
    expect(admin).toContain("Send from team@gritandgigs.in");
    expect(admin).toContain("api('/admin/send-email'");
  });

  it("sends from the team mailbox, never the personal mailbox", () => {
    expect(email).toContain('"Grit&Gigs <team@gritandgigs.in>"');
    expect(routes).toContain('sendAdminEmail(to, subject, message, "team@gritandgigs.in")');
    expect(routes).not.toContain('sendAdminEmail(to, subject, message, "gritandgigsofficial@gmail.com")');
    expect(routes).toContain('from: "Grit&Gigs <team@gritandgigs.in>"');
  });
});
