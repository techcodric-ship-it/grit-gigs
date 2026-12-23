import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  REACTION_TYPES,
  isReactionType,
  parseReaction,
  reactionAction,
  summarizeReactions,
} from "./message-reactions";

// Custom SVG message reactions (no emojis): pure toggle/summary logic is
// unit-tested directly; wiring guards are source-level, matching the rest
// of this suite (no route harness to drive requests through).

const ROOT = resolve(__dirname, "..", "..");
const routes = readFileSync(resolve(ROOT, "src", "routes", "messages.ts"), "utf8");
const schema = readFileSync(resolve(ROOT, "src", "db", "schema", "messages.ts"), "utf8");
const index = readFileSync(resolve(ROOT, "src", "index.ts"), "utf8");
const page = readFileSync(resolve(ROOT, "public", "messages.html"), "utf8");
const client = readFileSync(resolve(ROOT, "public", "assets", "messages.js"), "utf8");

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

describe("reaction keys", () => {
  it("six custom reactions, no emoji keys", () => {
    expect(REACTION_TYPES).toEqual(["love", "fire", "bolt", "star", "swap", "crown"]);
    for (const key of REACTION_TYPES) expect(isReactionType(key)).toBe(true);
    expect(isReactionType("❤️")).toBe(false);
    expect(isReactionType("like")).toBe(false);
    expect(isReactionType(42)).toBe(false);
  });

  it("parse accepts a key or an explicit clear, rejects junk", () => {
    expect(parseReaction("fire")).toEqual({ ok: true, value: "fire" });
    expect(parseReaction(null)).toEqual({ ok: true, value: null });
    expect(parseReaction("")).toEqual({ ok: true, value: null });
    expect(parseReaction("remove")).toEqual({ ok: true, value: null });
    expect(parseReaction("🔥").ok).toBe(false);
    expect(parseReaction(undefined).ok).toBe(false);
    expect(parseReaction({ reaction: "fire" }).ok).toBe(false);
  });
});

describe("one reaction per user: toggle / change / remove", () => {
  it("add when none, remove on same, change on different", () => {
    expect(reactionAction(null, "love")).toBe("add");
    expect(reactionAction(undefined, "love")).toBe("add");
    expect(reactionAction("love", "love")).toBe("remove");
    expect(reactionAction("love", "crown")).toBe("change");
    expect(reactionAction("love", null)).toBe("remove");
    expect(reactionAction(null, null)).toBe("noop");
  });
});

describe("reaction summary", () => {
  it("types in canonical order, count, mine, who entries", () => {
    const summary = summarizeReactions(
      [
        { reaction: "crown", userId: OTHER, name: "Ajith Kumar", profilePhoto: "/a.png" },
        { reaction: "love", userId: ME, name: "Amuthavanan .E", profilePhoto: null },
        { reaction: "love", userId: OTHER, name: "Ajith Kumar", profilePhoto: "/a.png" },
        { reaction: "bogus", userId: OTHER, name: "Ajith Kumar" },
      ],
      ME,
    );
    expect(summary.types).toEqual(["love", "crown"]);
    expect(summary.count).toBe(3);
    expect(summary.mine).toBe("love");
    expect(summary.entries[0]).toEqual({
      reaction: "crown",
      userId: OTHER,
      name: "Ajith Kumar",
      profilePhoto: "/a.png",
    });
  });

  it("empty stays empty", () => {
    expect(summarizeReactions([], ME)).toEqual({ types: [], count: 0, mine: null, entries: [] });
  });
});

describe("backend wiring", () => {
  it("table with unique(message,user) in schema + startup migration", () => {
    expect(schema).toContain("messageReactionsTable");
    expect(schema).toContain('unique("message_reactions_message_user_unique")');
    expect(index).toContain("CREATE TABLE IF NOT EXISTS message_reactions");
    expect(index).toContain("UNIQUE (message_id, user_id)");
  });

  it("endpoint validates participant, accepted chat, same-conversation message", () => {
    const start = routes.indexOf("/messages/conversations/:conversationId/messages/:messageId/reaction");
    expect(start).toBeGreaterThan(-1);
    const block = routes.slice(start, routes.indexOf("\nrouter.", start + 10));
    expect(block).toContain("parseReaction");
    expect(block).toContain("conversationParticipantsTable");
    expect(block).toContain("MESSAGE_REQUEST_PENDING");
    expect(block).toContain("message.conversationId !== convId");
    expect(block).toContain("reactionAction(existing?.reaction, parsed.value)");
    expect(block).toContain('emit("message:reaction"');
  });

  it("message list carries reaction summaries", () => {
    expect(routes).toContain("reactionsFor(messages.map(m => m.id), req.user!.id)");
    expect(routes).toContain("reactions: reactionSummaries.get(m.id) ?? EMPTY_REACTIONS");
  });
});

describe("client wiring", () => {
  it("custom SVG set with labels, no emoji reactions", () => {
    for (const label of ["Love", "On fire", "Energy", "Star", "Swap", "Legend"]) {
      expect(client).toContain(`label: '${label}'`);
    }
    expect(client).toContain("var REACTIONS = [");
    expect(client).toContain("<svg viewBox=");
  });

  it("long-press and right-click open the bar; swipe reply preserved", () => {
    expect(client).toContain("openReactionBar(state.row)");
    expect(client).toContain("thread.addEventListener('contextmenu'");
    expect(client).toContain("openReactionBar(row)");
    expect(client).toContain("data-rxn-reply");
    expect(client).toContain("var THRESHOLD = 56");
    expect(client).toContain("setReplyToMessage(messagesById[done.msgId])");
  });

  it("chip with count, who list, optimistic toggle, realtime socket", () => {
    expect(client).toContain("rxn-chip");
    expect(client).toContain("rxn-chip-count");
    expect(client).toContain("openReactionWho");
    expect(client).toContain("toggleReaction");
    expect(client).toContain("socket.on('message:reaction'");
    expect(page).toContain('id="message-reactions"');
    expect(page).toContain("/assets/messages\.js\?v=33");
  });
});
