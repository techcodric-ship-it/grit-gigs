import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// WhatsApp consent guard: the phone modal checkbox must start unchecked,
// state the purpose plainly, and the backend must default existing users
// to not opted in. A phone number alone is not WhatsApp consent.

const ROOT = resolve(__dirname, "..", "..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");

describe("whatsapp opt-in", () => {
  it("phone modal has an unchecked, clearly worded opt-in checkbox", () => {
    const app = read("public/assets/feed-app.js");
    expect(app).toContain('id="phoneWhatsappOptIn"');
    expect(app).toContain("message me on WhatsApp about my barters and matches");
    expect(app).toContain("reply STOP anytime to opt out");
    // never pre-checked in markup, and reset on every modal open
    expect(app).not.toMatch(/phoneWhatsappOptIn"[^>]*checked/);
    expect(app).toContain("optInBox.checked = false");
    expect(app).toContain("whatsappOptIn:");
  });

  it("schema and migration default existing users to not opted in", () => {
    const schema = read("src/db/schema/users.ts");
    expect(schema).toContain('whatsappOptIn: boolean("whatsapp_opt_in").default(false).notNull()');
    expect(schema).toContain('whatsappOptInAt: timestamp("whatsapp_opt_in_at")');
    const migration = read("migrations/migrate-whatsapp-opt-in.sql");
    expect(migration).toContain("whatsapp_opt_in BOOLEAN DEFAULT FALSE NOT NULL");
    expect(migration).toContain("whatsapp_opt_in_at TIMESTAMPTZ");
  });

  it("phone endpoint stores opt-in with timestamp and /auth/me returns it", () => {
    const auth = read("src/routes/auth.ts");
    expect(auth).toContain("whatsappOptIn: usersTable.whatsappOptIn");
    expect(auth).toContain("whatsappOptInAt: usersTable.whatsappOptInAt");
    expect(auth).toContain("const optInAt = optIn ? new Date() : null");
  });
});
