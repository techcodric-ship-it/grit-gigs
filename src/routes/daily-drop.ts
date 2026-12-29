import { Router, type IRouter } from "express";
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import {
  db, usersTable, notificationsTable, barterRequestsTable, barterMatchesTable,
  conversationsTable, dailyDropEntriesTable, dailyDropMatchesTable,
} from "../db";
import { authenticate } from "../middlewares/authenticate";
import { attachIsPro } from "../lib/verified-badges";
import { logger } from "../lib/logger";
import {
  DAILY_DROP_SLOTS, addDaysKey, computeStreak, dropRevealAt, istDateKey,
  nextDropAt, nextDropDateKey, pairDailyDrop,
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

/** Lazily create today's pairs once the Pro early-reveal window opens.
 * Free members only see/accept their pair from 9:00 AM IST. */
async function runMatching(now = new Date()) {
  const today = istDateKey(now);
  if (!TEST_MODE && now.getTime() < dropRevealAt(today).getTime() - EARLY_MS) return;
  const queued = await db.select().from(dailyDropEntriesTable)
    .where(and(eq(dailyDropEntriesTable.dropDate, today), eq(dailyDropEntriesTable.status, "QUEUED")));
  if (queued.length < 2) return;
  for (const [a, b] of pairDailyDrop(queued)) {
    try {
      // Atomically claim both queue entries so concurrent state loads
      // cannot pair the same member twice.
      const claimed = await db.update(dailyDropEntriesTable).set({ status: "MATCHED", updatedAt: now })
        .where(and(inArray(dailyDropEntriesTable.id, [a.id, b.id]), eq(dailyDropEntriesTable.status, "QUEUED"))).returning();
      if (claimed.length !== 2) continue;
      const [match] = await db.insert(dailyDropMatchesTable).values({
        dropDate: today, entry1Id: a.id, entry2Id: b.id, user1Id: a.userId, user2Id: b.userId,
        expiresAt: new Date((TEST_MODE ? now.getTime() : dropRevealAt(today).getTime()) + 2 * 60 * 60 * 1000),
      }).returning();
      await db.insert(notificationsTable).values([a.userId, b.userId].map((userId) => ({
        userId, type: "DAILY_DROP_MATCH", title: "Your Daily Match Drop is ready",
        message: "Accept within 2 hours of the 9 AM reveal or the slot is released.",
        linkUrl: "/feed?drop=1",
      })));
      void match;
    } catch (err) { logger.error({ err }, "daily drop pairing failed"); }
  }
}

async function stateFor(userId: string) {
  const now = new Date();
  await expireStale(now);
  await runMatching(now);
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
      myOffer: mine?.offer, myNeed: mine?.need, otherOffer: theirs?.offer, otherNeed: theirs?.need,
    };
  }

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
    entry: queueEntry ? { id: queueEntry.id, offer: queueEntry.offer, need: queueEntry.need, status: queueEntry.status, dropDate: queueEntry.dropDate } : null,
    todayEntry: todayEntry ? { id: todayEntry.id, offer: todayEntry.offer, need: todayEntry.need, status: todayEntry.status, dropDate: todayEntry.dropDate } : null,
    match, streak, canRestoreStreak,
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
    await db.update(dailyDropEntriesTable).set({ offer, need, status: "QUEUED", isPriority: pro, updatedAt: new Date() })
      .where(eq(dailyDropEntriesTable.id, existing.id));
  } else {
    await db.insert(dailyDropEntriesTable).values({ userId: req.user!.id, dropDate: targetDate, offer, need, isPriority: pro });
  }
  res.status(201).json({ success: true, message: "You are in the Drop", data: await stateFor(req.user!.id) });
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
