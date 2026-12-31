import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { CARD_H, CARD_W, cardBackSvg, cardDownloadSvg, cardFrontSvg, renderCardDownloadPng, renderCardPdf, type CardData } from "./card";

const data: CardData = {
  displayName: "Emma C.", headline: "Logo Designer · Chennai", score: 742, tier: "Trusted" as CardData["tier"],
  verification: "Third-party confirmed", skills: ["Logo Design", "Branding"], proofItems: [],
  watermark: false, showScore: true, itemCount: 3, proofCount: 2, checkedItems: 2,
  confirmedReferees: 1, reviewAverage: 4.8, reviewCount: 3, template: "pulse",
  summary: "I turn rough ideas into clear screens.", roles: ["Logo Designer"],
  items: [{ title: "Logo for a local shop", badge: "Checked", badgeKind: "ok", proofLabel: "case study" }],
  reviews: [{ name: "Example collaborator", stars: 5, comment: "Clear work.", when: "2 weeks ago" }],
  referees: [{ name: "Shop Owner", relation: "Client" }], updatedLabel: "recently",
};

describe("gritscore card images", () => {
  it("front matches the real card ratio and content", () => {
    const svg = cardFrontSvg(data);
    expect(svg).toContain(`width="${CARD_W}" height="${CARD_H}"`);
    expect(CARD_W / CARD_H).toBeCloseTo(340 / 660, 3);
    expect(svg).toContain("Emma C.");
    expect(svg).toContain("742");
    expect(svg).toContain("3 items");
    expect(svg).toContain("#BFFF00"); // Pro tick
  });
  it("back carries proof story, bars, reviews and skills", () => {
    const svg = cardBackSvg(data);
    for (const text of ["How proof stacks up", "Evidence checked", "Referee confirmed", "Scored work", "Reviews", "Skills shown", "Shop Owner"]) {
      expect(svg).toContain(text);
    }
  });
  it("download image is front + back side by side", async () => {
    expect(cardDownloadSvg(data)).toContain("How proof stacks up");
    const png = await renderCardDownloadPng(data);
    const meta = await sharp(png).metadata();
    expect(meta.width).toBeGreaterThan(CARD_W * 2);
    expect(meta.height).toBeGreaterThan(CARD_H);
  }, 20000);
  it("pdf has two pages, front and back", async () => {
    const pdf = await renderCardPdf(data);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect((pdf.toString("latin1").match(/\/Type \/Page[^s]/g) || []).length).toBe(2);
  });
  it("free card has watermark and no Pro tick", () => {
    const svg = cardFrontSvg({ ...data, watermark: true });
    expect(svg).toContain("free card");
    expect(svg).not.toMatch(/M12 1\.7 14\.5 4/);
  });
});
