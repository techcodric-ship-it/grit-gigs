import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Messaging/group improvements: rich post/profile shares into chat, community
// group photos, and follow-only group membership. Source-level, matching the
// rest of this suite (no route harness to drive requests through); the guards
// asserted here are the ones that would be easy to drop by accident — the
// server-built snapshot, owner-only photo, and the follow restriction.

const ROOT = resolve(__dirname, "..", "..");
const routes = readFileSync(resolve(ROOT, "src", "routes", "messages.ts"), "utf8");
const schema = readFileSync(resolve(ROOT, "src", "db", "schema", "messages.ts"), "utf8");
const index = readFileSync(resolve(ROOT, "src", "index.ts"), "utf8");

function routeBlock(name: string): string {
  const start = routes.indexOf(name);
  expect(start, `${name} not found in messages.ts`).toBeGreaterThan(-1);
  const end = routes.indexOf("\nrouter.", start + 10);
  return routes.slice(start, end === -1 ? routes.length : end);
}

describe("rich share into chat", () => {
  const block = routeBlock('router.post("/messages/conversations/:conversationId/messages"');

  it("accepts sharedPostId / sharedProfileId and allows an empty note", () => {
    expect(block).toContain("req.body?.sharedPostId");
    expect(block).toContain("req.body?.sharedProfileId");
    expect(block).toMatch(/!sharedPostId && !sharedProfileId/);
  });

  it("builds the snapshot server-side, never from the client body", () => {
    expect(block).toContain('type: "shared_post"');
    expect(block).toContain('type: "shared_profile"');
    expect(block).toContain("communityPostsTable");
    expect(block).not.toMatch(/req\.body\?*\.(snapshot|sharedSnapshot|attachment)/);
    // Appended to whatever attachments the client already sent.
    expect(block).toMatch(/\.\.\.\(sharedSnapshot \? \[sharedSnapshot\] : \[\]\)/);
  });

  it("snapshot carries the rich-card fields, capped", () => {
    for (const field of ["title:", "offerText", "needText", "wantText: needText", "priceInr:", "wantInr:", "location:", "deliveryDays:", "revisions:", "coverUrl:", "media:"]) {
      expect(block, field).toContain(field);
    }
    expect(block).toContain("row.coverUrl || firstImage?.url || null");
    expect(block).toContain("slice(0, 500)");
    expect(block).toContain("`/explore.html?post=${row.id}`");
    expect(block).toContain("`/profile.html?id=${profile.id}`");
  });

  it("404s a missing post/profile and notifies with a label, not a link", () => {
    expect(block).toContain('"Shared post not found"');
    expect(block).toContain('"Shared profile not found"');
    expect(block).toContain('"Shared a Barter post"');
    expect(block).toContain('"Shared a profile"');
    expect(block).toMatch(/sharedLabel\s*\?/);
  });
});

describe("group photo", () => {
  it("schema + startup migration carry photo_url", () => {
    expect(schema).toContain('photoUrl: text("photo_url")');
    expect(index).toContain("CREATE TABLE IF NOT EXISTS community_groups");
    expect(index).toContain("ALTER TABLE community_groups ADD COLUMN IF NOT EXISTS photo_url TEXT");
  });

  it("upload is owner-only, image-only, 5 MB, field 'photo'", () => {
    expect(routes).toContain('req.path.endsWith("/banner") ? "banner" : "photo"');
    expect(routes).toMatch(/groupPhotoUpload = multer\(\{\s*\n\s*storage,\s*\n\s*limits: \{ fileSize: 5 \* 1024 \* 1024 \}/);
    expect(routes).toContain('"Only the group owner can change the group photo"');
    const post = routes.slice(routes.indexOf("function groupImageRoutes"), routes.indexOf('router.post("/messages/groups/:groupId/join"'));
    expect(post).toContain("authenticate");
    expect(post).toContain("requireGroupOwner");
    expect(post).toContain('"groups"'); // Supabase folder
    expect(post).toContain("photoUrl");
  });

  it("DELETE clears the photo, owner-only", () => {
    const del = routes.slice(routes.indexOf("function groupImageRoutes"), routes.indexOf('router.post("/messages/groups/:groupId/join"'));
    expect(del).toContain("requireGroupOwner");
    expect(del).toContain("setGroupImage(group, kind, null)");
  });

  it("conversations list exposes groupPhoto + communityGroupId", () => {
    const list = routeBlock('router.get("/messages/conversations"');
    expect(list).toContain("groupPhoto:");
    expect(list).toContain("communityGroupId:");
    expect(list).toContain("communityGroupsTable.conversationId");
  });
});

describe("follow restriction", () => {
  it("follow-connections is the follower-or-following union with relation", () => {
    const block = routeBlock('router.get("/messages/follow-connections"');
    expect(block).toContain("authenticate");
    expect(block).toContain('"Mutual"');
    expect(block).toContain('"Follower"');
    expect(block).toContain('"Following"');
    // Self excluded in both directions.
    expect(block).toContain("r.followingId !== me");
    expect(block).toContain("r.followerId !== me");
  });

  it("group create: admin direct-adds follower/following, invites the rest", () => {
    const block = routeBlock('router.post("/messages/groups"');
    // Split by follow connection before creating anything.
    expect(block).toContain("followConnectedIds(me, memberIds)");
    expect(block).toContain("addedIds = memberIds.filter((id) => connected.has(id))");
    expect(block).toContain("invitedIds = memberIds.filter((id) => !connected.has(id))");
    expect(block.indexOf("followConnectedIds")).toBeLessThan(
      block.indexOf("insert(conversationsTable)"),
    );
    // Only creator + direct adds become participants at create time.
    expect(block).toContain("[me, ...addedIds]");
    expect(block).not.toContain("[me, ...memberIds]");
    // Non-connected get pending invites + GROUP_INVITE notification, and
    // join only via the existing accept endpoint.
    expect(block).toContain("insert(groupInvitesTable)");
    expect(block).toContain('status: "PENDING"');
    expect(block).toContain('type: "GROUP_INVITE"');
    expect(block).toContain("groupInvite=${invite.id}");
    expect(block).toContain("addedCount: addedIds.length");
    expect(block).toContain("invitedCount: invitedIds.length");
    // Unknown/invalid ids are rejected before creation (no orphan group).
    expect(block).toContain("UUID_RE.test(id)");
    expect(block).toContain('"One of the selected people could not be found"');
  });

  it("group-create candidates search all users with Add/Invite state", () => {
    const block = routeBlock('router.get("/messages/group-create-candidates"');
    expect(block).toContain("authenticate");
    expect(block).toContain("ilike(usersTable.firstName, like)");
    expect(block).toContain('state: connected ? "add" : "invite"');
    expect(block).toContain('"Mutual"');
    expect(block).toContain('"Follower"');
    expect(block).toContain('"Following"');
  });

  it("create modal searches everyone and labels Add vs Invite", () => {
    const js = readFileSync(resolve(ROOT, "public", "assets", "messages.js"), "utf8");
    expect(js).toContain("/messages/group-create-candidates");
    expect(js).toContain("fetchGroupCreateCandidates(term)");
    expect(js).toContain("p.connected ? 'Add' : 'Invite'");
    const html = readFileSync(resolve(ROOT, "public", "messages.html"), "utf8");
    expect(html).toContain("messages\.js\?v=41");
  });

  it("invite: owner-only, direct-adds follow-connected, pending invite otherwise", () => {
    const block = routeBlock('router.post("/messages/groups/:groupId/invite"');
    expect(block).toContain('"Only the group owner can send invites"');
    expect(block).toContain("group.ownerId !== req.user!.id");
    expect(block).toContain("followConnectedIds(req.user!.id, [inviteeId])");
    // Follow-connected: direct add.
    expect(block).toContain('status: "added"');
    expect(block).toContain("insert(conversationParticipantsTable)");
    // Not connected: pending invite + GROUP_INVITE notification, no add.
    expect(block).toContain("insert(groupInvitesTable)");
    expect(block).toContain('status: "PENDING"');
    expect(block).toContain('type: "GROUP_INVITE"');
    expect(block).toContain("groupInvite=${invite.id}");
    // Duplicate pending invite is a no-op; members are a no-op too.
    expect(block).toContain('"Invite already sent"');
    expect(block).toContain('status: "member"');
    // Existing-member check runs before the follow check.
    expect(block.indexOf("const [existing]")).toBeLessThan(
      block.indexOf("followConnectedIds"),
    );
  });

  it("groups are invite-only: self-join is blocked for every group type", () => {
    const block = routeBlock('router.post("/messages/groups/:groupId/join"');
    expect(block).toContain("403");
    expect(block).toContain("Groups are invite-only. The group admin must invite you.");
    expect(block).not.toContain("insert(conversationParticipantsTable)");
  });

  it("groups list never shows groups the user is not a member of", () => {
    const block = routeBlock('router.get("/messages/groups"');
    expect(block).toContain(".filter((g) => myGroups.has(g.conversationId))");
  });
});

describe("group details resolution (Pixel Forge regression)", () => {
  const js = readFileSync(resolve(ROOT, "public", "assets", "messages.js"), "utf8");

  it("backend resolves squad/project linked ids, not just group/conversation", () => {
    const block = routes.slice(routes.indexOf("async function resolveGroup"), routes.indexOf('router.get("/messages/groups/:groupId"'));
    expect(block).toContain("conversationsTable.groupId");
    expect(block).toContain("conversationsTable.squadOrderId");
    expect(block).toContain("conversationsTable.projectBidId");
    expect(block).toContain("UUID_RE.test(gid)");
  });

  it("members union participants, conversation pair and squad roster", () => {
    const block = routes.slice(routes.indexOf("async function groupMemberIds"), routes.indexOf('router.get("/messages/groups/:groupId"'));
    expect(block).toContain("conversationParticipantsTable");
    expect(block).toContain("group.conv.user1Id");
    expect(block).toContain("squadMembersTable");
  });

  it("GET uses the resolver and never throws uncaught", () => {
    expect(routeBlock('router.get("/messages/groups/:groupId"')).toContain("resolveGroup(");
    expect(routeBlock('router.get("/messages/groups/:groupId"')).toContain("catch (err)");
  });

  it("client passes conversation id and falls back to local members", () => {
    expect(js).toContain("openGroupDetail(cv.communityGroupId || cv.id)");
    expect(js).not.toContain("openGroupDetail(activeGroupId");
    expect(js).toContain("localFallback");
    expect(js).toContain("groupDetail.members = cv.members || []");
  });
});

describe("group photo + banner all group types", () => {
  const js = readFileSync(resolve(ROOT, "public", "assets", "messages.js"), "utf8");
  const html = readFileSync(resolve(ROOT, "public", "messages.html"), "utf8");
  it("schema + migrations carry banner/photo columns", () => {
    expect(schema).toContain('bannerUrl: text("banner_url")');
    expect(schema).toContain('groupPhotoUrl: text("group_photo_url")');
    expect(schema).toContain('groupBannerUrl: text("group_banner_url")');
    expect(index).toContain("ALTER TABLE conversations ADD COLUMN IF NOT EXISTS group_banner_url TEXT");
  });
  it("owner check resolves any group type; routes cover photo and banner", () => {
    expect(routes).toContain("const group = await resolveGroup(String(req.params.groupId");
    expect(routes).toContain('groupImageRoutes("photo")');
    expect(routes).toContain('groupImageRoutes("banner")');
    expect(routes).toContain("groupBannerUrl: url");
  });
  it("client shows controls to owner for every group, banner displayed", () => {
    expect(js).toContain("var canPhoto = groupDetail.isOwner;");
    expect(js).not.toContain("isCommunityGroup !== false");
    expect(html).toContain('id="gdBannerImg"');
    expect(html).toContain('id="gdBannerChange"');
    expect(js).toContain("changeGroupBanner");
  });
  it("member rows and group sender open the profile", () => {
    expect(js).toContain("row.addEventListener('click', function () { openProfileInfo(m.id, m); });");
    expect(js).toContain("data-profile-id");
    expect(js).toContain("openProfileInfo(pid, known)");
    expect(html).toContain(".member-chev");
  });
});

describe("squad/project groups hidden from Messages + group invites", () => {
  const js = readFileSync(resolve(ROOT, "public", "assets", "messages.js"), "utf8");
  const notif = readFileSync(resolve(ROOT, "public", "notifications.html"), "utf8");
  const messagesHtml = readFileSync(resolve(ROOT, "public", "messages.html"), "utf8");

  it("conversations list excludes squad/project group chats server-side", () => {
    const list = routeBlock('router.get("/messages/conversations"');
    expect(list).toContain("if (c.isGroup && (c.groupId || c.squadOrderId || c.projectBidId)) continue;");
  });

  it("group_invites schema + startup migration with pending-unique index", () => {
    expect(schema).toContain('pgTable(\n  "group_invites"');
    expect(schema).toContain('status: text("status")');
    expect(index).toContain("CREATE TABLE IF NOT EXISTS group_invites");
    expect(index).toContain("group_invites_pending_unique");
    expect(index).toContain("WHERE status = 'PENDING'");
  });

  it("invite candidates: owner-only, searches all users, annotates state", () => {
    const block = routeBlock('router.get("/messages/groups/:groupId/invite-candidates"');
    expect(block).toContain('"Only the group owner can send invites"');
    expect(block).toContain("ilike(usersTable.firstName, like)");
    expect(block).toContain('"member"');
    expect(block).toContain('"invited"');
    expect(block).toContain('"add"');
    expect(block).toContain('"invite"');
  });

  it("only the invitee can respond; accept adds, decline does not", () => {
    const start = routes.indexOf("async function respondToGroupInvite");
    const block = routes.slice(start, routes.indexOf('router.post("/messages/group-invites/:inviteId/decline"'));
    expect(block).toContain("invite.inviteeId !== req.user!.id");
    expect(block).toContain('"Only the invited person can answer this invite"');
    // Participant insert is inside the accept branch only.
    expect(block.indexOf("if (accept) {")).toBeLessThan(
      block.indexOf("insert(conversationParticipantsTable)"),
    );
    expect(block).toContain('status: accept ? "ACCEPTED" : "DECLINED"');
    // Admin is notified on both accept and decline.
    expect(block).toContain('"Group invite accepted"');
    expect(block).toContain('"Group invite declined"');
    expect(block).toContain("declined your invite to");
    expect(block).toContain("userId: invite.inviterId");
    expect(routes).toContain('"/messages/group-invites/:inviteId/accept"');
    expect(routes).toContain('"/messages/group-invites/:inviteId/decline"');
    expect(routes).toContain('router.get("/messages/group-invites"');
  });

  it("group info UI shows Add / Invite / Invited / Member states", () => {
    expect(js).toContain("/invite-candidates");
    expect(js).toContain("p.state === 'member' ? 'Member'");
    expect(js).toContain("p.state === 'invited' ? 'Invited'");
    expect(js).toContain("p.state === 'invite' ? 'Invite' : 'Add'");
    expect(js).toContain("status === 'pending'");
    // Neighbouring controls untouched.
    expect(js).toContain("gdPhotoActs");
    expect(js).toContain("gdBannerRemove");
    expect(messagesHtml).toContain("messages\.js\?v=41");
  });

  it("notifications page answers GROUP_INVITE inline, no raw link shown", () => {
    expect(notif).toContain("n.type === 'GROUP_INVITE'");
    expect(notif).toContain("groupInvite=([0-9a-fA-F-]{36})");
    expect(notif).toContain("/messages/group-invites/' + inviteId");
    expect(notif).toContain("Accepted — you joined the group.");
  });
});
