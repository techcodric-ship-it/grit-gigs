export const DAILY_DROP_SLOTS = 20;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function istDateKey(now = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}
export function addDaysKey(key: string, days: number): string {
  const d = new Date(`${key}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
/** 9:00 AM Asia/Kolkata on the given YYYY-MM-DD date, as a UTC instant. */
export function dropRevealAt(key: string): Date {
  return new Date(`${key}T03:30:00.000Z`);
}
export function nextDropDateKey(now = new Date()): string {
  const today = istDateKey(now);
  return now.getTime() < dropRevealAt(today).getTime() ? today : addDaysKey(today, 1);
}
export function nextDropAt(now = new Date()): Date {
  return dropRevealAt(nextDropDateKey(now));
}

const GROUPS: string[][] = [
  ["logo", "brand", "branding", "identity"],
  ["website", "web", "landing", "frontend", "developer", "development", "coding", "code"],
  ["video", "reel", "reels", "clip", "clips", "edit", "editing", "editor", "thumbnail"],
  ["write", "writing", "copy", "copywriting", "content", "blog", "caption", "captions"],
  ["design", "designer", "graphic", "poster", "ui", "ux", "figma"],
  ["social", "instagram", "marketing", "seo", "ads"],
  ["resume", "cv", "profile", "linkedin", "portfolio"],
  ["photo", "photography", "photographer", "shoot"],
  ["app", "android", "ios", "mobile"],
  ["data", "excel", "sheet", "sheets", "analytics"],
];
const STOP = new Set(["i", "can", "a", "an", "the", "for", "and", "with", "help", "need", "want", "small", "clean", "simple", "make", "build", "create"]);
export function skillTokens(s: string): Set<string> {
  const words = String(s || "").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w));
  const out = new Set(words);
  for (const g of GROUPS) if (g.some((w) => out.has(w))) g.forEach((w) => out.add(w));
  return out;
}
function overlap(a: string, b: string): number {
  const aa = skillTokens(a), bb = skillTokens(b);
  let n = 0;
  for (const w of aa) if (bb.has(w)) n++;
  return n;
}
export interface DropCandidate { id: string; userId: string; offer: string; need: string; isPriority?: boolean; createdAt?: Date | string }
export function complementaryScore(a: DropCandidate, b: DropCandidate): number {
  const one = overlap(a.offer, b.need);
  const two = overlap(b.offer, a.need);
  if (!one || !two) return 0;
  return one + two;
}
/** Deterministic greedy pairing. Priority (Pro) entries are considered first,
 * then earliest joiners; a pair needs a real two-way Offer/Need fit. */
export function pairDailyDrop<T extends DropCandidate>(entries: T[]): Array<[T, T]> {
  const sorted = [...entries].sort((a, b) =>
    Number(!!b.isPriority) - Number(!!a.isPriority) ||
    new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime() ||
    a.id.localeCompare(b.id));
  const used = new Set<string>();
  const pairs: Array<[T, T]> = [];
  for (const a of sorted) {
    if (used.has(a.id)) continue;
    let best: T | null = null, bestScore = 0;
    for (const b of sorted) {
      if (b.id === a.id || b.userId === a.userId || used.has(b.id)) continue;
      const s = complementaryScore(a, b);
      if (s > bestScore) { best = b; bestScore = s; }
    }
    if (best) { used.add(a.id); used.add(best.id); pairs.push([a, best]); }
  }
  return pairs;
}
export function computeStreak(dateKeys: string[], todayKey: string): number {
  const set = new Set(dateKeys);
  let cursor = set.has(todayKey) ? todayKey : addDaysKey(todayKey, -1);
  let streak = 0;
  while (set.has(cursor)) { streak++; cursor = addDaysKey(cursor, -1); }
  return streak;
}
