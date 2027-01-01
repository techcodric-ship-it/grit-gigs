import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const html = readFileSync("public/pulse.html", "utf8");
const css = readFileSync("public/pulse/pulse.css", "utf8");
const layer = css.slice(css.indexOf("brand-lime-107: message actions"));
describe("brand-lime-107 message actions never overlay photo", () => {
  it("cache-busts pulse.css brand-lime-111", () => {
    expect(html).toContain("/pulse/pulse.css?v=brand-lime-111");
  });
  it("media fits inside the bubble so the button cannot land on it", () => {
    expect(layer).toContain("html body #app .msg-media{max-width:100%}");
    expect(layer).toContain("max-width:min(340px,100%)!important");
    expect(layer).toContain("html body #app .msg-bubble{max-width:100%");
  });
  it("each row reserves a gutter beside the bubble for the button", () => {
    expect(layer).toContain(".msg-row:not(.mine){padding-right:46px!important}");
    expect(layer).toContain(".msg-row.mine{padding-left:46px!important}");
    expect(layer).toContain(".msg-row:not(.mine) .msg-actions-btn{right:-40px!important");
    expect(layer).toContain(".msg-row.mine .msg-actions-btn{left:-40px!important");
  });
  it("button is a small white circle, soft grey on hover, never black blob", () => {
    expect(layer).toContain("width:32px!important;height:32px!important");
    expect(layer).toContain("background:#FFFFFF!important;color:#262626!important");
    expect(layer).toContain("background:#EFEFEF!important;color:#262626!important");
    expect(layer).not.toContain("background:#111111");
  });
  it("mobile keeps gutter and touch size", () => {
    expect(layer).toContain("@media(max-width:760px)");
    expect(layer).toContain("width:38px!important;height:38px!important");
    expect(layer).toContain("right:-44px!important");
  });
});
describe("brand-lime-107 Join PULSE Google alignment", () => {
  it("card buttons share width and height, centred", () => {
    expect(layer).toContain("html body .side-login .btn.google-btn.side-google,html body .side-login .side-login-btn{");
    expect(layer).toContain("height:44px!important;min-height:44px!important");
    expect(layer).toContain("justify-content:center!important;text-align:center!important");
  });
  it("google icon and label fit the 208px sidebar", () => {
    expect(layer).toContain("font-size:11.5px!important");
    expect(layer).toContain("flex:0 0 17px!important");
    expect(layer).toContain(".google-label{flex:0 1 auto;min-width:0");
  });
});
