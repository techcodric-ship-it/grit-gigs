import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const html = readFileSync("public/pulse.html", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");
const js = readFileSync("public/pulse/pulse.js", "utf8");

describe("brand-lime-103 field submit footer + approve unlock sync", () => {
  it("cache-busts brand-lime-103", () => {
    expect(html).toContain("brand-lime-103");
    expect(html).not.toContain("brand-lime-97");
  });

  it("evidence submit modal scrolls and keeps Submit visible after photo upload", () => {
    expect(css).toContain("brand-lime-103: field submit footer always visible");
    expect(css).toMatch(
      /\.modal-evidence-submit\{overflow-y:auto!important;overflow-x:hidden!important;max-height:calc\(100dvh - 36px\)!important/,
    );
    expect(css).toMatch(
      /\.modal-evidence-submit \.ev-actions\{position:sticky;bottom:0;z-index:3;background:#FFFFFF/,
    );
  });

  it("approve button re-syncs from restored ticks, no untick/retick needed", () => {
    expect(js).toContain("function syncApproveButtons(root)");
    expect(js).toContain("btn.disabled=!all.length||!all.every(x=>x.checked)");
    expect(js).toContain("restoreDrafts(app);restoreSnapshot(app,snap);syncApproveButtons(app);");
    expect(js).toContain('syncApproveButtons($("#modalRoot"))');
    expect(js).toContain("if(box){syncApproveButtons(box.parentElement||document);return}");
    expect(css).toMatch(/\.approve-box \[data-review\$=":1"\]:not\(:disabled\)\{background:#BFFF00!important/);
  });

  it("budget amounts still never wrap (₹3.5 stays one line)", () => {
    expect(css).toContain("brand-lime-103: Budget Preview amounts never wrap");
    expect(css).toMatch(/\.budget-row>strong,html body \.budget-total>strong\{white-space:nowrap;flex:0 0 auto/);
  });
});
