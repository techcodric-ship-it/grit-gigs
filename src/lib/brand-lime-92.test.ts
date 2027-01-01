import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync("public/pulse.html", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");
const layer = css.slice(
  css.indexOf("brand-lime-105: GritScore card lime/white professional"),
);

describe("brand-lime-105 GritScore card lime/white, no black", () => {
  it("cache-busts brand-lime-105", () => {
    expect(html).toContain("brand-lime-105");
    expect(html).not.toContain("brand-lime-91");
    expect(layer.length).toBeGreaterThan(0);
  });

  it("score hero is a white card with a lime tint, dark text", () => {
    expect(layer).toContain("html body #app .score-hero{");
    expect(layer).toContain("rgba(191,255,0,.35)");
    expect(layer).toContain("linear-gradient(180deg,#FFFFFF,#FAFAFA)!important");
    expect(layer).toContain("color:#262626!important;border:1px solid #DBDBDB!important");
    expect(layer).toContain("html body #app .score-hero h2{color:#262626!important}");
    expect(layer).not.toContain("background:#111111");
    expect(layer).not.toContain("#0A0A0A");
  });

  it("shield core is electric lime with black score, readable /900", () => {
    expect(layer).toContain(
      "background:linear-gradient(160deg,#D9FF66,#BFFF00 58%,#9BE815)!important",
    );
    expect(layer).toContain(
      "html body #app .score-hero .shield-core strong{color:#111111!important}",
    );
    expect(layer).toContain(
      "html body #app .score-hero .shield-core span{color:#3F6212!important}",
    );
    expect(layer).toContain("color:#365314!important;stroke:#365314!important");
  });

  it("tier, scale, stats and name are neutral on white", () => {
    expect(layer).toContain(
      "html body #app .score-hero .score-tier{color:#262626!important}",
    );
    expect(layer).toContain(
      "html body #app .score-hero .score-scale{background:#EFEFEF!important}",
    );
    expect(layer).toContain(
      "background:linear-gradient(90deg,#BFFF00,#84CC16)!important",
    );
    expect(layer).toContain("background:#FAFAFA!important;color:#262626!important");
    expect(layer).toContain("background:#F0FFC2!important;color:#365314!important");
    expect(layer).toContain(
      "html body #app .score-hero .score-name{color:#737373!important}",
    );
  });

  it("share proof card button is lime primary with black text", () => {
    expect(layer).toContain(
      "background:#BFFF00!important;color:#111111!important;border-color:#BFFF00!important",
    );
    expect(layer).toContain(
      "background:#A8E600!important;color:#111111!important;border-color:#A8E600!important",
    );
  });

  it("lime/white layer sits above the neutral layer", () => {
    expect(css.indexOf("brand-lime-105: GritScore card")).toBeGreaterThan(
      css.indexOf("brand-lime-105: Instagram / Reddit neutral"),
    );
  });
});
