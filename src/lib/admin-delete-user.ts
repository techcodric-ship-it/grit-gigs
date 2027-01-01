/**
 * Admin hard-delete of a user account (brand-lime-112).
 *
 * The old route deleted a hand-picked list of tables outside any
 * transaction, in an order that still left foreign keys pointing at the
 * rows being removed:
 *   - conversations.order_id / match_id / project_bid_id (no cascade)
 *     blocked deleting the user's orders, barter matches and bids;
 *   - reviews were only deleted when the user had orders, so a review
 *     written/received without an own order blocked the final delete;
 *   - orders/reviews referencing the user's services (other buyers)
 *     blocked the services cascade;
 *   - a failure halfway left the account half-deleted.
 * The admin UI then showed only "Something went wrong. Please try again."
 *
 * Everything else referencing users(id) is ON DELETE CASCADE or SET NULL
 * (verified across src/db/schema + migrations), so this only has to clear
 * the non-cascading tables, in dependency order, inside one transaction.
 */

export type QueryFn = (
  text: string,
  params?: unknown[],
) => Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null }>;

export const FOUNDER_EMAIL = "amuthavananfl@gmail.com";

export class AdminDeleteUserError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function assertUserId(id: unknown): string {
  if (typeof id !== "string" || !UUID_RE.test(id)) {
    throw new AdminDeleteUserError(400, "Invalid user id");
  }
  return id;
}

/** The founder/admin account must never be banned or deleted from admin. */
export function assertNotProtectedAccount(user: {
  email?: string | null;
  role?: string | null;
}): void {
  if (
    (user.email ?? "").toLowerCase() === FOUNDER_EMAIL ||
    user.role === "ADMIN"
  ) {
    throw new AdminDeleteUserError(
      403,
      "This is the founder/admin account. It cannot be banned or deleted.",
    );
  }
}

/**
 * Delete a user and the non-cascading rows that reference them.
 * `query` must run on a single connection already inside a transaction
 * (BEGIN/COMMIT/ROLLBACK are the caller's job).
 */
export async function deleteUserAccount(
  query: QueryFn,
  userId: string,
): Promise<void> {
  assertUserId(userId);
  const found = await query(
    "SELECT id, email, role FROM users WHERE id = $1 FOR UPDATE",
    [userId],
  );
  const user = found.rows[0];
  if (!user) throw new AdminDeleteUserError(404, "User not found");
  assertNotProtectedAccount(user as { email?: string; role?: string });

  // Conversations first: they reference orders, barter matches and
  // project bids with no cascade, and their messages cascade from them.
  await query(
    `DELETE FROM conversations
      WHERE user1_id = $1 OR user2_id = $1
         OR order_id IN (SELECT id FROM orders
                          WHERE buyer_id = $1 OR seller_id = $1
                             OR service_id IN (SELECT id FROM services WHERE seller_id = $1))
         OR match_id IN (SELECT id FROM barter_matches
                          WHERE user1_id = $1 OR user2_id = $1)
         OR project_bid_id IN (SELECT id FROM project_bids
                                WHERE user_id = $1
                                   OR project_id IN (SELECT id FROM projects WHERE user_id = $1))`,
    [userId],
  );
  // Reviews: unconditional (the old code skipped this when the user had
  // no orders) and including reviews of the user's services by others.
  await query(
    `DELETE FROM reviews
      WHERE reviewer_id = $1 OR reviewee_id = $1
         OR order_id IN (SELECT id FROM orders
                          WHERE buyer_id = $1 OR seller_id = $1
                             OR service_id IN (SELECT id FROM services WHERE seller_id = $1))
         OR service_id IN (SELECT id FROM services WHERE seller_id = $1)`,
    [userId],
  );
  await query(
    `DELETE FROM order_deliveries
      WHERE order_id IN (SELECT id FROM orders
                          WHERE buyer_id = $1 OR seller_id = $1
                             OR service_id IN (SELECT id FROM services WHERE seller_id = $1))`,
    [userId],
  );
  await query(
    `DELETE FROM orders
      WHERE buyer_id = $1 OR seller_id = $1
         OR service_id IN (SELECT id FROM services WHERE seller_id = $1)`,
    [userId],
  );
  await query(
    `DELETE FROM barter_deliveries
      WHERE user_id = $1
         OR match_id IN (SELECT id FROM barter_matches
                          WHERE user1_id = $1 OR user2_id = $1)`,
    [userId],
  );
  await query(
    "DELETE FROM barter_matches WHERE user1_id = $1 OR user2_id = $1",
    [userId],
  );
  await query("DELETE FROM transactions WHERE user_id = $1", [userId]);
  // Final delete: every remaining reference is CASCADE or SET NULL.
  await query("DELETE FROM users WHERE id = $1", [userId]);
}
