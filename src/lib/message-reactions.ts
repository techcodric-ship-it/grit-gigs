// Custom message reactions (Instagram-style interaction, Grit&Gigs artwork —
// no emojis). The client draws these six as designed SVG icons; the server
// only ever stores one of these keys, one row per user per message.

export const REACTION_TYPES = ["love", "fire", "bolt", "star", "swap", "crown"] as const;
export type ReactionType = (typeof REACTION_TYPES)[number];

export const REACTION_LABELS: Record<ReactionType, string> = {
  love: "Love",
  fire: "On fire",
  bolt: "Energy",
  star: "Star",
  swap: "Swap",
  crown: "Legend",
};

export function isReactionType(value: unknown): value is ReactionType {
  return typeof value === "string" && (REACTION_TYPES as readonly string[]).includes(value);
}

/**
 * Parses a reaction request body value. A valid key toggles/changes; an
 * explicit null / "" / "remove" clears the caller's reaction; anything
 * else is rejected so junk never reaches the table.
 */
export function parseReaction(
  value: unknown,
): { ok: true; value: ReactionType | null } | { ok: false; value: null } {
  if (value === null || value === "" || value === "remove") return { ok: true, value: null };
  if (isReactionType(value)) return { ok: true, value };
  return { ok: false, value: null };
}

export type ReactionAction = "add" | "change" | "remove" | "noop";

/**
 * One reaction per user per message: tapping your current reaction removes
 * it, tapping a different one swaps it, tapping with none adds it.
 */
export function reactionAction(current: string | null | undefined, next: ReactionType | null): ReactionAction {
  if (next === null) return current ? "remove" : "noop";
  if (!current) return "add";
  if (current === next) return "remove";
  return "change";
}

export interface MessageReactionEntry {
  reaction: ReactionType;
  userId: string;
  name: string;
  profilePhoto: string | null;
}

export interface MessageReactionSummary {
  /** Distinct reaction keys present, in canonical REACTION_TYPES order. */
  types: ReactionType[];
  count: number;
  /** The viewer's own reaction, if any. */
  mine: ReactionType | null;
  /** Who reacted (for the chip tooltip / list), oldest first. */
  entries: MessageReactionEntry[];
}

export function summarizeReactions(
  rows: { reaction: string; userId: string; name?: string | null; profilePhoto?: string | null }[],
  viewerId: string,
): MessageReactionSummary {
  const entries: MessageReactionEntry[] = [];
  for (const row of rows) {
    if (!isReactionType(row.reaction)) continue;
    entries.push({
      reaction: row.reaction,
      userId: row.userId,
      name: (row.name ?? "").trim() || "Member",
      profilePhoto: row.profilePhoto ?? null,
    });
  }
  const present = new Set(entries.map((e) => e.reaction));
  const mine = entries.find((e) => e.userId === viewerId)?.reaction ?? null;
  return {
    types: REACTION_TYPES.filter((t) => present.has(t)),
    count: entries.length,
    mine,
    entries,
  };
}
