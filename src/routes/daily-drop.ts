import { Router, type IRouter } from "express";
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import {
  db, usersTable, notificationsTable, barterRequestsTable, barterMatchesTable,
  conversationsTable, dailyDropEntriesTable, dailyDropMatchesTable,
} from "../db";
import { authenticate } from "../middlewares/authenticate";
import { attachIsPro } from "../lib/verified-badges";
import { logger } from "../lib/logger";
import {
  DAILY_DROP_SLOTS, addDaysKey, computeStreak, dropRevealAt, istDateKey,
  nextDropAt, nextDropDateKey,
} from "../lib/daily-drop";

const router: IRouter = Router();
const EARLY_MS = 15 * 60 * 1000;
const TEST_MODE = true; // Temporary: reveal immediately for founder testing.

async function isPro(userId: string): Promise<boolean> {
  const holder: any[] = [{ id: userId }];
  await attachIsPro(holder);
  return !!holder[0].isPro;
}
function revealTimeFor(key: string, pro: boolean): Date {
  if (TEST_MODE) return new Date(0);
  return new Date(dropRevealAt(key).getTime() - (pro ? EARLY_MS : 0));
}

async function expireStale(now = new Date()) {
  const stale = await db.select().from(dailyDropMatchesTable)
    .where(and(eq(dailyDropMatchesTable.status, "REVEALED"), sql`${dailyDropMatchesTable.expiresAt} <= ${now}`));
  for (const m of stale) {
    const [claimed] = await db.update(dailyDropMatchesTable)
      .set({ status: "EXPIRED", updatedAt: now })
      .where(and(eq(dailyDropMatchesTable.id, m.id), eq(dailyDropMatchesTable.status, "REVEALED"))).returning();
    if (claimed) {
      await db.update(dailyDropEntriesTable).set({ status: "EXPIRED", updatedAt: now })
        .where(inArray(dailyDropEntriesTable.id, [m.entry1Id, m.entry2Id]));
    }
  }
}

async function stateFor(userId: string) {
  const now = new Date();
  await expireStale(now);
  // Public Drop flow: open posts stay visible in Feed until another
  // member accepts (first accept wins). No automatic pairing.
  const pro = await isPro(userId);
  const today = istDateKey(now);
  const targetDate = TEST_MODE ? today : nextDropDateKey(now);
  const [todayEntry] = await db.select().from(dailyDropEntriesTable)
    .where(and(eq(dailyDropEntriesTable.userId, userId), eq(dailyDropEntriesTable.dropDate, today))).limit(1);
  const [queueEntry] = targetDate === today ? [todayEntry] : await db.select().from(dailyDropEntriesTable)
    .where(and(eq(dailyDropEntriesTable.userId, userId), eq(dailyDropEntriesTable.dropDate, targetDate))).limit(1);
  const slots = await db.select({ c: sql<number>`count(*)::int` }).from(dailyDropEntriesTable)
    .where(and(eq(dailyDropEntriesTable.dropDate, targetDate), inArray(dailyDropEntriesTable.status, ["QUEUED", "MATCHED", "ACCEPTED"])));
  const slotsTaken = Number(slots[0]?.c ?? 0);

  let match: any = null;
  const [row] = await db.select().from(dailyDropMatchesTable)
    .where(and(eq(dailyDropMatchesTable.dropDate, today),
      or(eq(dailyDropMatchesTable.user1Id, userId), eq(dailyDropMatchesTable.user2Id, userId))))
    .orderBy(desc(dailyDropMatchesTable.createdAt)).limit(1);
  if (row && now.getTime() >= revealTimeFor(today, pro).getTime()) {
    const mineFirst = row.user1Id === userId;
    const otherId = mineFirst ? row.user2Id : row.user1Id;
    const [other] = await db.select({
      id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName,
      profilePhoto: usersTable.profilePhoto, city: usersTable.city, kycVerified: usersTable.kycVerified,
    }).from(usersTable).where(eq(usersTable.id, otherId)).limit(1);
    const entries = await db.select().from(dailyDropEntriesTable)
      .where(inArray(dailyDropEntriesTable.id, [row.entry1Id, row.entry2Id]));
    const mine = entries.find((e) => e.userId === userId);
    const theirs = entries.find((e) => e.userId === otherId);
    const holder: any[] = other ? [{ ...other }] : [];
    await attachIsPro(holder);
    match = {
      id: row.id, status: row.status,
      acceptedByMe: mineFirst ? row.acceptedByUser1 : row.acceptedByUser2,
      acceptedByOther: mineFirst ? row.acceptedByUser2 : row.acceptedByUser1,
      expiresAt: row.expiresAt, deadlineAt: row.deadlineAt,
      barterMatchId: row.barterMatchId, conversationId: row.conversationId,
      other: holder[0] ?? null,
      myOffer: mine?.offer, myNeed: mine?.need, myDescription: mine?.description ?? null,
      otherOffer: theirs?.offer, otherNeed: theirs?.need, otherDescription: theirs?.description ?? null,
    };
  }

  const openEntries = await db.select().from(dailyDropEntriesTable)
    .where(and(eq(dailyDropEntriesTable.dropDate, targetDate), eq(dailyDropEntriesTable.status, "QUEUED")))
    .orderBy(desc(dailyDropEntriesTable.isPriority), asc(dailyDropEntriesTable.createdAt))
    .limit(DAILY_DROP_SLOTS);
  const openUsers = openEntries.length ? await db.select({
    id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName,
    profilePhoto: usersTable.profilePhoto, city: usersTable.city, kycVerified: usersTable.kycVerified,
  }).from(usersTable).where(inArray(usersTable.id, openEntries.map((e) => e.userId))) : [];
  const openHolders: any[] = openUsers.map((u) => ({ ...u }));
  await attachIsPro(openHolders);
  const openUserMap = new Map(openHolders.map((u) => [u.id, u]));
  const openDrops = openEntries.map((e) => ({
    id: e.id, offer: e.offer, need: e.need, description: e.description ?? null,
    status: e.status, dropDate: e.dropDate, isPriority: e.isPriority,
    isMine: e.userId === userId, createdAt: e.createdAt,
    user: openUserMap.get(e.userId) ?? null,
  }));

  const myEntries = await db.select().from(dailyDropEntriesTable)
    .where(eq(dailyDropEntriesTable.userId, userId)).orderBy(desc(dailyDropEntriesTable.dropDate)).limit(90);
  const streakDates = myEntries
    .filter((e) => ["QUEUED", "MATCHED", "ACCEPTED", "COMPLETED", "RESTORED"].includes(e.status) && e.dropDate <= today)
    .map((e) => e.dropDate);
  const streak = computeStreak(streakDates, today);
  const yesterday = addDaysKey(today, -1);
  const restoredRecently = myEntries.some((e) => e.status === "RESTORED" &&
    Date.now() - new Date(e.createdAt).getTime() < 30 * 24 * 60 * 60 * 1000);
  const canRestoreStreak = pro && !restoredRecently &&
    !myEntries.some((e) => e.dropDate === yesterday) &&
    myEntries.some((e) => e.dropDate === addDaysKey(today, -2) && e.status !== "PASSED" && e.status !== "EXPIRED");

  const leaders = await db.select({
    userId: dailyDropEntriesTable.userId,
    completed: sql<number>`count(*) FILTER (WHERE ${dailyDropEntriesTable.status} IN ('ACCEPTED','COMPLETED'))::int`,
    days: sql<number>`count(DISTINCT ${dailyDropEntriesTable.dropDate})::int`,
  }).from(dailyDropEntriesTable)
    .where(inArray(dailyDropEntriesTable.status, ["QUEUED", "MATCHED", "ACCEPTED", "COMPLETED", "RESTORED"]))
    .groupBy(dailyDropEntriesTable.userId)
    .orderBy(desc(sql`count(*) FILTER (WHERE ${dailyDropEntriesTable.status} IN ('ACCEPTED','COMPLETED'))`), desc(sql`count(DISTINCT ${dailyDropEntriesTable.dropDate})`))
    .limit(5);
  const leaderUsers = leaders.length ? await db.select({
    id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, profilePhoto: usersTable.profilePhoto,
  }).from(usersTable).where(inArray(usersTable.id, leaders.map((l) => l.userId))) : [];
  const leaderMap = new Map(leaderUsers.map((u) => [u.id, u]));

  return {
    isPro: pro, today, targetDate, nextDropAt: nextDropAt(now),
    revealAt: dropRevealAt(today), earlyRevealAt: new Date(dropRevealAt(today).getTime() - EARLY_MS),
    slotsTotal: DAILY_DROP_SLOTS, slotsTaken, slotsLeft: Math.max(0, DAILY_DROP_SLOTS - slotsTaken),
    entry: queueEntry ? { id: queueEntry.id, offer: queueEntry.offer, need: queueEntry.need, description: queueEntry.description ?? null, status: queueEntry.status, dropDate: queueEntry.dropDate } : null,
    todayEntry: todayEntry ? { id: todayEntry.id, offer: todayEntry.offer, need: todayEntry.need, description: todayEntry.description ?? null, status: todayEntry.status, dropDate: todayEntry.dropDate } : null,
    match, openDrops, streak, canRestoreStreak,
    leaderboard: leaders.map((l) => ({ user: leaderMap.get(l.userId) ?? null, completed: Number(l.completed), days: Number(l.days) })),
  };
}

router.get("/daily-drop", authenticate, async (req, res): Promise<void> => {
  try { res.json({ success: true, data: await stateFor(req.user!.id) }); }
  catch (err) { logger.error({ err }, "daily drop state failed"); res.status(500).json({ success: false, message: "Could not load Daily Match Drop" }); }
});

router.post("/daily-drop/join", authenticate, async (req, res): Promise<void> => {
  const offer = String(req.body?.offer || "").trim().slice(0, 160);
  const need = String(req.body?.need || "").trim().slice(0, 160);
  const description = String(req.body?.description || "").trim().slice(0, 280) || null;
  if (offer.length < 3 || need.length < 3) { res.status(400).json({ success: false, message: "Add what you offer and what you need" }); return; }
  const targetDate = TEST_MODE ? istDateKey() : nextDropDateKey();
  const [existing] = await db.select().from(dailyDropEntriesTable)
    .where(and(eq(dailyDropEntriesTable.userId, req.user!.id), eq(dailyDropEntriesTable.dropDate, targetDate))).limit(1);
  if (existing && existing.status !== "PASSED") { res.status(409).json({ success: false, message: "You are already in this Drop" }); return; }
  const slots = await db.select({ c: sql<number>`count(*)::int` }).from(dailyDropEntriesTable)
    .where(and(eq(dailyDropEntriesTable.dropDate, targetDate), inArray(dailyDropEntriesTable.status, ["QUEUED", "MATCHED", "ACCEPTED"])));
  if (Number(slots[0]?.c ?? 0) >= DAILY_DROP_SLOTS) { res.status(409).json({ success: false, message: "Today's Drop is full. Join tomorrow's Drop." }); return; }
  const pro = await isPro(req.user!.id);
  if (existing) {
    await db.update(dailyDropEntriesTable).set({ offer, need, description, status: "QUEUED", isPriority: pro, updatedAt: new Date() })
      .where(eq(dailyDropEntriesTable.id, existing.id));
  } else {
    await db.insert(dailyDropEntriesTable).values({ userId: req.user!.id, dropDate: targetDate, offer, need, description, isPriority: pro });
  }
  res.status(201).json({ success: true, message: "Your Drop is live in the Feed", data: await stateFor(req.user!.id) });
});

class DropAcceptError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Public Feed accept: first member to accept an open Drop claims it and
 * the 48-hour barter starts immediately (poster already offered it). */
router.post("/daily-drop/:entryId/accept", authenticate, async (req, res): Promise<void> => {
  const entryId = String(req.params.entryId || "");
  const acceptorId = req.user!.id;
  try {
    const pro = await isPro(acceptorId);
    await db.transaction(async (tx) => {
      const [posterEntry] = await tx.select().from(dailyDropEntriesTable)
        .where(eq(dailyDropEntriesTable.id, entryId)).limit(1);
      if (!posterEntry) throw new DropAcceptError(404, "This Drop is no longer available");
      if (posterEntry.userId === acceptorId) throw new DropAcceptError(400, "You cannot accept your own Drop");
      if (posterEntry.status !== "QUEUED") throw new DropAcceptError(409, "This Drop was already taken");
      if (Date.now() < revealTimeFor(posterEntry.dropDate, pro).getTime()) {
        throw new DropAcceptError(403, "This Drop reveals at 9:00 AM IST");
      }
      // Atomic claim: only the first accept can move QUEUED -> MATCHED.
      const [claimedPoster] = await tx.update(dailyDropEntriesTable)
        .set({ status: "MATCHED", updatedAt: new Date() })
        .where(and(eq(dailyDropEntriesTable.id, entryId), eq(dailyDropEntriesTable.status, "QUEUED")))
        .returning();
      if (!claimedPoster) throw new DropAcceptError(409, "This Drop was already taken");

      // Acceptor side: reuse their own open Drop if they posted one,
      // otherwise create their entry from the poster's Need/Offer.
      const [mine] = await tx.select().from(dailyDropEntriesTable)
        .where(and(eq(dailyDropEntriesTable.userId, acceptorId),
          eq(dailyDropEntriesTable.dropDate, posterEntry.dropDate))).limit(1);
      let acceptorEntry: typeof posterEntry;
      if (mine && ["MATCHED", "ACCEPTED", "COMPLETED"].includes(mine.status)) {
        throw new DropAcceptError(409, "You already have an accepted Drop barter");
      } else if (mine && mine.status === "QUEUED") {
        const [claimedMine] = await tx.update(dailyDropEntriesTable)
          .set({ status: "MATCHED", updatedAt: new Date() })
          .where(and(eq(dailyDropEntriesTable.id, mine.id), eq(dailyDropEntriesTable.status, "QUEUED")))
          .returning();
        if (!claimedMine) throw new DropAcceptError(409, "Your Drop was already taken");
        acceptorEntry = claimedMine;
      } else if (mine) {
        const [reused] = await tx.update(dailyDropEntriesTable)
          .set({ offer: posterEntry.need, need: posterEntry.offer, description: null, status: "MATCHED", isPriority: pro, updatedAt: new Date() })
          .where(eq(dailyDropEntriesTable.id, mine.id)).returning();
        acceptorEntry = reused;
      } else {
        const [created] = await tx.insert(dailyDropEntriesTable).values({
          userId: acceptorId, dropDate: posterEntry.dropDate,
          offer: posterEntry.need, need: posterEntry.offer, status: "MATCHED", isPriority: pro,
        }).returning();
        acceptorEntry = created;
      }

      const deadlineAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
      const dropDesc = (e: typeof posterEntry) =>
        "Daily Match Drop barter." + (e.description ? " " + e.description : "") +
        " Agree the small scope in chat, deliver within 48 hours, then review each other.";
      const [r1] = await tx.insert(barterRequestsTable).values({
        userId: claimedPoster.userId, skillOffered: claimedPoster.offer, skillNeeded: claimedPoster.need,
        timeline: "48 hours", description: dropDesc(claimedPoster), status: "MATCHED",
      }).returning();
      const [r2] = await tx.insert(barterRequestsTable).values({
        userId: acceptorEntry.userId, skillOffered: acceptorEntry.offer, skillNeeded: acceptorEntry.need,
        timeline: "48 hours", description: dropDesc(acceptorEntry), status: "MATCHED",
      }).returning();
      const [barterMatch] = await tx.insert(barterMatchesTable).values({
        request1Id: r1.id, request2Id: r2.id,
        user1Id: claimedPoster.userId, user2Id: acceptorEntry.userId,
        status: "ACCEPTED", confirmedByUser1: true, confirmedByUser2: true,
      }).returning();
      const [conv] = await tx.insert(conversationsTable).values({
        user1Id: claimedPoster.userId, user2Id: acceptorEntry.userId,
        matchId: barterMatch.id, lastMessageAt: new Date(),
      }).returning();
      await tx.insert(dailyDropMatchesTable).values({
        dropDate: posterEntry.dropDate,
        entry1Id: claimedPoster.id, entry2Id: acceptorEntry.id,
        user1Id: claimedPoster.userId, user2Id: acceptorEntry.userId,
        status: "ACCEPTED", acceptedByUser1: true, acceptedByUser2: true,
        expiresAt: deadlineAt, deadlineAt,
        barterMatchId: barterMatch.id, conversationId: conv.id,
      });
      await tx.update(dailyDropEntriesTable)
        .set({ status: "ACCEPTED", barterRequestId: r1.id, updatedAt: new Date() })
        .where(eq(dailyDropEntriesTable.id, claimedPoster.id));
      await tx.update(dailyDropEntriesTable)
        .set({ status: "ACCEPTED", barterRequestId: r2.id, updatedAt: new Date() })
        .where(eq(dailyDropEntriesTable.id, acceptorEntry.id));
      await tx.insert(notificationsTable).values([
        {
          userId: claimedPoster.userId, type: "DAILY_DROP_ACCEPTED",
          title: "Your Drop was accepted",
          message: "Your 48-hour barter has started. Agree the small scope in chat and deliver.",
          linkUrl: "/messages.html",
        },
        {
          userId: acceptorEntry.userId, type: "DAILY_DROP_ACCEPTED",
          title: "Drop accepted",
          message: "Your 48-hour barter has started. Agree the small scope in chat and deliver.",
          linkUrl: "/messages.html",
        },
      ]);
    });
    res.json({ success: true, message: "Drop accepted. Your 48-hour barter has started.", data: await stateFor(acceptorId) });
  } catch (err) {
    if (err instanceof DropAcceptError) {
      res.status(err.status).json({ success: false, message: err.message });
      return;
    }
    logger.error({ err }, "daily drop accept failed");
    res.status(500).json({ success: false, message: "Could not accept this Drop" });
  }
});

router.post("/daily-drop/match/:id/respond", authenticate, async (req, res): Promise<void> => {
  const action = String(req.body?.action || "");
  if (!["accept", "pass"].includes(action)) { res.status(400).json({ success: false, message: "Action must be accept or pass" }); return; }
  const [match] = await db.select().from(dailyDropMatchesTable).where(eq(dailyDropMatchesTable.id, String(req.params.id))).limit(1);
  if (!match) { res.status(404).json({ success: false, message: "Match not found" }); return; }
  const mineFirst = match.user1Id === req.user!.id;
  if (!mineFirst && match.user2Id !== req.user!.id) { res.status(403).json({ success: false, message: "Forbidden" }); return; }
  if (match.status !== "REVEALED") { res.status(409).json({ success: false, message: "This match is no longer open" }); return; }
  const pro = await isPro(req.user!.id);
  if (Date.now() < revealTimeFor(match.dropDate, pro).getTime()) {
    res.status(403).json({ success: false, message: "Your match reveals at 9:00 AM IST" }); return;
  }
  if (Date.now() > match.expiresAt.getTime()) { await expireStale(); res.status(409).json({ success: false, message: "This slot has expired" }); return; }

  if (action === "pass") {
    const [claimed] = await db.update(dailyDropMatchesTable).set({ status: "PASSED", updatedAt: new Date() })
      .where(and(eq(dailyDropMatchesTable.id, match.id), eq(dailyDropMatchesTable.status, "REVEALED"))).returning();
    if (!claimed) { res.status(409).json({ success: false, message: "This match is no longer open" }); return; }
    await db.update(dailyDropEntriesTable).set({ status: "PASSED", updatedAt: new Date() })
      .where(eq(dailyDropEntriesTable.id, mineFirst ? match.entry1Id : match.entry2Id));
    // The other member returns to today's queue for a possible rematch.
    await db.update(dailyDropEntriesTable).set({ status: "QUEUED", updatedAt: new Date() })
      .where(eq(dailyDropEntriesTable.id, mineFirst ? match.entry2Id : match.entry1Id));
    await db.insert(notificationsTable).values({
      userId: mineFirst ? match.user2Id : match.user1Id, type: "DAILY_DROP_PASS",
      title: "Daily Match Drop update", message: "Your match passed, so you are back in today's queue.",
      linkUrl: "/feed?drop=1",
    });
    res.json({ success: true, message: "Passed. Slot released.", data: await stateFor(req.user!.id) });
    return;
  }

  const patch = mineFirst ? { acceptedByUser1: true } : { acceptedByUser2: true };
  const [updated] = await db.update(dailyDropMatchesTable).set({ ...patch, updatedAt: new Date() })
    .where(and(eq(dailyDropMatchesTable.id, match.id), eq(dailyDropMatchesTable.status, "REVEALED"))).returning();
  const bothAccepted = updated.acceptedByUser1 && updated.acceptedByUser2;
  if (!bothAccepted) {
    await db.insert(notificationsTable).values({
      userId: mineFirst ? match.user2Id : match.user1Id, type: "DAILY_DROP_ACCEPT",
      title: "Your Drop match accepted", message: "Accept your Daily Match Drop to start the 48-hour barter.",
      linkUrl: "/feed?drop=1",
    });
    res.json({ success: true, message: "Accepted. Waiting for your match.", data: await stateFor(req.user!.id) });
    return;
  }

  // Claim the transition so simultaneous accepts create one barter only.
  const [claimed] = await db.update(dailyDropMatchesTable).set({ status: "ACCEPTED", updatedAt: new Date() })
    .where(and(eq(dailyDropMatchesTable.id, match.id), eq(dailyDropMatchesTable.status, "REVEALED"),
      eq(dailyDropMatchesTable.acceptedByUser1, true), eq(dailyDropMatchesTable.acceptedByUser2, true))).returning();
  if (!claimed) { res.json({ success: true, message: "Match accepted.", data: await stateFor(req.user!.id) }); return; }

  // Both accepted: create the real barter (requests + accepted match +
  // conversation) so deliver / review / GritScore use the existing flow.
  const entries = await db.select().from(dailyDropEntriesTable)
    .where(inArray(dailyDropEntriesTable.id, [match.entry1Id, match.entry2Id]));
  const e1 = entries.find((e) => e.id === match.entry1Id)!;
  const e2 = entries.find((e) => e.id === match.entry2Id)!;
  const deadlineAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
  const [r1] = await db.insert(barterRequestsTable).values({
    userId: e1.userId, skillOffered: e1.offer, skillNeeded: e1.need, timeline: "48 hours",
    description: "Daily Match Drop barter. Agree the small scope in chat, deliver within 48 hours, then review each other.",
    status: "MATCHED",
  }).returning();
  const [r2] = await db.insert(barterRequestsTable).values({
    userId: e2.userId, skillOffered: e2.offer, skillNeeded: e2.need, timeline: "48 hours",
    description: "Daily Match Drop barter. Agree the small scope in chat, deliver within 48 hours, then review each other.",
    status: "MATCHED",
  }).returning();
  const [barterMatch] = await db.insert(barterMatchesTable).values({
    request1Id: r1.id, request2Id: r2.id, user1Id: e1.userId, user2Id: e2.userId,
    status: "ACCEPTED", confirmedByUser1: true, confirmedByUser2: true,
  }).returning();
  const [conv] = await db.insert(conversationsTable).values({
    user1Id: e1.userId, user2Id: e2.userId, matchId: barterMatch.id, lastMessageAt: new Date(),
  }).returning();
  await db.update(dailyDropMatchesTable).set({
    status: "ACCEPTED", deadlineAt, barterMatchId: barterMatch.id, conversationId: conv.id, updatedAt: new Date(),
  }).where(eq(dailyDropMatchesTable.id, match.id));
  await db.update(dailyDropEntriesTable).set({ status: "ACCEPTED", barterRequestId: r1.id, updatedAt: new Date() }).where(eq(dailyDropEntriesTable.id, e1.id));
  await db.update(dailyDropEntriesTable).set({ status: "ACCEPTED", barterRequestId: r2.id, updatedAt: new Date() }).where(eq(dailyDropEntriesTable.id, e2.id));
  await db.insert(notificationsTable).values([e1.userId, e2.userId].map((userId) => ({
    userId, type: "DAILY_DROP_ACCEPTED", title: "Daily Match Drop accepted",
    message: "Your 48-hour barter has started. Agree the small scope in chat and deliver.",
    linkUrl: "/messages.html",
  })));
  res.json({ success: true, message: "Match accepted. Your 48-hour barter has started.", data: await stateFor(req.user!.id) });
});

router.post("/daily-drop/streak-restore", authenticate, async (req, res): Promise<void> => {
  if (!(await isPro(req.user!.id))) { res.status(403).json({ success: false, message: "Streak restore is a GritScore Pro benefit" }); return; }
  const state = await stateFor(req.user!.id);
  if (!state.canRestoreStreak) { res.status(409).json({ success: false, message: "No restorable streak right now" }); return; }
  await db.insert(dailyDropEntriesTable).values({
    userId: req.user!.id, dropDate: addDaysKey(istDateKey(), -1),
    offer: "Streak restore", need: "Streak restore", status: "RESTORED", isPriority: true,
  });
  res.json({ success: true, message: "Streak restored", data: await stateFor(req.user!.id) });
});

export default router;
