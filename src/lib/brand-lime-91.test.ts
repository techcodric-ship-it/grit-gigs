import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync("public/pulse.html", "utf8");
const admin = readFileSync("public/admin.html", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");
const layer = css.slice(css.indexOf("brand-lime-104: Instagram / Reddit neutral"));

describe("brand-lime-104 Instagram/Reddit neutral, no heavy black", () => {
  it("cache-busts brand-lime-104", () => {
    expect(html).toContain("brand-lime-104");
    expect(html).not.toContain("brand-lime-90");
    expect(layer.length).toBeGreaterThan(0);
  });

  it("uses exact IG light tokens and Reddit pill greys", () => {
    expect(layer).toContain("--paper:#FAFAFA;--surface:#FFFFFF;--ink:#262626");
    expect(layer).toContain("--muted:#737373;--line:#DBDBDB");
    expect(layer).toContain("background:#EAEDEF!important"); // Reddit vote pill
    expect(layer).toContain("background:#DDE3E8!important"); // Reddit pill hover
  });

  it("generic buttons are IG secondary grey, not black", () => {
    expect(layer).toContain("html body .btn,html body a.btn,html body button.btn{");
    expect(layer).toContain("background:#EFEFEF!important;color:#262626!important");
    expect(layer).toContain("background:#DBDBDB!important;color:#262626!important");
    expect(layer).not.toContain("background:#111111!important;color:#FFFFFF");
  });

  it("hero, own bubble, campaign cover and score card are soft, not black", () => {
    expect(layer).toContain("linear-gradient(115deg,#FFFFFF 55%,#F5F5F5)");
    expect(layer).toContain("html body .bubble.mine,html body #app .msg-row.mine .msg-bubble{");
    expect(layer).toContain("html body .camp-cover{background:radial-gradient");
    expect(layer).toContain("html body .score-card{background:linear-gradient(135deg,#FFFFFF,#F5F5F5)");
    expect(layer).not.toContain("#0A0A0A");
    expect(layer).not.toContain("linear-gradient(135deg,#1C1C1C");
  });

  it("story ring is the IG gradient and badges are IG red", () => {
    expect(layer).toContain(
      "conic-gradient(from 210deg,#FEDA75,#FA7E1E,#D62976,#962FBF,#4F5BD5,#FEDA75)",
    );
    expect(layer).toContain("background:#ED4956!important;color:#FFFFFF!important");
    expect(layer).toContain("fill:#0095F6!important"); // IG verified blue
  });

  it("lime stays only on primary/active, re-asserted above neutral", () => {
    expect(layer).toContain("Primary CTAs re-asserted lime above the neutral layer");
    expect(layer).toContain("html body button.top-create");
    expect(layer).toContain("background:#BFFF00!important;color:#111111!important;border-color:#BFFF00!important");
    expect(layer.indexOf("Primary CTAs re-asserted")).toBeGreaterThan(
      layer.indexOf("Generic buttons = IG secondary"),
    );
  });

  it("hub preview and banner frame are soft, never dark", () => {
    expect(layer).toContain("brand-lime-104 hub preview / banner frame: soft, never dark");
    expect(layer).toContain("html body #app .comm-banner{");
    expect(layer).toContain("html body #app .comm-banner h2{color:#262626!important}");
    expect(layer).toContain("html body #app .hub-identity-preview{");
    expect(layer).toContain("background:#FAFAFA!important;border:1px solid #DBDBDB!important");
    expect(layer).not.toContain("#161D00");
  });

  it("admin login and wallet cards lose the black gradient", () => {
    expect(admin).toContain("brand-lime-104: Instagram/Reddit neutral admin");
    expect(admin).toContain("#loginScreen{background:linear-gradient(135deg,#FAFAFA");
    expect(admin).toContain(".wallet-card-mini{background:linear-gradient(135deg,#BFFF00,#F7FFE0)");
  });
});
