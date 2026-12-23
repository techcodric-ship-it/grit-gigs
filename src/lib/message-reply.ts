// Swipe-to-reply (WhatsApp style) helpers shared by the REST routes and the
// socket send path. The snapshot is always built server-side from the stored
// original message — a client-supplied quote is never trusted.

export interface ReplySnapshot {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  hasMedia: boolean;
}

export interface ReplyTargetRow {
  id: string;
  conversationId: string;
  senderId: string;
  messageText: string | null;
  attachments: unknown;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Parses an optional replyToId: absent/empty is fine, malformed is not. */
export function parseReplyToId(
  value: unknown,
): { ok: true; value: string | null } | { ok: false; value: null } {
  if (value === undefined || value === null || value === "") {
    return { ok: true, value: null };
  }
  if (typeof value !== "string" || !UUID_RE.test(value.trim())) {
    return { ok: false, value: null };
  }
  return { ok: true, value: value.trim() };
}

/** A reply may only quote a message from the same conversation. */
export function isReplyTargetInConversation(
  target: { conversationId: string } | null | undefined,
  conversationId: string,
): boolean {
  return !!target && target.conversationId === conversationId;
}

function attachmentList(attachments: unknown): Record<string, unknown>[] {
  if (!Array.isArray(attachments)) return [];
  return attachments.filter(
    (a): a is Record<string, unknown> => !!a && typeof a === "object",
  );
}

export function replyHasMedia(attachments: unknown): boolean {
  return attachmentList(attachments).length > 0;
}

/**
 * Snippet shown in the quoted bubble / composer preview. Media-only
 * messages get an empty text plus hasMedia so the client can label them;
 * rich shares fall back to their card title instead of a raw link.
 */
export function replySnapshotText(messageText: string | null, attachments: unknown): string {
  const clean = String(messageText ?? "")
    .replace(/<svg[^>]*>[\s\S]*?<\/svg>\s*Attachment/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (clean) return clean.slice(0, 300);
  for (const a of attachmentList(attachments)) {
    if (a.type === "shared_post") {
      const title = typeof a.title === "string" ? a.title.trim() : "";
      return (title ? `Shared a post: ${title}` : "Shared a post").slice(0, 300);
    }
    if (a.type === "shared_profile") {
      const name = typeof a.name === "string" ? a.name.trim() : "";
      return (name ? `Shared a profile: ${name}` : "Shared a profile").slice(0, 300);
    }
  }
  return "";
}

export function buildReplySnapshot(target: ReplyTargetRow, senderName: string): ReplySnapshot {
  return {
    id: target.id,
    senderId: target.senderId,
    senderName: senderName.trim() || "Member",
    text: replySnapshotText(target.messageText, target.attachments),
    hasMedia: replyHasMedia(target.attachments),
  };
}
