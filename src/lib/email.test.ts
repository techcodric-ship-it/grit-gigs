import { describe, it, expect } from "vitest";

// email.ts imports the db module, which validates DATABASE_URL at load time.
// A dummy value is enough: nothing under test opens a connection. This must
// be set before the dynamic import below.
process.env.DATABASE_URL ||= "postgres://user:pass@localhost:5432/dummy";

const { layout, adminEmailHtml, withdrawalEmailHtml, WITHDRAWAL_REFLECT_NOTE } = await import("./email");

describe("email layout", () => {
  const html = layout("<p>Hello</p>");

  it("keeps the exact brand lockup: Grit black, &Gigs violet, one line", () => {
    expect(html).toContain("white-space:nowrap");
    expect(html).toContain('color:#17151d;">Grit<span style="color:#6C3FE8;">&amp;Gigs</span>');
    expect(html).not.toContain("#6C3DE0");
    // Inter (website logo font) with a bold system-sans fallback for clients
    // that block web fonts.
    expect(html).toContain("font-family:Inter,");
    expect(html).toContain("fonts.googleapis.com/css2?family=Inter:wght@700;800");
  });

  it("shows the logo, white card and footer links", () => {
    expect(html).toContain("/favicon-192.png");
    expect(html).toContain("background-color:#ffffff");
    expect(html).toContain("Trade skills. Build proof.");
    expect(html).toContain("/gritscore");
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
    expect(html).toContain('bgcolor="#6C3FE8"');
  });

  it("eyebrow Grit&Gigs is the Inter header lockup, not uppercase", () => {
    // Only the prefix is uppercase/tracked; the lockup keeps exact colours,
    // Inter, mixed case and header letter-spacing.
    expect(html).toContain(
      '<span style="letter-spacing:0.14em;text-transform:uppercase;">A message from</span> ' +
        '<span style="font-size:15px;text-transform:none;letter-spacing:-0.04em;">' +
        '<span style="white-space:nowrap;text-transform:none;' +
        "font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;" +
        'font-weight:800;letter-spacing:-0.04em;color:#17151d;">Grit' +
        '<span style="color:#6C3FE8;">&amp;Gigs</span></span></span>',
    );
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
