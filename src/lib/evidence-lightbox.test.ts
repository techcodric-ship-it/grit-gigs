import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const js = readFileSync(join(ROOT, "public/pulse/pulse.js"), "utf8");
const css = readFileSync(join(ROOT, "public/pulse/pulse.css"), "utf8");

describe("evidence lightbox preview (brand-yellow-74)", () => {
  it("renders evidence files as tap-to-preview cards, not plain open links", () => {
    expect(js).toContain('class="ev-file"');
    expect(js).toContain("Tap to preview");
    expect(js).toContain("data-evidence-group");
    expect(js).not.toContain("Open evidence file");
  });

  it("opens image/video/PDF inside a platform popup with close + download", () => {
    expect(js).toContain("openEvidencePreview");
    expect(js).toContain('modal-evidence');
    expect(js).toContain('kind==="image"');
    expect(js).toContain('kind==="video"');
    expect(js).toContain('kind==="pdf"');
    expect(js).toContain("<iframe");
    expect(js).toContain("ev-download");
    expect(js).toContain("data-evidence-nav");
    // Private evidence fetched with the auth header, shown as a blob.
    expect(js).toContain('Authorization:"Bearer "+pulseToken()');
    expect(js).toContain("URL.createObjectURL(blob)");
    expect(js).toContain("URL.revokeObjectURL(evLightbox.objUrl)");
  });

  it("styles the lightbox and preview cards", () => {
    expect(css).toContain("Evidence lightbox preview (brand-yellow-74)");
    expect(css).toContain(".ev-lightbox img,.ev-lightbox video");
    expect(css).toContain(".ev-lightbox iframe");
    expect(css).toContain(".ev-file-ico");
  });
});
