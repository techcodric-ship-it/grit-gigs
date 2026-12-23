import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { resolveCommentParent, nestCommentReplies } from "./community-comments";

// Instagram-style post comments: one-level reply threads + comment likes.
// The threading rules are unit-tested for real; the route/UI wiring is
// asserted structurally, matching the rest of this suite (no route harness).

const ROOT = resolve(__dirname, "..", "..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const ROUTES = read("src/routes/community.ts");
const SCHEMA = read("src/db/schema/community.ts");
const INDEX = read("src/index.ts");
const FEED_APP = read("public/assets/feed-app.js");
const CSS = read("public/assets/feed.css");

describe("resolveCommentParent", () => {
  const postId = "post-1";

  it("treats no parent as a top-level comment", () => {
    expect(resolveCommentParent(null, null, postId)).toEqual({ ok: true, parentId: null });
    expect(resolveCommentParent(undefined, undefined, postId)).toEqual({ ok: true, parentId: null });
    expect(resolveCommentParent("", null, postId)).toEqual({ ok: true, parentId: null });
  });

  it("attaches a reply to its top-level parent", () => {
    const parent = { id: "c1", postId, parentId: null };
    expect(resolveCommentParent("c1", parent, postId)).toEqual({ ok: true, parentId: "c1" });
  });

  it("re-points a reply-to-a-reply at the top parent (one level only)", () => {
    const reply = { id: "c2", postId, parentId: "c1" };
    expect(resolveCommentParent("c2", reply, postId)).toEqual({ ok: true, parentId: "c1" });
  });

  it("rejects a parent that does not exist", () => {
    const r = resolveCommentParent("missing", null, postId);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.status).toBe(404);
  });

  it("rejects a parent from another post", () => {
    const parent = { id: "c1", postId: "post-2", parentId: null };
    const r = resolveCommentParent("c1", parent, postId);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.status).toBe(400);
  });
});

describe("nestCommentReplies", () => {
  const at = (s: number) => new Date(1_700_000_000_000 + s * 1000);
  const top: { id: string; parentId: string | null; createdAt: Date }[] = [
    { id: "a", parentId: null, createdAt: at(30) },
    { id: "b", parentId: null, createdAt: at(20) },
  ];

  it("nests replies oldest-first with a replyCount", () => {
    const replies = [
      { id: "a2", parentId: "a", createdAt: at(50) },
      { id: "a1", parentId: "a", createdAt: at(40) },
    ];
    const [a, b] = nestCommentReplies(top, replies);
    expect(a.replyCount).toBe(2);
    expect(a.replies.map((r) => r.id)).toEqual(["a1", "a2"]);
    expect(b.replyCount).toBe(0);
    expect(b.replies).toEqual([]);
  });

  it("drops replies whose parent is not on the page", () => {
    const [a] = nestCommentReplies(top, [{ id: "x", parentId: "zzz", createdAt: at(1) }]);
    expect(a.replyCount).toBe(0);
  });
});

describe("comment reply + like backend wiring", () => {
  it("has parent_id and a unique comment-likes table in the schema", () => {
    expect(SCHEMA).toContain('parentId: uuid("parent_id")');
    expect(SCHEMA).toContain('pgTable(\n  "community_comment_likes"');
    expect(SCHEMA).toContain("community_comment_likes_comment_user_unique");
  });

  it("migrates both on startup for existing databases", () => {
    expect(INDEX).toContain("ALTER TABLE community_comments ADD COLUMN IF NOT EXISTS parent_id");
    expect(INDEX).toContain("CREATE TABLE IF NOT EXISTS community_comment_likes");
    expect(INDEX).toContain("UNIQUE (comment_id, user_id)");
  });

  it("accepts parentId on comment create and validates it", () => {
    expect(ROUTES).toContain("req.body?.parentId");
    expect(ROUTES).toContain("resolveCommentParent(requestedParentId, parent ?? null, post.id)");
    expect(ROUTES).toContain("parentId: resolved.parentId");
  });

  it("returns likeCount, likedByMe, parentId and replyCount, nested", () => {
    expect(ROUTES).toContain("likeCount: likeCountById.get(c.id) ?? 0");
    expect(ROUTES).toContain("likedByMe: likedByMe.has(c.id)");
    expect(ROUTES).toContain("nestCommentReplies(topRows.map(shape), replyRows.map(shape))");
    // total still counts replies; paging is over top-level threads.
    expect(ROUTES).toContain("hasMore: offset + topRows.length < topLevelTotal");
  });

  it("toggles comment likes behind auth, race-safe via the unique key", () => {
    expect(ROUTES).toContain('router.post("/community/comments/:id/like", authenticate');
    expect(ROUTES).toContain(".onConflictDoNothing()");
    expect(ROUTES).toContain("commentLike: { commentId, likeCount }");
  });

  it("carries the new comment on the realtime event so replies slot in live", () => {
    expect(ROUTES).toContain("commentCount: newCommentCount, comment: saved");
  });
});

describe("comment reply + like sheet UI", () => {
  it("renders heart + count, Reply button and time in each row", () => {
    expect(FEED_APP).toContain("data-comment-like=");
    expect(FEED_APP).toContain("comments-like-count");
    expect(FEED_APP).toContain("data-comment-reply=");
    expect(FEED_APP).toContain(">Reply</button>");
    expect(CSS).toContain(".comments-like-btn.is-liked");
  });

  it("collapses replies behind View N replies", () => {
    expect(FEED_APP).toContain("'View ' + fmtCount(count)");
    expect(FEED_APP).toContain("'Hide replies'");
    expect(FEED_APP).toContain("data-replies-toggle=");
    expect(CSS).toContain(".comments-replies{margin-left:49px;}");
  });

  it("prefills @name with a replying-to chip that can be cancelled", () => {
    expect(FEED_APP).toContain("commentsReplyChip");
    expect(FEED_APP).toContain("'Replying to ' + (replyTo.handle");
    expect(FEED_APP).toContain("input.value = handle + ' ' + rest;");
    expect(FEED_APP).toContain("function clearReplyTo()");
    expect(CSS).toContain(".comments-reply-chip{");
  });

  it("sends parentId and likes optimistically with rollback", () => {
    expect(FEED_APP).toContain("if (parentId) body.parentId = parentId;");
    expect(FEED_APP).toContain("paintCommentLike(row, nextLiked, nextCount);");
    expect(FEED_APP).toContain("paintCommentLike(row, prevLiked, prevCount);");
    expect(FEED_APP).toContain("'/community/comments/' + encodeURIComponent(id) + '/like'");
  });

  it("keeps one asset version across every page that loads the feed bundle", () => {
    const pages = readdirSync(resolve(ROOT, "public")).filter((f) => f.endsWith(".html"));
    const cssVersions = new Set<string>();
    const jsVersions = new Set<string>();
    for (const page of pages) {
      const html = read(`public/${page}`);
      for (const m of html.matchAll(/feed\.css\?v=(\d+)/g)) cssVersions.add(m[1]);
      for (const m of html.matchAll(/feed-app\.js\?v=(\d+)/g)) jsVersions.add(m[1]);
    }
    expect(cssVersions.size).toBe(1);
    expect(jsVersions.size).toBe(1);
  });
});
