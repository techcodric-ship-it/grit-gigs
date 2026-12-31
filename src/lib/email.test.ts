import { describe, it, expect } from "vitest";

// email.ts imports the db module, which validates DATABASE_URL at load time.
// A dummy value is enough: nothing under test opens a connection. This must
// be set before the dynamic import below.
process.env.DATABASE_URL ||= "postgres://user:pass@localhost:5432/dummy";

const { layout, adminEmailHtml, withdrawalEmailHtml, WITHDRAWAL_REFLECT_NOTE, pulseTeamInviteEmailHtml } = await import("./email");

describe("email layout", () => {
  const html = layout("<p>Hello</p>");

  it("PULSE black/yellow lockup, old PULSE yellow gone", () => {
    expect(html).toContain("white-space:nowrap");
    expect(html).toContain("color:#111111;");
    expect(html).toContain("background-color:#FFC400");
    expect(html).toContain(">PULSE</span>");
    expect(html).not.toContain("#6C3FE8");
    expect(html).not.toContain("violet");
    expect(html).toContain("font-family:Inter,");
  });

  it("shows the logo, white card and footer links", () => {
    expect(html).toContain("/pulse/logo-black.png?v=brand-yellow-70");
    expect(html).toContain("background-color:#ffffff");
    expect(html).toContain("Connecting Businesses. Empowering People.");
    expect(html).toContain("/#earn");
    expect(html).toContain("<p>Hello</p>");
  });
});

describe("adminEmailHtml", () => {
  const html = adminEmailHtml(
    "New: <b>Clips</b> are live",
    "Hey!\nWe shipped something.\n\n<script>alert(1)</script> trade a skill today.",
  );

  it("renders the subject as heading and message as paragraphs", () => {
    expect(html).toContain("<h1");
    expect(html).toContain("Hey!<br/>We shipped something.");
    expect(html).toContain("Open Grit&amp;Gigs");
    expect(html).toContain('bgcolor="#FFC400"');
  });

  it("eyebrow is PULSE lockup, not uppercase, no PULSE yellow", () => {
    expect(html).toContain("A message from");
    expect(html).toContain(">PULSE</span>");
    expect(html).not.toContain("#6C3FE8");
    expect(html).not.toContain("GRIT&amp;GIGS");
  });

  it("escapes everything the admin typed", () => {
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("New: &lt;b&gt;Clips&lt;/b&gt; are live");
  });
});

describe("withdrawalEmailHtml", () => {
  it("shows the 42-hour reflect note on requested and approved mail", () => {
    expect(WITHDRAWAL_REFLECT_NOTE).toBe("Money will reflect within 42 hours after approval.");
    const req = withdrawalEmailHtml({ status: "requested", amount: 1, upiId: "user@okbank" });
    expect(req).toContain("Withdrawal requested");
    expect(req).toContain(WITHDRAWAL_REFLECT_NOTE);
    const app = withdrawalEmailHtml({ status: "approved", amount: 100, netAmount: 95, upiId: "user@okbank" });
    expect(app).toContain("Withdrawal approved");
    expect(app).toContain("95");
    expect(app).toContain(WITHDRAWAL_REFLECT_NOTE);
  });
});

describe("pulseTeamInviteEmailHtml", () => {
  it("black/yellow, logo on white pill, no PULSE yellow", () => {
    const html = pulseTeamInviteEmailHtml({ brandName: "Acme", inviterName: "Asha", role: "ADMIN", inviteUrl: "https://www.gritandgigs.in/invite/x", expiresAt: new Date("2027-01-07") });
    expect(html).toContain("/pulse/logo-black.png?v=brand-yellow-70");
    expect(html).toContain("background-color:#FFFFFF;border:1.5px solid #111111;border-radius:999px");
    expect(html).toContain("#FFC400");
    expect(html).not.toContain("#6C3FE8");
  });
});
