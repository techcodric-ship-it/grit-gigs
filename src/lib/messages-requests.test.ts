import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Message requests (Reddit-style), presence, and read ticks. Source-level,
// matching the rest of this suite. The guards asserted here are the ones
// that would be easy to drop: pending gate, recipient-only accept,
// recipient-follows-sender auto-accept, grandfathered existing chats.

const ROOT = resolve(__dirname, "..", "..");
const routes = readFileSync(resolve(ROOT, "src", "routes", "messages.ts"), "utf8");
const schema = readFileSync(resolve(ROOT, "src", "db", "schema", "messages.ts"), "utf8");
const usersSchema = readFileSync(resolve(ROOT, "src", "db", "schema", "users.ts"), "utf8");
const index = readFileSync(resolve(ROOT, "src", "index.ts"), "utf8");
const socket = readFileSync(resolve(ROOT, "src", "lib", "socket.ts"), "utf8");
const notificationsPage = readFileSync(resolve(ROOT, "public", "notifications.html"), "utf8");

function routeBlock(name: string): string {
  const start = routes.indexOf(name);
  expect(start, `${name} not found in messages.ts`).toBeGreaterThan(-1);
  const end = routes.indexOf("\nrouter.", start + 10);
  return routes.slice(start, end === -1 ? routes.length : end);
}

describe("message request schema + migration", () => {
  it("conversations carry request status defaulting to accepted (grandfathered)", () => {
    expect(schema).toContain('requestStatus: text("request_status").default("accepted").notNull()');
    expect(schema).toContain('requesterId: uuid("requester_id")');
    expect(index).toContain("ALTER TABLE conversations ADD COLUMN IF NOT EXISTS request_status TEXT DEFAULT 'accepted' NOT NULL");
    expect(index).toContain("ALTER TABLE conversations ADD COLUMN IF NOT EXISTS requester_id");
  });

  it("users carry last_seen_at for presence", () => {
    expect(usersSchema).toContain('lastSeenAt: timestamp("last_seen_at")');
    expect(index).toContain("ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen_at");
  });
});

describe("starting a direct chat", () => {
  const block = routeBlock('router.post("/messages/conversations/with/:userId"');

  it("new direct chat starts pending unless auto-accepted", () => {
    expect(block).toContain('requestStatus: autoAccept ? "accepted" : "pending"');
    expect(block).toContain("recipientFollowsSender(otherId, req.user!.id)");
    expect(routes).not.toContain("isMutualFollow");
    expect(block).toMatch(/matchId \|\| orderId \|\| projectBidId/);
    expect(block).toContain('"ADMIN"');
  });

  it("first message is stored and recipient notified as a request", () => {
    expect(block).toContain("notifyMessageRequest(req, otherId, conv.id)");
    expect(routes).toContain('type: "MESSAGE_REQUEST"');
    // Notification deep-links to the conversation so Accept/Decline works inline.
    expect(routes).toContain("/messages.html?conversation=${convId}&tab=requests");
  });

  it("auto-accept only when recipient follows sender (sender following recipient is not enough)", () => {
    expect(routes).toContain("eq(communityFollowsTable.followerId, recipientId)");
    expect(routes).toContain("eq(communityFollowsTable.followingId, senderId)");
  });

  it("declined chat can be re-requested", () => {
    expect(block).toContain('requestStatus: nowAuto ? "accepted" : "pending"');
  });
});

describe("accept / decline", () => {
  it("recipient only, pending only", () => {
    expect(routes).toContain('"/messages/conversations/:conversationId/request/accept"');
    expect(routes).toContain('"/messages/conversations/:conversationId/request/decline"');
    expect(routes).toContain('"Only the recipient can answer this request"');
    expect(routes).toContain('"This request was already answered"');
    expect(routes).toContain("MESSAGE_REQUEST_ACCEPTED");
    expect(routes).toContain("message:request-accepted");
  });
});

describe("sending gate", () => {
  const block = routeBlock('router.post("/messages/conversations/:conversationId/messages"');

  it("pending: requester gets one first message, then blocked", () => {
    expect(block).toContain('code: "MESSAGE_REQUEST_PENDING"');
    expect(block).toContain("isFirstRequestMessage = true");
  });

  it("pending: recipient cannot reply before accepting", () => {
    expect(block).toContain('code: "MESSAGE_REQUEST_NOT_ACCEPTED"');
  });

  it("declined: nothing sends", () => {
    expect(block).toContain('code: "MESSAGE_REQUEST_DECLINED"');
  });

  it("socket send is gated too", () => {
    expect(socket).toContain("MESSAGE_REQUEST_PENDING");
    expect(socket).toMatch(/requestStatus !== "accepted"/);
  });
});

describe("presence + read ticks", () => {
  it("socket heartbeat maintains last_seen_at and broadcasts presence", () => {
    expect(socket).toContain("lastSeenAt: seenNow");
    expect(socket).toContain("setInterval");
    expect(socket).toContain('"user:offline", { userId, lastSeenAt:');
  });

  it("read marking emits message:read and only touches unread rows", () => {
    expect(routes).toContain('"message:read"');
    expect(routes).toMatch(/readAt\} IS NULL/);
  });

  it("conversation list exposes presence + request state + count", () => {
    expect(routes).toContain("other.isOnline");
    expect(routes).toContain("requestCount");
    expect(routes).toContain("pending_incoming");
  });
});

describe("notifications accept/decline", () => {
  it("MESSAGE_REQUEST rows render inline Accept/Decline wired to endpoints", () => {
    expect(notificationsPage).toContain("n.type === 'MESSAGE_REQUEST'");
    expect(notificationsPage).toContain("ntf-btn accept");
    expect(notificationsPage).toContain("ntf-btn decline");
    expect(notificationsPage).toContain("/request/' + (accept ? 'accept' : 'decline')");
  });
});
