// GritScore card images replicating the REAL flip card users see on
// /score/<slug> (public/gritscore/score.html + .gs-flip in gritscore.css):
// same 340x660 ratio, same layout proportions (CSS cqw -> px at 2x), same
// template tokens for all six designs, front AND back.
//
//  - Share / OG image  : front only (680x1320)
//  - Download image    : front + back side by side on a soft backdrop
//  - PDF export        : two pages, front then back
//
// sharp is already a dependency.

import sharp from "sharp";
import type { CardTemplate, TierName } from "./config";

export interface CardItem {
  title: string;
  description?: string | null;
  role?: string | null;
  dateRange?: string | null;
  badge: string;
  badgeKind: "ok" | "link" | "warn" | "barter" | "self";
  proofLabel?: string | null;
  skills?: string[];
}

export interface CardReview {
  name: string;
  stars: number;
  comment?: string | null;
  when?: string | null;
}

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
  // Real-card back + template (all optional; sensible fallbacks applied).
  template?: CardTemplate | string | null;
  summary?: string | null;
  roles?: string[];
  checkedItems?: number;
  items?: CardItem[];
  links?: { label: string; url: string }[];
  reviews?: CardReview[];
  referees?: { name: string; relation?: string | null }[];
  updatedLabel?: string | null;
}

/** One card face, 2x the real 340x660 card. */
export const CARD_W = 680;
export const CARD_H = 1320;
/** Download composite: both faces side by side. */
export const DOWNLOAD_W = CARD_W * 2 + 96;
export const DOWNLOAD_H = CARD_H + 96;

const FONT = "DejaVu Sans, Liberation Sans, Arial, sans-serif";

// Template tokens copied from gritscore.css .gs-flip / [data-gs-template].
interface Tokens {
  accent: string; accentInk: string; frontBg: string; frontInk: string;
  frontMuted: string; frontFaint: string; photoA: string; photoB: string; photoC: string;
  brandBg: string; brandInk: string; trustBg: string; trustInk: string; monoInk: string;
  paper: string; ink: string; body: string; muted: string; line: string;
  cardBg: string; chipBg: string; chipInk: string; starEmpty: string; starFrontEmpty: string;
}
const BASE: Tokens = {
  accent: "#8B6CFF", accentInk: "#0A0A0B", frontBg: "#11182B", frontInk: "#FFFFFF",
  frontMuted: "#B9C1D9", frontFaint: "#8F99B8", photoA: "#5A4BC4", photoB: "#33296E", photoC: "#141331",
  brandBg: "rgba(17,24,43,0.55)", brandInk: "#FFFFFF", trustBg: "rgba(255,255,255,0.09)",
  trustInk: "#E6EAF6", monoInk: "rgba(255,255,255,0.20)", paper: "#F7F8FB", ink: "#11182B",
  body: "#2A3350", muted: "#5B6479", line: "#DDE1EB", cardBg: "#FFFFFF", chipBg: "#E9ECF4",
  chipInk: "#2A3350", starEmpty: "#CBD1DF", starFrontEmpty: "rgba(255,255,255,0.28)",
};
const TEMPLATES: Record<string, Partial<Tokens>> = {
  violet: { accent: "#8B6CFF", paper: "#F7F5FF" },
  gold: {
    accent: "#E2BC6B", frontBg: "#0A0A0B", frontInk: "#F6EBD0", frontMuted: "#B7A87F", frontFaint: "#8C7F5E",
    photoA: "#6B5326", photoB: "#1A1508", photoC: "#1A1508", brandBg: "rgba(10,10,11,0.55)", brandInk: "#F6EBD0",
    trustBg: "rgba(226,188,107,0.13)", trustInk: "#F6EBD0", monoInk: "rgba(246,235,208,0.18)",
    paper: "#111113", ink: "#F3E8CC", body: "#D8CCA9", muted: "#9C9072", line: "#2E2C26",
    cardBg: "#1B1B1E", chipBg: "#1B1B1E", chipInk: "#F3E8CC", starEmpty: "rgba(243,232,204,0.22)",
    starFrontEmpty: "rgba(246,235,208,0.25)",
  },
  spider: {
    accent: "#E3122D", accentInk: "#FFFFFF", frontBg: "#0B1A4A", frontMuted: "#C5CFF5", frontFaint: "#A9B6EA",
    photoA: "#E3122D", photoB: "#7A0A1A", photoC: "#0B1A4A", brandBg: "rgba(11,26,74,0.55)",
    trustBg: "rgba(255,255,255,0.14)", paper: "#0F1F57", ink: "#FFFFFF", body: "#DCE3FF",
    muted: "#B5C2F2", line: "rgba(255,255,255,0.18)", cardBg: "rgba(255,255,255,0.08)",
    chipBg: "rgba(255,255,255,0.08)", chipInk: "#FFFFFF", starEmpty: "rgba(255,255,255,0.30)",
    starFrontEmpty: "rgba(255,255,255,0.30)",
  },
  carbon: {
    accent: "#FF6A1A", frontBg: "#0C0D10", frontMuted: "#A9ADB8", frontFaint: "#8F939E",
    photoA: "#FF6A1A", photoB: "#7A2A06", photoC: "#0C0D10", brandBg: "rgba(12,13,16,0.55)",
    trustBg: "rgba(255,255,255,0.10)", trustInk: "#F2F3F5", monoInk: "rgba(255,255,255,0.16)",
    paper: "#0F1013", ink: "#FFFFFF", body: "#C9CDD8", muted: "#9A9FAD", line: "rgba(255,255,255,0.12)",
    cardBg: "rgba(255,255,255,0.05)", chipBg: "rgba(255,255,255,0.05)", chipInk: "#FFFFFF",
    starEmpty: "rgba(255,255,255,0.30)", starFrontEmpty: "rgba(255,255,255,0.30)",
  },
  space: {
    accent: "#9B8CFF", frontBg: "#070816", frontInk: "#F3F1FF", frontMuted: "#ADA9D6", frontFaint: "#8783B3",
    photoA: "#6C5BFF", photoB: "#2A1B72", photoC: "#070816", brandBg: "rgba(7,8,22,0.55)", brandInk: "#F3F1FF",
    trustBg: "rgba(155,140,255,0.16)", trustInk: "#F3F1FF", monoInk: "rgba(243,241,255,0.18)",
    paper: "#0A0B1E", ink: "#F3F1FF", body: "#CFCBF0", muted: "#9692C4", line: "rgba(155,140,255,0.22)",
    cardBg: "rgba(155,140,255,0.08)", chipBg: "rgba(155,140,255,0.08)", chipInk: "#F3F1FF",
    starEmpty: "rgba(243,241,255,0.30)", starFrontEmpty: "rgba(243,241,255,0.30)",
  },
  arctic: {
    accent: "#1E6BFF", accentInk: "#FFFFFF", frontBg: "#EAF2FA", frontInk: "#0F1D33", frontMuted: "#546885",
    frontFaint: "#64789A", photoA: "#BFE0FF", photoB: "#7FB2FF", photoC: "#2C4FC8",
    brandBg: "rgba(255,255,255,0.72)", brandInk: "#0F1D33", trustBg: "rgba(15,29,51,0.08)",
    trustInk: "#0F1D33", monoInk: "rgba(15,29,51,0.12)", paper: "#F2F7FC", ink: "#0F1D33",
    body: "#2A3A55", muted: "#566A88", line: "#D6E2F1", cardBg: "#FFFFFF", chipBg: "#FFFFFF",
    chipInk: "#0F1D33", starEmpty: "#C6D4E5", starFrontEmpty: "rgba(15,29,51,0.18)",
  },
};
function tokens(data: CardData): Tokens {
  return { ...BASE, ...(TEMPLATES[String(data.template || "violet")] || TEMPLATES.violet) };
}

function esc(value: string): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function clean(value: string): string { return String(value ?? "").replace(/\s+/g, " ").trim(); }
function truncate(value: string, max: number): string {
  const text = clean(value);
  return text.length <= max ? text : `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}
/** Rough DejaVu advance width, enough for layout decisions. */
function textW(text: string, size: number, weight = 400): number {
  const bold = weight >= 700;
  let units = 0;
  for (const ch of text) {
    if (ch === " " || ch === "." || ch === "," || ch === "'") units += 0.32;
    else if ("iljtfI|".includes(ch)) units += 0.38;
    else if ("mwMW".includes(ch)) units += 0.92;
    else if (ch >= "A" && ch <= "Z") units += bold ? 0.72 : 0.68;
    else if (ch >= "0" && ch <= "9") units += 0.62;
    else units += bold ? 0.62 : 0.56;
  }
  return units * size;
}
function wrap(value: string, size: number, maxW: number, maxLines: number, weight = 400): string[] {
  const words = clean(value).split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (textW(next, size, weight) <= maxW || !line) line = next;
    else { lines.push(line); line = word; if (lines.length === maxLines) break; }
  }
  if (lines.length < maxLines && line) lines.push(line);
  if (lines.length === maxLines) {
    const joined = lines.join(" ");
    if (joined.length < clean(value).length) {
      let last = lines[maxLines - 1]!;
      while (last && textW(`${last}…`, size, weight) > maxW) last = last.slice(0, -1).trimEnd();
      lines[maxLines - 1] = `${last}…`;
    }
  }
  return lines;
}
function initials(name: string): string {
  const words = name.replace(/[^A-Za-z\s]/g, " ").split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "G";
}
function plural(n: number, word: string): string { return n === 1 ? word : `${word}s`; }

function proTick(x: number, y: number, size: number): string {
  // Crisp seal: white halo separates it from dark/photo backgrounds, thick
  // white check stays legible at download size (was a tiny purple blob).
  const s = size / 24;
  return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${s.toFixed(3)})"><path fill="#6C3FE8" stroke="#fff" stroke-width="1.6" stroke-linejoin="round" d="M12 1.7 14.5 4l3.3-.5 1 3.2 3 1.5-1.3 3.1 1.3 3.1-3 1.5-1 3.2-3.3-.5L12 22.3 9.5 20l-3.3.5-1-3.2-3-1.5L3.5 12 2.2 8.9l3-1.5 1-3.2 3.3.5Z"/><path fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="m8.4 12.3 2.4 2.4 4.8-5"/></g>`;
}
function stars(x: number, y: number, size: number, value: number, empty: string): string {
  // Five glyphs, filled portion clipped like the real .gs-flip-stars.
  const glyphs = "★★★★★";
  const w = size * 5.15;
  const pct = Math.max(0, Math.min(1, (Number(value) || 0) / 5));
  const id = `st${Math.round(x)}_${Math.round(y)}_${Math.round(size)}`;
  return `<clipPath id="${id}"><rect x="${x}" y="${y - size}" width="${(w * pct).toFixed(1)}" height="${size * 1.4}"/></clipPath>` +
    `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" letter-spacing="1" fill="${empty}">${glyphs}</text>` +
    `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" letter-spacing="1" fill="#E8962A" clip-path="url(#${id})">${glyphs}</text>`;
}

/** Front face SVG inner content (680x1320), mirroring .gs-flip-front. */
function frontInner(data: CardData, photoDataUri?: string | null): string {
  const t = tokens(data);
  const name = truncate(data.displayName || "Grit&Gigs member", 40);
  const len = name.length;
  let nameSize = len > 26 ? 31 : len > 17 ? 39 : len > 11 ? 48 : 58; // 4.6/5.8/7/8.6 cqw
  // Keep name + tick clear of the score stamp: shrink until they fit left of it.
  while (nameSize > 26 && 48 + textW(name, nameSize, 800) * 1.09 + 12 + nameSize * 0.9 > 452) nameSize -= 2;
  const score = Math.max(300, Math.min(900, data.score || 300));
  const frac = (score - 300) / 600;
  const total = data.itemCount ?? 0;
  const checked = data.checkedItems ?? data.proofCount ?? 0;
  const confirmed = data.confirmedReferees ?? 0;
  const proofCount = data.proofCount ?? checked;
  const subline = data.headline || (data.roles?.length ? data.roles.join(" · ") : "");
  let confidence: string;
  if (!data.showScore) confidence = "Score hidden · tier shown instead";
  else if (checked >= 3) confidence = `Checked proof on ${checked} of ${total} items`;
  else if (checked === 0) confidence = "Provisional · no checked proof yet";
  else confidence = `Provisional · ${checked} of ${total} items have checked proof`;
  const scaleLine = data.showScore ? `300–900 scale · ${confidence}` : confidence;

  const photoH = Math.round(CARD_H * 0.66);
  const photo = photoDataUri
    ? `<image href="${photoDataUri}" x="0" y="0" width="${CARD_W}" height="${photoH}" preserveAspectRatio="xMidYMid slice"/>`
    : `<text x="340" y="${photoH / 2 + 92}" text-anchor="middle" font-family="${FONT}" font-size="258" font-weight="800" fill="${t.monoInk}">${esc(initials(name))}</text>`;

  // Brand pill (top 5cqw, left 6cqw)
  const brandW = 16 + 14 + textW("GritScore", 29, 700) + 44;
  const link = data.links?.[0];
  const linkLabel = link ? `${truncate(link.label || "portfolio", 18)} ↗` : "";
  const linkW = link ? textW(linkLabel, 16, 600) + 28 : 0;

  // Score stamp: smaller disc lifted up/right so its bottom clears name + tick.
  const stampR = 82;
  const stampCx = CARD_W - 24 - stampR;
  const stampCy = Math.round(CARD_H * 0.605);
  const arcR = 69;
  const circ = 2 * Math.PI * arcR;

  // Info block (padding 9cqw 7cqw 6cqw, min-height 36%)
  const x = 48;
  let y = 952; // name baseline
  const nameSvg = `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${nameSize}" font-weight="800" letter-spacing="-1" fill="${t.frontInk}">${esc(name)}</text>` +
    (data.watermark ? "" : proTick(x + textW(name, nameSize, 800) * 1.09 + 12, y - nameSize * 0.88, nameSize * 0.9));
  y += 14;
  let headSvg = "";
  if (subline) {
    const lines = wrap(subline, 27, 380, 2);
    headSvg = lines.map((l, i) => `<text x="${x}" y="${y + 30 + i * 36}" font-family="${FONT}" font-size="27" fill="${t.frontMuted}">${esc(l)}</text>`).join("");
    y += 30 + lines.length * 36;
  }
  y += 34;
  const rateSvg = data.reviewCount
    ? stars(x, y, 23, data.reviewAverage ?? 0, t.starFrontEmpty) +
      `<text x="${x + 128}" y="${y}" font-family="${FONT}" font-size="23" fill="${t.frontMuted}"><tspan font-weight="700" fill="${t.frontInk}">${Number(data.reviewAverage ?? 0).toFixed(1)}</tspan> from ${data.reviewCount} ${plural(data.reviewCount, "review")}</text>`
    : `<text x="${x}" y="${y}" font-family="${FONT}" font-size="23" fill="${t.frontFaint}">No reviews yet</text>`;
  y += 40;
  const scaleLines = wrap(scaleLine, 21, 380, 2, 600);
  const scaleSvg = scaleLines.map((l, i) =>
    `<text x="${x}" y="${y + i * 29}" font-family="${FONT}" font-size="21" font-weight="600" fill="${t.frontFaint}">${esc(l)}</text>`).join("");

  // Trust chips pinned to the bottom, like .gs-flip-bottom
  const chips = [`${total} ${plural(total, "item")}`, `${proofCount} with proof`];
  if (confirmed) chips.push(`✓ ${confirmed} referee`);
  let chipX = x;
  const chipY = CARD_H - 41 - 40;
  const chipSvg = chips.map((c) => {
    const w = textW(c, 22, 600) + 42;
    const el = `<rect x="${chipX}" y="${chipY}" width="${w.toFixed(0)}" height="40" rx="20" fill="${t.trustBg}"/><text x="${(chipX + w / 2).toFixed(0)}" y="${chipY + 27}" text-anchor="middle" font-family="${FONT}" font-size="22" font-weight="600" fill="${t.trustInk}">${esc(c)}</text>`;
    chipX += w + 14;
    return el;
  }).join("");

  return `
  <defs>
    <linearGradient id="photoGrad" x1="0" y1="0" x2="0.7" y2="1">
      <stop offset="0" stop-color="${t.photoA}"/><stop offset="0.5" stop-color="${t.photoB}"/><stop offset="1" stop-color="${t.photoC}"/>
    </linearGradient>
    <linearGradient id="photoFade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0.5" stop-color="${t.frontBg}" stop-opacity="0"/>
      <stop offset="1" stop-color="${t.frontBg}" stop-opacity="1"/>
    </linearGradient>
    <clipPath id="faceClip"><rect width="${CARD_W}" height="${CARD_H}" rx="56"/></clipPath>
  </defs>
  <g clip-path="url(#faceClip)">
    <rect width="${CARD_W}" height="${CARD_H}" fill="${t.frontBg}"/>
    <rect width="${CARD_W}" height="${photoH}" fill="url(#photoGrad)"/>
    ${photo}
    <rect width="${CARD_W}" height="${photoH}" fill="url(#photoFade)"/>
    <g>
      <rect x="41" y="34" width="${brandW.toFixed(0)}" height="50" rx="25" fill="${t.brandBg}"/>
      <circle cx="74" cy="59" r="8" fill="${t.accent}"/>
      <text x="94" y="69" font-family="${FONT}" font-size="29" font-weight="700" fill="${t.brandInk}">GritScore</text>
    </g>
    ${link ? `<g><rect x="${CARD_W - 41 - linkW}" y="38" width="${linkW.toFixed(0)}" height="36" rx="18" fill="${t.trustBg}"/><text x="${CARD_W - 41 - linkW / 2}" y="62" text-anchor="middle" font-family="${FONT}" font-size="16" font-weight="600" fill="${t.trustInk}">${esc(linkLabel)}</text></g>` : ""}
    ${data.watermark ? `<text x="${CARD_W - 41}" y="112" text-anchor="end" font-family="${FONT}" font-size="19" font-weight="700" fill="${t.frontFaint}">Grit&amp;Gigs · free card</text>` : ""}
    <g>
      <circle cx="${stampCx}" cy="${stampCy}" r="${stampR}" fill="#FFFFFF"/>
      <circle cx="${stampCx}" cy="${stampCy}" r="${arcR}" fill="none" stroke="#E3E6EF" stroke-width="13"/>
      <circle cx="${stampCx}" cy="${stampCy}" r="${arcR}" fill="none" stroke="${t.accent}" stroke-width="13" stroke-linecap="round"
        stroke-dasharray="${(frac * circ).toFixed(1)} ${circ.toFixed(1)}" transform="rotate(-90 ${stampCx} ${stampCy})"/>
      ${data.showScore
        ? `<text x="${stampCx}" y="${stampCy + 21}" text-anchor="middle" font-family="${FONT}" font-size="62" font-weight="800" letter-spacing="-2" fill="#11182B">${score}</text>
           <text x="${stampCx}" y="${stampCy + 50}" text-anchor="middle" font-family="${FONT}" font-size="18" font-weight="600" fill="#5B6479">of 900</text>`
        : `<text x="${stampCx}" y="${stampCy + 16}" text-anchor="middle" font-family="${FONT}" font-size="41" font-weight="800" fill="#11182B">${esc(truncate(String(data.tier), 10))}</text>
           <text x="${stampCx}" y="${stampCy + 50}" text-anchor="middle" font-family="${FONT}" font-size="18" font-weight="600" fill="#5B6479">tier</text>`}
    </g>
    ${nameSvg}
    ${headSvg}
    ${rateSvg}
    ${scaleSvg}
    ${chipSvg}
  </g>`;
}

const BADGE: Record<CardItem["badgeKind"], { bg: string; ink: string }> = {
  ok: { bg: "#DDF3E8", ink: "#0F6A45" },
  link: { bg: "#E1E7FF", ink: "#2A43B0" },
  warn: { bg: "#FFF1D6", ink: "#8A5A00" },
  barter: { bg: "#E3F4FA", ink: "#1F6E8C" },
  self: { bg: "#E9ECF4", ink: "#5B6479" },
};

/** Back face SVG inner content (680x1320), mirroring .gs-flip-back. */
function backInner(data: CardData): string {
  const t = tokens(data);
  const name = truncate(data.displayName || "Grit&Gigs member", 34);
  const total = data.itemCount ?? 0;
  const checked = data.checkedItems ?? data.proofCount ?? 0;
  const confirmed = data.confirmedReferees ?? 0;
  const x = 41;
  const w = CARD_W - x * 2;
  const parts: string[] = [];
  let y = 34; // top padding 5cqw

  // Header: name + tick, roles/verification, tier pill
  const tierLabel = String(data.tier || "Starter");
  const tierW = textW(tierLabel, 22, 700) + 44;
  parts.push(`<rect x="${CARD_W - x - tierW}" y="${y}" width="${tierW.toFixed(0)}" height="42" rx="21" fill="${t.accent}"/><text x="${CARD_W - x - tierW / 2}" y="${y + 29}" text-anchor="middle" font-family="${FONT}" font-size="22" font-weight="700" fill="${t.accentInk}">${esc(tierLabel)}</text>`);
  const nameSize = name.length > 22 ? 32 : 41; // 6cqw, stepped down for long names
  parts.push(`<text x="${x}" y="${y + 38}" font-family="${FONT}" font-size="${nameSize}" font-weight="800" letter-spacing="-1" fill="${t.ink}">${esc(name)}</text>` +
    (data.watermark ? "" : proTick(x + textW(name, nameSize, 800) * 1.09 + 10, y + 38 - nameSize * 0.88, nameSize * 0.9)));
  const sub = data.roles?.length ? data.roles.join(" · ") : (data.verification || "Self-reported");
  parts.push(`<text x="${x}" y="${y + 72}" font-family="${FONT}" font-size="22" fill="${t.muted}">${esc(truncate(sub, 44))}</text>`);
  y += 96;

  // Stats row
  const statW = (w - 28) / 3;
  const stats: [number, string][] = [
    [total, plural(total, "item")],
    [checked, "checked"],
    [confirmed, plural(confirmed, "referee")],
  ];
  stats.forEach(([n, label], i) => {
    const sx = x + i * (statW + 14);
    parts.push(`<rect x="${sx}" y="${y}" width="${statW}" height="86" rx="23" fill="${t.cardBg}" stroke="${t.line}"/>` +
      `<text x="${sx + statW / 2}" y="${y + 42}" text-anchor="middle" font-family="${FONT}" font-size="33" font-weight="800" fill="${t.ink}">${n}</text>` +
      `<text x="${sx + statW / 2}" y="${y + 68}" text-anchor="middle" font-family="${FONT}" font-size="18" fill="${t.muted}">${esc(label)}</text>`);
  });
  y += 86 + 14;

  const section = (label: string, right = "") => {
    parts.push(`<text x="${x}" y="${y + 24}" font-family="${FONT}" font-size="24" font-weight="700" fill="${t.ink}">${esc(label)}</text>` +
      (right ? `<text x="${CARD_W - x}" y="${y + 24}" text-anchor="end" font-family="${FONT}" font-size="20" fill="${t.muted}">${esc(right)}</text>` : ""));
    y += 24 + 10;
  };
  const FOOT_TOP = CARD_H - 152; // tag + foot pinned at the bottom

  if (data.summary && y < FOOT_TOP - 260) {
    section("About");
    const lines = wrap(data.summary, 20, w, 3);
    lines.forEach((l, i) => parts.push(`<text x="${x}" y="${y + 22 + i * 30}" font-family="${FONT}" font-size="20" fill="${t.body}">${esc(l)}</text>`));
    y += lines.length * 30 + 12;
  }

  // How proof stacks up
  section("How proof stacks up");
  const bars: [string, number, string][] = [
    ["Self-reported only", Math.max(total - checked, 0), "#5B6479"],
    ["Evidence checked", checked, "#3C5BDB"],
    ["Referee confirmed", confirmed, "#1B8458"],
  ];
  for (const [label, n, color] of bars) {
    const pct = total ? Math.min(n, total) / total : 0;
    parts.push(`<text x="${x}" y="${y + 20}" font-family="${FONT}" font-size="22" fill="${t.muted}">${esc(label)}</text>` +
      `<text x="${CARD_W - x}" y="${y + 20}" text-anchor="end" font-family="${FONT}" font-size="22" font-weight="700" fill="${t.ink}">${n}</text>` +
      `<rect x="${x}" y="${y + 30}" width="${w}" height="14" rx="7" fill="${t.line}"/>` +
      (pct > 0 ? `<rect x="${x}" y="${y + 30}" width="${Math.max(14, w * pct).toFixed(0)}" height="14" rx="7" fill="${color}"/>` : ""));
    y += 52;
  }
  y += 4;

  if (data.referees?.length && y < FOOT_TOP - 200) {
    section("Referee confirmed");
    const label = data.referees.map((r) => `${r.name}${r.relation ? ` · ${r.relation}` : ""} ✓`).join("   ");
    parts.push(`<text x="${x}" y="${y + 22}" font-family="${FONT}" font-size="20" fill="${t.body}">${esc(truncate(label, 52))}</text>`);
    y += 40;
  }

  // Scored work (latest first, as many as fit above the footer)
  section("Scored work", "latest first");
  const items: CardItem[] = data.items?.length
    ? data.items
    : (data.proofItems || []).map((p) => ({ title: p.title, badge: p.label, badgeKind: "link" as const }));
  if (!items.length) {
    parts.push(`<text x="${x}" y="${y + 22}" font-family="${FONT}" font-size="21" fill="${t.muted}">No work items yet.</text>`);
    y += 40;
  }
  for (const item of items.slice(0, 4)) {
    const descLines = item.description ? wrap(item.description, 20, w - 38, 2) : [];
    const meta = [item.role, item.dateRange].filter(Boolean).join(" · ");
    const boxH = 58 + (meta ? 26 : 0) + descLines.length * 29 + (item.proofLabel ? 28 : 0);
    if (y + boxH > FOOT_TOP - 175) break;
    const badge = BADGE[item.badgeKind] || BADGE.self;
    const badgeW = textW(item.badge, 19, 700) + 32;
    parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${boxH}" rx="23" fill="${t.cardBg}" stroke="${t.line}"/>`);
    const titleLines = wrap(item.title, 24, w - badgeW - 60, 1, 700);
    parts.push(`<text x="${x + 19}" y="${y + 36}" font-family="${FONT}" font-size="24" font-weight="700" fill="${t.ink}">${esc(titleLines[0] || "")}</text>`);
    parts.push(`<rect x="${CARD_W - x - 19 - badgeW}" y="${y + 14}" width="${badgeW.toFixed(0)}" height="34" rx="17" fill="${badge.bg}"/><text x="${CARD_W - x - 19 - badgeW / 2}" y="${y + 37}" text-anchor="middle" font-family="${FONT}" font-size="19" font-weight="700" fill="${badge.ink}">${esc(item.badge)}</text>`);
    let iy = y + 36;
    if (meta) { iy += 28; parts.push(`<text x="${x + 19}" y="${iy}" font-family="${FONT}" font-size="20" fill="${t.muted}">${esc(truncate(meta, 48))}</text>`); }
    for (const l of descLines) { iy += 29; parts.push(`<text x="${x + 19}" y="${iy}" font-family="${FONT}" font-size="20" fill="${t.body}">${esc(l)}</text>`); }
    if (item.proofLabel) { iy += 30; parts.push(`<text x="${x + 19}" y="${iy}" font-family="${FONT}" font-size="19" font-weight="700" fill="#2A43B0">↗ Open ${esc(truncate(item.proofLabel, 30))}</text>`); }
    y += boxH + 12;
  }

  // Reviews
  if (y < FOOT_TOP - 130) {
    const right = data.reviewCount
      ? `★ ${Number(data.reviewAverage ?? 0).toFixed(1)} from ${data.reviewCount}`
      : "None yet";
    section("Reviews", right);
    const review = data.reviews?.[0];
    if (review) {
      const commentLines = review.comment ? wrap(`“${review.comment}”`, 20, w - 36, 2) : [];
      const boxH = 58 + commentLines.length * 28 + (review.when ? 26 : 0);
      if (y + boxH <= FOOT_TOP - 8) {
        parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${boxH}" rx="23" fill="${t.cardBg}" stroke="${t.line}"/>`);
        parts.push(`<text x="${x + 18}" y="${y + 34}" font-family="${FONT}" font-size="20" font-weight="700" fill="${t.ink}">${esc(truncate(review.name, 26))}</text>`);
        parts.push(stars(CARD_W - x - 116, y + 34, 19, review.stars, t.starEmpty));
        let ry = y + 34;
        for (const l of commentLines) { ry += 28; parts.push(`<text x="${x + 18}" y="${ry}" font-family="${FONT}" font-size="20" fill="${t.body}">${esc(l)}</text>`); }
        if (review.when) parts.push(`<text x="${x + 18}" y="${ry + 26}" font-family="${FONT}" font-size="17" fill="${t.muted}">${esc(review.when)}</text>`);
        y += boxH + 14;
      }
    } else {
      parts.push(`<text x="${x}" y="${y + 22}" font-family="${FONT}" font-size="21" fill="${t.muted}">No reviews yet.</text>`);
      y += 40;
    }
  }

  // Skills shown
  if (data.skills?.length && y < FOOT_TOP - 96) {
    section("Skills shown");
    let sx = x;
    let sy = y;
    for (const skill of data.skills.slice(0, 8)) {
      const label = truncate(skill, 22);
      const chipW = textW(label, 20, 500) + 36;
      if (sx + chipW > CARD_W - x) { sx = x; sy += 48; if (sy > FOOT_TOP - 48) break; }
      parts.push(`<rect x="${sx}" y="${sy}" width="${chipW.toFixed(0)}" height="38" rx="19" fill="${t.chipBg}"/><text x="${sx + chipW / 2}" y="${sy + 26}" text-anchor="middle" font-family="${FONT}" font-size="20" fill="${t.chipInk}">${esc(label)}</text>`);
      sx += chipW + 11;
    }
    y = sy + 48;
  }

  // Tag + footer pinned to the bottom, like the real back
  parts.push(`<line x1="${x}" y1="${FOOT_TOP}" x2="${CARD_W - x}" y2="${FOOT_TOP}" stroke="${t.line}" stroke-dasharray="5 5"/>`);
  const tagLines = wrap("Evidence beats claims. Not a hiring verdict. Just receipts, scored.", 19, w, 2);
  tagLines.forEach((l, i) => parts.push(`<text x="${x}" y="${FOOT_TOP + 32 + i * 27}" font-family="${FONT}" font-size="19" fill="${t.muted}">${esc(l)}</text>`));
  parts.push(`<text x="${x}" y="${CARD_H - 34}" font-family="${FONT}" font-size="19" fill="${t.muted}">Updated ${esc(data.updatedLabel || "recently")}</text>`);
  parts.push(`<text x="${CARD_W - x}" y="${CARD_H - 34}" text-anchor="end" font-family="${FONT}" font-size="19" fill="${t.muted}">grit&amp;gigs${data.watermark ? " · free card" : ""}</text>`);

  return `
  <defs>
    <radialGradient id="backGlow" cx="1" cy="0" r="0.9">
      <stop offset="0" stop-color="${t.accent}" stop-opacity="0.22"/>
      <stop offset="0.6" stop-color="${t.accent}" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="backClip"><rect width="${CARD_W}" height="${CARD_H}" rx="56"/></clipPath>
  </defs>
  <g clip-path="url(#backClip)">
    <rect width="${CARD_W}" height="${CARD_H}" fill="${t.paper}"/>
    <rect width="${CARD_W}" height="${CARD_H}" fill="url(#backGlow)"/>
    ${parts.join("\n    ")}
  </g>`;
}

export function cardFrontSvg(data: CardData, photoDataUri?: string | null): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">${frontInner(data, photoDataUri)}</svg>`;
}
export function cardBackSvg(data: CardData): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_W}" height="${CARD_H}" viewBox="0 0 ${CARD_W} ${CARD_H}">${backInner(data)}</svg>`;
}
/** Back-compat: the share image is the front face. */
export function cardSvg(data: CardData, photoDataUri?: string | null): string {
  return cardFrontSvg(data, photoDataUri);
}
/** Download image: the real card, front and back side by side. */
export function cardDownloadSvg(data: CardData, photoDataUri?: string | null): string {
  const pad = 48;
  const gap = 48;
  const w = pad * 2 + CARD_W * 2 + gap;
  const h = pad * 2 + CARD_H;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="#F1EEFA"/>
  <g transform="translate(${pad} ${pad})">${frontInner(data, photoDataUri)}</g>
  <g transform="translate(${pad + CARD_W + gap} ${pad})">${backInner(data)}</g>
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
    const jpeg = await sharp(buf).rotate()
      .resize(CARD_W, Math.round(CARD_H * 0.66), { fit: "cover", position: "top" })
      .jpeg({ quality: 85 }).toBuffer();
    return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
  } catch { return null; }
}

/** Share / OG image: front face only. */
export async function renderCardPng(data: CardData): Promise<Buffer> {
  const photo = await photoDataUri(data.photoUrl);
  return sharp(Buffer.from(cardFrontSvg(data, photo))).png({ compressionLevel: 6 }).toBuffer();
}

/** Download image: front + back of the real card in one PNG. */
export async function renderCardDownloadPng(data: CardData): Promise<Buffer> {
  const photo = await photoDataUri(data.photoUrl);
  return sharp(Buffer.from(cardDownloadSvg(data, photo))).png({ compressionLevel: 6 }).toBuffer();
}

/** PDF export: page 1 front, page 2 back — the real card both sides. */
export async function renderCardPdf(data: CardData): Promise<Buffer> {
  const photo = await photoDataUri(data.photoUrl);
  const [front, back] = await Promise.all([
    sharp(Buffer.from(cardFrontSvg(data, photo))).jpeg({ quality: 92, chromaSubsampling: "4:4:4" }).toBuffer(),
    sharp(Buffer.from(cardBackSvg(data))).jpeg({ quality: 92, chromaSubsampling: "4:4:4" }).toBuffer(),
  ]);
  return buildImagePdf([
    { jpeg: front, width: CARD_W, height: CARD_H },
    { jpeg: back, width: CARD_W, height: CARD_H },
  ]);
}

export function buildImagePdf(pages: { jpeg: Buffer; width: number; height: number }[]): Buffer {
  const header = Buffer.from("%PDF-1.4\n%\u00E2\u00E3\u00CF\u00D3\n", "latin1");
  // Object layout: 1 catalog, 2 pages, then per page: page, image, content.
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  const objects: Buffer[] = [
    Buffer.from("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n", "latin1"),
    Buffer.from(`2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>\nendobj\n`, "latin1"),
  ];
  pages.forEach((page, i) => {
    const pageObj = 3 + i * 3;
    const imageObj = pageObj + 1;
    const contentObj = pageObj + 2;
    objects.push(Buffer.from(
      `${pageObj} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.width} ${page.height}] /Resources << /XObject << /Im${i} ${imageObj} 0 R >> >> /Contents ${contentObj} 0 R >>\nendobj\n`,
      "latin1",
    ));
    objects.push(Buffer.concat([
      Buffer.from(
        `${imageObj} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`,
        "latin1",
      ),
      page.jpeg,
      Buffer.from("\nendstream\nendobj\n", "latin1"),
    ]));
    const content = `q\n${page.width} 0 0 ${page.height} 0 0 cm\n/Im${i} Do\nQ\n`;
    objects.push(Buffer.from(
      `${contentObj} 0 obj\n<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}endstream\nendobj\n`,
      "latin1",
    ));
  });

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

export function buildSingleImagePdf(jpeg: Buffer, width: number, height: number): Buffer {
  return buildImagePdf([{ jpeg, width, height }]);
}
