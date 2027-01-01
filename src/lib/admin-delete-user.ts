/**
 * Admin hard-delete of a user account (brand-lime-112, hardened 113).
 *
 * History: the original route deleted a hand-picked list of tables
 * outside any transaction and died on foreign keys. brand-lime-112
 * moved the known non-cascading tables (conversations -> orders /
 * matches / bids, reviews, other buyers' orders on the user's
 * services, barter matches, transactions) into one transaction — and
 * deleting the founder's own second account STILL failed live with
 * only "Something went wrong. Please try again." in admin. The
 * production database evidently carries a referencing row/table the
 * repo schema audit did not predict (prod tables were created by a
 * mix of drizzle, bootstrap DDL and one-off scripts over time), so a
 * hand-maintained list is not enough.
 *
 * brand-lime-113 therefore deletes dynamically: every DELETE runs
 * under a savepoint; on a foreign-key violation (23503) the blocking
 * table/constraint/key are read from the Postgres error itself, the
 * referencing rows are deleted (recursively, same mechanism), and
 * the original delete is retried. CASCADE / SET NULL references
 * never raise, so only genuine NO ACTION / RESTRICT blockers are
 * cleared — exactly the rows that must go for the account to be
 * deleted. Pre-clean statements for tables/columns that do not exist
 * in a given database flavour are skipped instead of failing the
 * whole delete.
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

interface PgErrorLike {
  code?: string;
  constraint?: string;
  detail?: string;
  table?: string;
  message?: string;
}

const asPgError = (e: unknown): PgErrorLike =>
  e && typeof e === "object" ? (e as PgErrorLike) : {};

/**
 * Parse a Postgres FK-violation detail:
 *   Key (id)=(1111...) is still referenced from table "withdrawal_requests".
 *   Key (a, b)=(1, 2) is still referenced from table "child".
 */
export function parseFkBlocker(detail: string | undefined): {
  childTable: string;
  keyValues: string[];
} | null {
  if (!detail) return null;
  const m = detail.match(
    /Key \(([^)]+)\)=\((.*)\) is still referenced from table "([^"]+)"/,
  );
  if (!m) return null;
  return { childTable: m[3], keyValues: m[2].split(", ") };
}

const quoteIdent = (name: string) => `"${name.replace(/"/g, '""')}"`;

let savepointSeq = 0;

/**
 * Run one DELETE; whenever Postgres reports a referencing row still
 * blocks it, delete those referencing rows first (recursively) and
 * retry. Bounded so a pathological graph fails loudly instead of
 * looping forever.
 */
async function deleteClearingBlockers(
  query: QueryFn,
  text: string,
  params: unknown[],
  depth = 0,
): Promise<void> {
  if (depth > 25) {
    throw new AdminDeleteUserError(
      500,
      "Delete blocked by too many nested references",
    );
  }
  for (let attempt = 0; attempt < 200; attempt++) {
    const sp = `admin_delete_sp_${++savepointSeq}`;
    await query(`SAVEPOINT ${sp}`);
    try {
      await query(text, params);
      await query(`RELEASE SAVEPOINT ${sp}`);
      return;
    } catch (e) {
      await query(`ROLLBACK TO SAVEPOINT ${sp}`).catch(() => {});
      await query(`RELEASE SAVEPOINT ${sp}`).catch(() => {});
      const pg = asPgError(e);
      if (pg.code !== "23503") throw e;
      const blocker = parseFkBlocker(pg.detail);
      if (!blocker || !pg.constraint) throw e;

      // Resolve the child columns of the exact constraint that fired.
      const cols = await query(
        `SELECT a.attname AS child_column
           FROM pg_constraint con
           JOIN pg_class c ON c.oid = con.conrelid
           JOIN LATERAL unnest(con.conkey) WITH ORDINALITY AS k(attnum, ord) ON true
           JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = k.attnum
          WHERE con.conname = $1 AND con.contype = 'f' AND c.relname = $2
          ORDER BY k.ord`,
        [pg.constraint, blocker.childTable],
      );
      const childColumns = cols.rows.map((r) => String(r.child_column));
      if (
        childColumns.length === 0 ||
        childColumns.length !== blocker.keyValues.length
      ) {
        throw e;
      }
      const where = childColumns
        .map((col, i) => `${quoteIdent(col)} = $${i + 1}`)
        .join(" AND ");
      await deleteClearingBlockers(
        query,
        `DELETE FROM ${quoteIdent(blocker.childTable)} WHERE ${where}`,
        blocker.keyValues,
        depth + 1,
      );
      // Loop: retry the original delete now that the blocker is gone.
    }
  }
  throw new AdminDeleteUserError(
    500,
    "Delete kept hitting new referencing rows; giving up",
  );
}

/**
 * Pre-clean statements name tables/columns from the current schema.
 * A production database created by older scripts may not have all of
 * them; a missing table/column must skip that statement, not fail
 * the delete (the dynamic blocker clearing still protects the final
 * delete).
 */
async function deleteIfPresent(
  query: QueryFn,
  text: string,
  params: unknown[],
): Promise<void> {
  try {
    await deleteClearingBlockers(query, text, params);
  } catch (e) {
    const code = asPgError(e).code;
    if (code === "42P01" || code === "42703") return; // undefined table/column
    throw e;
  }
}

/**
 * Delete a user and every row that references them.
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

  // Known non-cascading references first (cheaper than discovering
  // them one FK violation at a time): conversations tied to orders /
  // matches / bids, reviews, deliveries, orders, barter, money rows.
  const preclean: string[] = [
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
    `DELETE FROM reviews
      WHERE reviewer_id = $1 OR reviewee_id = $1
         OR order_id IN (SELECT id FROM orders
                          WHERE buyer_id = $1 OR seller_id = $1
                             OR service_id IN (SELECT id FROM services WHERE seller_id = $1))
         OR service_id IN (SELECT id FROM services WHERE seller_id = $1)`,
    `DELETE FROM order_deliveries
      WHERE order_id IN (SELECT id FROM orders
                          WHERE buyer_id = $1 OR seller_id = $1
                             OR service_id IN (SELECT id FROM services WHERE seller_id = $1))`,
    `DELETE FROM orders
      WHERE buyer_id = $1 OR seller_id = $1
         OR service_id IN (SELECT id FROM services WHERE seller_id = $1)`,
    `DELETE FROM barter_deliveries
      WHERE user_id = $1
         OR match_id IN (SELECT id FROM barter_matches
                          WHERE user1_id = $1 OR user2_id = $1)`,
    "DELETE FROM barter_matches WHERE user1_id = $1 OR user2_id = $1",
    // Withdrawal rows reference the wallet with no cascade; clear
    // them explicitly so the wallet cascade can never be blocked.
    "DELETE FROM withdrawal_requests WHERE user_id = $1",
    "DELETE FROM transactions WHERE user_id = $1",
    // No-FK account data: remove it too so nothing is orphaned.
    "DELETE FROM gritscore_scans WHERE user_id = $1",
    "DELETE FROM gritscore_entitlements WHERE user_id = $1",
  ];
  for (const sql of preclean) {
    await deleteIfPresent(query, sql, [userId]);
  }

  // Final delete: CASCADE / SET NULL references resolve themselves;
  // any remaining NO ACTION blocker (including tables this repo does
  // not know about) is cleared dynamically from the FK error.
  await deleteClearingBlockers(query, "DELETE FROM users WHERE id = $1", [
    userId,
  ]);
}
