import { and, eq, gt, inArray } from "drizzle-orm";
import { db } from "../db";
import { gritscoreEntitlementsTable } from "../gritscore/schema";

// Attach isPro (active GritScore Pro) to user-shaped objects in place.
// kycVerified comes from the users select at each call site. Decorative:
// never fail a request because the badge lookup hiccuped.
export async function attachIsPro(users: any[]): Promise<void> {
  const list = (users || []).filter((u) => u && u.id);
  if (!list.length) return;
  const ids = [...new Set(list.map((u) => u.id))];
  const proIds = new Set<string>();
  try {
    const pros = await db
      .select({ userId: gritscoreEntitlementsTable.userId })
      .from(gritscoreEntitlementsTable)
      .where(and(
        inArray(gritscoreEntitlementsTable.userId, ids),
        eq(gritscoreEntitlementsTable.kind, "GRITSCORE_PRO"),
        eq(gritscoreEntitlementsTable.status, "ACTIVE"),
        gt(gritscoreEntitlementsTable.expiresAt, new Date()),
      ));
    for (const r of pros) proIds.add(r.userId);
  } catch { /* badge only */ }
  for (const u of list) u.isPro = proIds.has(u.id);
}
