/**
 * Instagram-style comment threading rules, kept pure so they can be unit
 * tested without a database. The community routes own the queries; this
 * module owns the two decisions that are easy to get wrong:
 *
 * 1. Where a reply attaches. Threads are one level deep, so replying to a
 *    reply attaches the new comment to that reply's top-level parent (the
 *    "@name" prefill in the composer is what shows who was answered).
 * 2. How a page of top-level comments is nested with its replies.
 */

export interface CommentParentRef {
  id: string;
  postId: string;
  parentId: string | null;
}

export type ResolveCommentParentResult =
  | { ok: true; parentId: string | null }
  | { ok: false; status: number; message: string };

/**
 * Validate a requested parent for a new comment on `postId`.
 * `parent` is the row the caller looked up for `requestedParentId`
 * (null when no such comment exists).
 */
export function resolveCommentParent(
  requestedParentId: string | null | undefined,
  parent: CommentParentRef | null | undefined,
  postId: string,
): ResolveCommentParentResult {
  if (!requestedParentId) return { ok: true, parentId: null };
  if (!parent || parent.id !== requestedParentId) {
    return { ok: false, status: 404, message: "Comment not found" };
  }
  if (parent.postId !== postId) {
    return { ok: false, status: 400, message: "Parent comment belongs to another post" };
  }
  // One level only: a reply to a reply joins the same thread.
  return { ok: true, parentId: parent.parentId ?? parent.id };
}

export interface ThreadableComment {
  id: string;
  parentId: string | null;
  createdAt: Date | string;
}

/**
 * Attach replies under their top-level parent, oldest first (Instagram
 * order inside a thread), and stamp each parent with its replyCount.
 * Replies whose parent is not on this page are dropped, never promoted
 * to top-level comments of their own.
 */
export function nestCommentReplies<T extends ThreadableComment>(
  topLevel: T[],
  replies: T[],
): (T & { replyCount: number; replies: T[] })[] {
  const byParent = new Map<string, T[]>();
  const sorted = [...replies].sort((a, b) => {
    const at = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    return at !== 0 ? at : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  for (const reply of sorted) {
    if (!reply.parentId) continue;
    const bucket = byParent.get(reply.parentId);
    if (bucket) bucket.push(reply);
    else byParent.set(reply.parentId, [reply]);
  }
  return topLevel.map((comment) => {
    const own = byParent.get(comment.id) ?? [];
    return { ...comment, replyCount: own.length, replies: own };
  });
}
