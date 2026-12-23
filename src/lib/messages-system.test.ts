import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Barter system messages in chat render as actor-side event cards. The parser
// lives in the browser bundle, so extract and exercise it directly.
const ROOT = resolve(__dirname, "..", "..");
const client = readFileSync(resolve(ROOT, "public", "assets", "messages.js"), "utf8");
const page = readFileSync(resolve(ROOT, "public", "messages.html"), "utf8");

const start = client.indexOf("function parseBarterSystemMessage");
const end = client.indexOf("var SYS_ICONS", start);
expect(start).toBeGreaterThan(-1);
expect(end).toBeGreaterThan(start);
const parse = new Function(
  client.slice(start, end) + "\nreturn parseBarterSystemMessage;",
)() as (raw: string) => { kind: string; title: string; subtitle?: string; chip?: string; link?: string } | null;

const WJ = "\u2060\u2060\u2060";

describe("barter system message parser", () => {
  it("classic exchange events (word-joiner marked)", () => {
    expect(parse(WJ + "Exchange completed! Leave a review for your partner."))
      .toMatchObject({ kind: "complete", title: "Exchange completed" });
    expect(parse(WJ + "Both sides have completed their part! Please deliver the project."))
      .toMatchObject({ kind: "accepted", title: "Both sides ready" });
    expect(parse(WJ + "I've accepted your deliverable! Waiting for you to accept mine."))
      .toMatchObject({ kind: "accepted", title: "Deliverable accepted" });
    expect(parse(WJ + "🔄 Revision requested: logo colour maathu"))
      .toMatchObject({ kind: "revision", subtitle: "logo colour maathu" });
    expect(parse(WJ + "🔄 Revision requested")).toMatchObject({ kind: "revision" });
  });

  it("community accept with amount chip", () => {
    expect(parse("✅ Barter offer accepted\nChat is open — discuss the work here."))
      .toMatchObject({ kind: "accepted", title: "Barter offer accepted" });
    expect(parse("✅ Gig order accepted (₹1,500)\nChat is open — discuss the work here."))
      .toMatchObject({ kind: "accepted", chip: "₹1,500" });
  });

  it("deliver events keep note and deliverable link", () => {
    const r = parse("📦 *Project Delivered!*\n\nLogo ready bro\n\n🔗 Deliverable: https://example.com/logo\n\n_Please review the delivery and respond._");
    expect(r).toMatchObject({ kind: "deliver", title: "Work delivered", subtitle: "Logo ready bro", link: "https://example.com/logo" });
    expect(parse("📦 *Project Re-delivered!*\n\nFixed it\n\n_Please review the delivery and respond._"))
      .toMatchObject({ kind: "deliver", title: "Work re-delivered", subtitle: "Fixed it" });
    expect(parse("📦 *Work Delivered!* (again)\n\nThe circle has delivered the work.\n\n_Please review the work and release payment when you're satisfied._"))
      .toMatchObject({ kind: "deliver", title: "Work re-delivered" });
    expect(parse("📦 *Project Delivered!*\n\nNo description provided.\n\n_Please review the delivery and respond._")?.subtitle)
      .toContain("Review the delivery in Orders");
  });

  it("revision, cancelled, dispute templates", () => {
    expect(parse("🔄 *Revision Requested*\n\nFont perusa aaku\n\n_Please submit the revised work when ready._"))
      .toMatchObject({ kind: "revision", subtitle: "Font perusa aaku" });
    expect(parse("🔄 *Revision requested*:\n\nColour maathu"))
      .toMatchObject({ kind: "revision", subtitle: "Colour maathu" });
    expect(parse("🚫 Exchange cancelled.")).toMatchObject({ kind: "cancelled" });
    expect(parse("⚖️ Dispute raised. Our team will review it shortly.")).toMatchObject({ kind: "dispute" });
  });

  it("normal user text is never a system card", () => {
    expect(parse("bro exchange completed! leave a review")).toBeNull();
    expect(parse("📦 delivered bro paathiya")).toBeNull();
    expect(parse("revision requested daa")).toBeNull();
    expect(parse("✅ Barter offer accepted")).toBeNull(); // missing exact second line
    expect(parse("hello")).toBeNull();
    expect(parse("")).toBeNull();
  });
});

describe("system card wiring", () => {
  it("actor-side card (mine right, theirs left + avatar), per-event icons, View order, no swipe-reply", () => {
    expect(page).toContain('id="barter-system-messages"');
    expect(page).toContain(".sys-complete .sys-ico");
    expect(page).toContain(".sys-revision .sys-ico");
    expect(page).toContain("/assets/messages\.js\?v=33");
    expect(client).toContain("sys-row");
    expect(client).toContain("(mine ? ' mine' : ' theirs')");
    expect(page).toContain(".msg-row.sys-row.mine{align-self:flex-end");
    expect(page).not.toContain(".msg-row.sys-row{width:100%");
    expect(client).toContain("View order");
    expect(client).toContain("target.closest('.sys-row')");
    expect(client).toContain("systemOrderHref()");
  });
});

describe("community barter system message inserts", () => {
  it("server builders produce templates the parser recognises", async () => {
    const b = await import("./order-system-text");
    expect(parse(b.deliverSystemText({ note: "Logo ready", link: "https://example.com/x" })))
      .toMatchObject({ kind: "deliver", subtitle: "Logo ready", link: "https://example.com/x" });
    expect(parse(b.deliverSystemText({ fileCount: 2, redelivered: true })))
      .toMatchObject({ kind: "deliver", title: "Work re-delivered" });
    expect(parse(b.deliverSystemText({}))).toMatchObject({ kind: "deliver" });
    expect(parse(b.revisionSystemText("Colour maathu")))
      .toMatchObject({ kind: "revision", subtitle: "Colour maathu" });
    expect(parse(b.revisionSystemText(null))).toMatchObject({ kind: "revision" });
    expect(parse(b.completeSystemText())).toMatchObject({ kind: "complete" });
    expect(parse(b.cancelSystemText())).toMatchObject({ kind: "cancelled" });
    expect(parse(b.disputeSystemText("work varala")))
      .toMatchObject({ kind: "dispute", subtitle: "work varala" });
    expect(parse(b.disputeSystemText(null))).toMatchObject({ kind: "dispute" });
  });

  it("deliver/revision/complete/cancel/dispute routes post to chat fire-and-forget", () => {
    const community = readFileSync(resolve(ROOT, "src", "routes", "community.ts"), "utf8");
    const disputes = readFileSync(resolve(ROOT, "src", "routes", "disputes.ts"), "utf8");
    for (const fn of ["deliverSystemText", "revisionSystemText", "completeSystemText", "cancelSystemText"]) {
      expect(community).toContain(`text: ${fn}(`);
    }
    expect(community).toContain("void postOrderSystemMessage(req,");
    expect(disputes).toContain("text: disputeSystemText(reason)");
    expect(disputes).toContain('target.orderKind === "BARTER"');
  });
});
