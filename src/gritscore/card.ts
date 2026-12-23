// Portrait share card (900x1350) replicating the actual GritScore card front
// users see on /score/<slug> — photo, score ring, name, trust chips. The old
// 1200x630 landscape summary did not look like the card, so shares/downloads
// showed "something else". sharp is already a dependency.

import sharp from "sharp";
import type { TierName } from "./config";

export interface CardData {
  displayName: string;
  headline?: string | null;
  score: number;
  tier: TierName;
  verification: string;
  skills: string[];
  proofItems: { title: string; label: string }[];
  /** Free cards carry the Grit&Gigs watermark. */
  watermark: boolean;
  /** When false the tier is the hero and the number is withheld. */
  showScore: boolean;
  photoUrl?: string | null;
  itemCount?: number;
  proofCount?: number;
  confirmedReferees?: number;
  reviewAverage?: number | null;
  reviewCount?: number;
}

export const CARD_W = 900;
export const CARD_H = 1350;

function escapeXml(value: string): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function truncate(value: string, max: number): string {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text.length <= max ? text : `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}
function initials(name: string): string {
  const words = name.replace(/[^A-Za-z\s]/g, " ").split(/\s+/).filter(Boolean); return words.slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "G";
}
const FONT = "DejaVu Sans, Liberation Sans, Arial, sans-serif";

export function cardSvg(data: CardData, photoDataUri?: string | null): string {
  const name = truncate(data.displayName || "Grit&Gigs member", 34);
  // Shrink name to fit one line; tick sits after estimated text width.
  const nameSize = name.length <= 14 ? 62 : name.length <= 20 ? 52 : name.length <= 27 ? 44 : 38;
  const nameWidth = Math.min(name.length * nameSize * 0.64, 740);
  const headline = data.headline ? truncate(data.headline, 52) : "";
  const score = Math.max(300, Math.min(900, data.score || 300));
  const frac = (score - 300) / 600;
  const circ = 2 * Math.PI * 104;
  const chips: string[] = [];
  if (data.itemCount != null) chips.push(`${data.itemCount} item${data.itemCount === 1 ? "" : "s"}`);
  if (data.proofCount != null) chips.push(`${data.proofCount} with proof`);
  if (data.confirmedReferees) chips.push(`✓ ${data.confirmedReferees} referee`);
  if (!chips.length) chips.push(data.verification);
  let chipX = 64;
  const chipSvg = chips.map((c) => {
    const w = c.length * 15 + 44;
    const el = `<g><rect x="${chipX}" y="1218" width="${w}" height="52" rx="26" fill="#ffffff" fill-opacity="0.14" stroke="#ffffff" stroke-opacity="0.25"/><text x="${chipX + w / 2}" y="1252" text-anchor="middle" font-family="${FONT}" font-size="25" font-weight="600" fill="#EDE9FF">${escapeXml(c)}</text></g>`;
    chipX += w + 16;
    return el;
  }).join("");
  const rating = data.reviewCount
    ? `★ ${Number(data.reviewAverage ?? 0).toFixed(1)} from ${data.reviewCount} review${data.reviewCount === 1 ? "" : "s"}`
    : "No reviews yet";
  const photo = photoDataUri
    ? `<image href="${photoDataUri}" x="0" y="0" width="900" height="820" preserveAspectRatio="xMidYMid slice"/>`
    : `<text x="450" y="470" text-anchor="middle" font-family="${FONT}" font-size="260" font-weight="800" fill="#ffffff" fill-opacity="0.28">${escapeXml(initials(name))}</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">
  <defs>
    <linearGradient id="art" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#3B1D8F"/><stop offset="0.55" stop-color="#6C3FE8"/><stop offset="1" stop-color="#9B6BFF"/>
    </linearGradient>
    <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0.42" stop-color="#0B0620" stop-opacity="0"/>
      <stop offset="0.72" stop-color="#0B0620" stop-opacity="0.72"/>
      <stop offset="1" stop-color="#0B0620" stop-opacity="0.97"/>
    </linearGradient>
    <clipPath id="card"><rect width="900" height="1350" rx="56"/></clipPath>
  </defs>
  <g clip-path="url(#card)">
    <rect width="900" height="1350" fill="url(#art)"/>
    <circle cx="790" cy="120" r="300" fill="#ffffff" fill-opacity="0.10"/>
    <circle cx="80" cy="560" r="240" fill="#ffffff" fill-opacity="0.07"/>
    ${photo}
    <rect width="900" height="1350" fill="url(#shade)"/>
    <circle cx="92" cy="84" r="13" fill="#ffffff"/>
    <text x="122" y="100" font-family="${FONT}" font-size="40" font-weight="800" fill="#FFFFFF">GritScore</text>
    ${data.watermark ? `<text x="836" y="100" text-anchor="end" font-family="${FONT}" font-size="26" font-weight="700" fill="#ffffff" fill-opacity="0.75">Grit&amp;Gigs</text>` : ""}
    <g>
      <circle cx="712" cy="852" r="122" fill="#140B33" fill-opacity="0.82"/>
      <circle cx="712" cy="852" r="104" fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="15"/>
      <circle cx="712" cy="852" r="104" fill="none" stroke="#B79CFF" stroke-width="15" stroke-linecap="round"
        stroke-dasharray="${(frac * circ).toFixed(1)} ${circ.toFixed(1)}" transform="rotate(-90 712 852)"/>
      ${data.showScore
        ? `<text x="712" y="878" text-anchor="middle" font-family="${FONT}" font-size="86" font-weight="800" fill="#FFFFFF">${score}</text>
           <text x="712" y="920" text-anchor="middle" font-family="${FONT}" font-size="27" fill="#CFC4FF">of 900</text>`
        : `<text x="712" y="872" text-anchor="middle" font-family="${FONT}" font-size="44" font-weight="800" fill="#FFFFFF">${escapeXml(data.tier)}</text>
           <text x="712" y="914" text-anchor="middle" font-family="${FONT}" font-size="27" fill="#CFC4FF">tier</text>`}
    </g>
    <text x="64" y="1032" font-family="${FONT}" font-size="${nameSize}" font-weight="800" fill="#FFFFFF">${escapeXml(name)}</text>
    ${data.watermark ? "" : `<g transform="translate(${Math.min(64 + nameWidth + 14, 800)} ${1032 - nameSize * 0.82}) scale(${nameSize / 30})"><path fill="#6C3FE8" stroke="#fff" stroke-width="1" d="M12 1.7 14.5 4l3.3-.5 1 3.2 3 1.5-1.3 3.1 1.3 3.1-3 1.5-1 3.2-3.3-.5L12 22.3 9.5 20l-3.3.5-1-3.2-3-1.5L3.5 12 2.2 8.9l3-1.5 1-3.2 3.3.5Z"/><path fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="m8.6 12.2 2.3 2.3 4.5-4.7"/></g>`}
    ${headline ? `<text x="64" y="1088" font-family="${FONT}" font-size="34" fill="#D9D2FF">${escapeXml(headline)}</text>` : ""}
    <text x="64" y="1146" font-family="${FONT}" font-size="30" font-weight="600" fill="#FFD479">${escapeXml(rating)}</text>
    <text x="64" y="1192" font-family="${FONT}" font-size="26" fill="#B9B0E8">300–900 scale · proof-weighted · ${escapeXml(data.tier)}</text>
    ${chipSvg}
    <text x="836" y="1310" text-anchor="end" font-family="${FONT}" font-size="24" fill="#ffffff" fill-opacity="0.55">gritandgigs.in</text>
  </g>
</svg>`;
}

async function photoDataUri(url?: string | null): Promise<string | null> {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const type = res.headers.get("content-type") || "";
    if (!type.startsWith("image/")) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > 8 * 1024 * 1024) return null;
    const jpeg = await sharp(buf).rotate().resize(900, 820, { fit: "cover" }).jpeg({ quality: 85 }).toBuffer();
    return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
  } catch { return null; }
}

export async function renderCardPng(data: CardData): Promise<Buffer> {
  const photo = await photoDataUri(data.photoUrl);
  return sharp(Buffer.from(cardSvg(data, photo))).png({ compressionLevel: 9 }).toBuffer();
}

/** Minimal single-page PDF containing the card as a JPEG. */
export async function renderCardPdf(data: CardData): Promise<Buffer> {
  const photo = await photoDataUri(data.photoUrl);
  const jpeg = await sharp(Buffer.from(cardSvg(data, photo))).jpeg({ quality: 92, chromaSubsampling: "4:4:4" }).toBuffer();
  return buildSingleImagePdf(jpeg, CARD_W, CARD_H);
}

export function buildSingleImagePdf(jpeg: Buffer, width: number, height: number): Buffer {
  const header = Buffer.from("%PDF-1.4\n%\u00E2\u00E3\u00CF\u00D3\n", "latin1");
  const objects: Buffer[] = [
    Buffer.from("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n", "latin1"),
    Buffer.from("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n", "latin1"),
    Buffer.from(
      `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`,
      "latin1",
    ),
    Buffer.concat([
      Buffer.from(
        `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
        "latin1",
      ),
      jpeg,
      Buffer.from("\nendstream\nendobj\n", "latin1"),
    ]),
    (() => {
      const content = `q\n${width} 0 0 ${height} 0 0 cm\n/Im0 Do\nQ\n`;
      return Buffer.from(
        `5 0 obj\n<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}endstream\nendobj\n`,
        "latin1",
      );
    })(),
  ];

  const offsets: number[] = [];
  let cursor = header.length;
  for (const object of objects) {
    offsets.push(cursor);
    cursor += object.length;
  }
  const xrefStart = cursor;
  const xrefLines = [
    "xref",
    `0 ${objects.length + 1}`,
    "0000000000 65535 f ",
    ...offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n `),
    "trailer",
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    "startxref",
    String(xrefStart),
    "%%EOF",
    "",
  ];
  return Buffer.concat([header, ...objects, Buffer.from(xrefLines.join("\n"), "latin1")]);
}
