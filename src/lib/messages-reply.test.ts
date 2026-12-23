import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  buildReplySnapshot,
  isReplyTargetInConversation,
  parseReplyToId,
  replySnapshotText,
} from "./message-reply";

// Swipe-to-reply (WhatsApp style) for Messages only. Pure validation logic
// is unit-tested directly; wiring guards are source-level, matching the
// rest of this suite (no route harness to drive requests through).

const ROOT = resolve(__dirname, "..", "..");
const routes = readFileSync(resolve(ROOT, "src", "routes", "messages.ts"), "utf8");
const schema = readFileSync(resolve(ROOT, "src", "db", "schema", "messages.ts"), "utf8");
const index = readFileSync(resolve(ROOT, "src", "index.ts"), "utf8");
const socket = readFileSync(resolve(ROOT, "src", "lib", "socket.ts"), "utf8");
const page = readFileSync(resolve(ROOT, "public", "messages.html"), "utf8");
const client = readFileSync(resolve(ROOT, "public", "assets", "messages.js"), "utf8");

const CONV = "11111111-1111-4111-8111-111111111111";
const OTHER_CONV = "22222222-2222-4222-8222-222222222222";
const MSG = "33333333-3333-4333-8333-333333333333";
const SENDER = "44444444-4444-4444-8444-444444444444";

function routeBlock(name: string): string {
  const start = routes.indexOf(name);
  expect(start, `${name} not found in messages.ts`).toBeGreaterThan(-1);
  const end = routes.indexOf("\nrouter.", start + 10);
  return routes.slice(start, end === -1 ? routes.length : end);
}

describe("reply target validation", () => {
  it("absent replyToId is a normal message", () => {
    expect(parseReplyToId(undefined)).toEqual({ ok: true, value: null });
    expect(parseReplyToId(null)).toEqual({ ok: true, value: null });
    expect(parseReplyToId("")).toEqual({ ok: true, value: null });
  });

  it("accepts a uuid and rejects anything else", () => {
    expect(parseReplyToId(MSG)).toEqual({ ok: true, value: MSG });
    expect(parseReplyToId("not-a-uuid").ok).toBe(false);
    expect(parseReplyToId(42).ok).toBe(false);
    expect(parseReplyToId({ id: MSG }).ok).toBe(false);
  });

  it("only same-conversation messages can be quoted", () => {
    expect(isReplyTargetInConversation({ conversationId: CONV }, CONV)).toBe(true);
    expect(isReplyTargetInConversation({ conversationId: OTHER_CONV }, CONV)).toBe(false);
    expect(isReplyTargetInConversation(null, CONV)).toBe(false);
    expect(isReplyTargetInConversation(undefined, CONV)).toBe(false);
  });
});

describe("reply snapshot", () => {
  it("carries id, sender, snippet and media flag", () => {
    const snap = buildReplySnapshot(
      { id: MSG, conversationId: CONV, senderId: SENDER, messageText: "  hello   there ", attachments: [] },
      "Emma C.",
    );
    expect(snap).toEqual({
      id: MSG,
      senderId: SENDER,
      senderName: "Emma C.",
      text: "hello there",
      hasMedia: false,
    });
  });

  it("media-only messages get empty text + hasMedia for the client label", () => {
    const snap = buildReplySnapshot(
      { id: MSG, conversationId: CONV, senderId: SENDER, messageText: "", attachments: [{ url: "/x.png", type: "image/png" }] },
      "",
    );
    expect(snap.text).toBe("");
    expect(snap.hasMedia).toBe(true);
    expect(snap.senderName).toBe("Member");
  });

  it("shared cards quote their title, never a raw link", () => {
    expect(
      replySnapshotText("", [{ type: "shared_post", title: "Logo design", url: "/explore.html?post=1" }]),
    ).toBe("Shared a post: Logo design");
    expect(replySnapshotText("", [{ type: "shared_profile", name: "Emma C." }])).toBe(
      "Shared a profile: Emma C.",
    );
  });

  it("snippet is capped", () => {
    expect(replySnapshotText("x".repeat(1000), []).length).toBe(300);
  });
});

describe("schema + startup migration", () => {
  it("messages.reply_to_id self-references with SET NULL", () => {
    expect(schema).toContain('replyToId: uuid("reply_to_id")');
    expect(schema).toContain('onDelete: "set null"');
    expect(index).toContain(
      "ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to_id UUID REFERENCES messages(id) ON DELETE SET NULL",
    );
  });
});

describe("send + list payloads", () => {
  const send = routeBlock('router.post("/messages/conversations/:conversationId/messages"');
  const list = routeBlock('router.get("/messages/conversations/:conversationId/messages"');

  it("validates the target after membership and the request gate", () => {
    expect(send).toContain("parseReplyToId(body.replyToId)");
    expect(send).toContain('code: "REPLY_TARGET_INVALID"');
    expect(send).toContain('code: "REPLY_TARGET_NOT_FOUND"');
    expect(send).toContain("isReplyTargetInConversation(target, convId)");
    // Gate first: pending/declined chats reject replies like normal sends.
    expect(send.indexOf("MESSAGE_REQUEST_PENDING")).toBeLessThan(
      send.indexOf("isReplyTargetInConversation"),
    );
    expect(send.indexOf("isGroupMember")).toBeLessThan(
      send.indexOf("isReplyTargetInConversation"),
    );
  });

  it("stores replyToId and returns the snapshot in response + socket", () => {
    expect(send).toContain("replyToId: replyTarget?.id ?? null");
    expect(send).toContain("const messagePayload = { ...message, replyTo: replySnapshot }");
    expect(send).toContain('emit("message:new", { ...messagePayload, sender })');
    expect(send).toContain("data: { message: messagePayload }");
  });

  it("list payload includes the snapshot, scoped to the conversation", () => {
    expect(list).toContain("replySnapshotsFor(messages, convId)");
    expect(list).toContain("replyTo: m.replyToId ? replySnapshots.get(m.replyToId) ?? null : null");
    expect(routes).toContain("eq(messagesTable.conversationId, conversationId)");
  });

  it("socket send validates and emits the same snapshot", () => {
    expect(socket).toContain("parseReplyToId(replyToId)");
    expect(socket).toContain("isReplyTargetInConversation(target, conversationId)");
    expect(socket).toContain("replyToId: parsedReply.value");
    expect(socket).toContain("replyTo: replySnapshot");
    // Request gate still runs before the reply is accepted.
    const handler = socket.slice(socket.indexOf('socket.on("message:send"'));
    expect(handler.indexOf("MESSAGE_REQUEST_PENDING")).toBeLessThan(
      handler.indexOf("isReplyTargetInConversation"),
    );
  });
});

describe("messages client", () => {
  it("swipe, hover button, long-press and threshold are wired", () => {
    expect(client).toContain("wireReplyGestures()");
    expect(client).toContain("var THRESHOLD = 56");
    expect(client).toContain("swipe-reply-ico");
    expect(client).toContain("data-reply-id");
    expect(client).toContain("longPressTimer");
    expect(page).toContain("@media (hover:hover) and (pointer:fine)");
    expect(page).toContain(".msg-row:hover .msg-reply-btn");
  });

  it("composer preview with cancel, quote bubble, tap-to-scroll", () => {
    expect(page).toContain('id="replyPreview"');
    expect(client).toContain("reply-preview-x");
    expect(client).toContain("clearReplyTo()");
    expect(client).toContain("msg-quote");
    expect(client).toContain("data-quote-id");
    expect(client).toContain("scrollToQuotedMessage");
    expect(client).toContain("msg-highlight");
  });

  it("desktop hover button stays reachable across the gap", () => {
    expect(page).toContain(".msg-reply-btn::after");
    expect(page).toContain(".msg-row.mine .msg-reply-btn::after");
    expect(client).toContain("closest('.msg-reply-btn') || e.target.closest('.msg-react-btn')");
  });

  it("send carries replyToId and respects the request gate", () => {
    expect(client).toContain("payload.replyToId = reply.id");
    expect(client).toContain("reqStatus(activeConv) === 'accepted'");
    expect(page).toContain("/assets/messages\.js\?v=36");
  });
});
