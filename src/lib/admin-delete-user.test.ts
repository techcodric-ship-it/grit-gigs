import { describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import {
  AdminDeleteUserError,
  assertNotProtectedAccount,
  deleteUserAccount,
} from "./admin-delete-user";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const FOUNDER = "33333333-3333-4333-8333-333333333333";

async function setup() {
  const db = await PGlite.create();
  await db.exec(`
    CREATE TABLE users (id UUID PRIMARY KEY, email TEXT, role TEXT DEFAULT 'USER');
    CREATE TABLE services (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE);
    CREATE TABLE orders (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      service_id UUID NOT NULL REFERENCES services(id),
      buyer_id UUID NOT NULL REFERENCES users(id),
      seller_id UUID NOT NULL REFERENCES users(id));
    CREATE TABLE order_deliveries (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      order_id UUID NOT NULL REFERENCES orders(id));
    CREATE TABLE reviews (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      reviewer_id UUID NOT NULL REFERENCES users(id),
      reviewee_id UUID NOT NULL REFERENCES users(id),
      service_id UUID REFERENCES services(id),
      order_id UUID UNIQUE REFERENCES orders(id));
    CREATE TABLE barter_matches (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user1_id UUID REFERENCES users(id), user2_id UUID REFERENCES users(id));
    CREATE TABLE barter_deliveries (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      match_id UUID NOT NULL REFERENCES barter_matches(id) ON DELETE CASCADE,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE);
    CREATE TABLE projects (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE);
    CREATE TABLE project_bids (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE);
    CREATE TABLE conversations (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user1_id UUID NOT NULL REFERENCES users(id),
      user2_id UUID NOT NULL REFERENCES users(id),
      order_id UUID UNIQUE REFERENCES orders(id),
      match_id UUID UNIQUE REFERENCES barter_matches(id),
      project_bid_id UUID REFERENCES project_bids(id));
    CREATE TABLE transactions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id));
    CREATE TABLE pulse_posts (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE);
  `);
  return db;
}

const q =
  (db: PGlite) =>
  async (text: string, params?: unknown[]) =>
    db.query(text, params as never[]) as Promise<{
      rows: Record<string, unknown>[];
    }>;

describe("admin delete user (brand-lime-112/113)", { timeout: 60000 }, () => {
  it("clears unknown prod-only blockers dynamically (113)", async () => {
    const db = await setup();
    // Tables the repo schema does not know about, referencing the user
    // and a cascade-deleted child with NO ACTION — the live failure
    // mode after brand-lime-112.
    await db.exec(`
      CREATE TABLE freelance_wallets (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE);
      CREATE TABLE withdrawal_requests (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        wallet_id UUID NOT NULL REFERENCES freelance_wallets(id),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        amount REAL NOT NULL);
      CREATE TABLE legacy_notes (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        owner_id UUID NOT NULL REFERENCES users(id));
      CREATE TABLE legacy_post_flags (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        post_id UUID NOT NULL REFERENCES pulse_posts(id));
      CREATE TABLE legacy_flag_reviews (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        flag_id UUID NOT NULL REFERENCES legacy_post_flags(id));
      CREATE TABLE gritscore_scans (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL);
      CREATE TABLE gritscore_entitlements (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL);
    `);
    await db.query(
      "INSERT INTO users (id,email) VALUES ($1,'a@test.in'),($2,'b@test.in')",
      [U1, U2],
    );
    const wallet = (
      await db.query(
        "INSERT INTO freelance_wallets (user_id) VALUES ($1) RETURNING id",
        [U1],
      )
    ).rows[0] as { id: string };
    await db.query(
      "INSERT INTO withdrawal_requests (wallet_id,user_id,amount) VALUES ($1,$2,1)",
      [wallet.id, U1],
    );
    await db.query("INSERT INTO legacy_notes (owner_id) VALUES ($1)", [U1]);
    await db.query("INSERT INTO legacy_notes (owner_id) VALUES ($1)", [U2]);
    const post = (
      await db.query(
        "INSERT INTO pulse_posts (user_id) VALUES ($1) RETURNING id",
        [U1],
      )
    ).rows[0] as { id: string };
    const flag = (
      await db.query(
        "INSERT INTO legacy_post_flags (post_id) VALUES ($1) RETURNING id",
        [post.id],
      )
    ).rows[0] as { id: string };
    await db.query(
      "INSERT INTO legacy_flag_reviews (flag_id) VALUES ($1)",
      [flag.id],
    );
    await db.query("INSERT INTO gritscore_scans (user_id) VALUES ($1)", [U1]);
    await db.query(
      "INSERT INTO gritscore_entitlements (user_id) VALUES ($1)",
      [U1],
    );

    await db.exec("BEGIN");
    await deleteUserAccount(q(db), U1);
    await db.exec("COMMIT");

    const left = await db.query("SELECT id FROM users");
    expect(left.rows).toHaveLength(1);
    expect((left.rows[0] as { id: string }).id).toBe(U2);
    for (const t of [
      "freelance_wallets",
      "withdrawal_requests",
      "legacy_post_flags",
      "legacy_flag_reviews",
      "pulse_posts",
      "gritscore_scans",
      "gritscore_entitlements",
    ]) {
      const r = await db.query(`SELECT count(*)::int AS n FROM ${t}`);
      expect((r.rows[0] as { n: number }).n, t).toBe(0);
    }
    // The other user's legacy row survives.
    const notes = await db.query("SELECT count(*)::int AS n FROM legacy_notes");
    expect((notes.rows[0] as { n: number }).n).toBe(1);
    await db.close();
  });

  it("works when pre-clean tables do not exist in this database (113)", async () => {
    const db = await PGlite.create();
    await db.exec(`
      CREATE TABLE users (id UUID PRIMARY KEY, email TEXT, role TEXT DEFAULT 'USER');
      CREATE TABLE legacy_notes (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        owner_id UUID NOT NULL REFERENCES users(id));
    `);
    await db.query("INSERT INTO users (id,email) VALUES ($1,'a@test.in')", [U1]);
    await db.query("INSERT INTO legacy_notes (owner_id) VALUES ($1)", [U1]);
    await db.exec("BEGIN");
    await deleteUserAccount(q(db), U1);
    await db.exec("COMMIT");
    const left = await db.query("SELECT count(*)::int AS n FROM users");
    expect((left.rows[0] as { n: number }).n).toBe(0);
    await db.close();
  });

  it("deletes a user blocked by reviews, conversations and other buyers' orders", async () => {
    const db = await setup();
    await db.query(
      "INSERT INTO users (id,email) VALUES ($1,'a@test.in'),($2,'b@test.in')",
      [U1, U2],
    );
    // User's service, bought by the OTHER user, with delivery + review +
    // a conversation tied to that order (all non-cascading blockers).
    const svc = (
      await db.query("INSERT INTO services (seller_id) VALUES ($1) RETURNING id", [U1])
    ).rows[0] as { id: string };
    const ord = (
      await db.query(
        "INSERT INTO orders (service_id,buyer_id,seller_id) VALUES ($1,$2,$3) RETURNING id",
        [svc.id, U2, U1],
      )
    ).rows[0] as { id: string };
    await db.query("INSERT INTO order_deliveries (order_id) VALUES ($1)", [ord.id]);
    await db.query(
      "INSERT INTO reviews (reviewer_id,reviewee_id,service_id,order_id) VALUES ($1,$2,$3,$4)",
      [U2, U1, svc.id, ord.id],
    );
    // Review with NO order at all (old code skipped review cleanup then).
    await db.query(
      "INSERT INTO reviews (reviewer_id,reviewee_id) VALUES ($1,$2)",
      [U1, U2],
    );
    await db.query(
      "INSERT INTO conversations (user1_id,user2_id,order_id) VALUES ($1,$2,$3)",
      [U2, U1, ord.id],
    );
    const match = (
      await db.query(
        "INSERT INTO barter_matches (user1_id,user2_id) VALUES ($1,$2) RETURNING id",
        [U1, U2],
      )
    ).rows[0] as { id: string };
    await db.query(
      "INSERT INTO conversations (user1_id,user2_id,match_id) VALUES ($1,$2,$3)",
      [U1, U2, match.id],
    );
    await db.query("INSERT INTO transactions (user_id) VALUES ($1)", [U1]);
    await db.query("INSERT INTO pulse_posts (user_id) VALUES ($1)", [U1]);

    await db.exec("BEGIN");
    await deleteUserAccount(q(db), U1);
    await db.exec("COMMIT");

    const left = await db.query("SELECT id FROM users");
    expect(left.rows).toHaveLength(1);
    expect((left.rows[0] as { id: string }).id).toBe(U2);
    for (const t of ["orders", "reviews", "conversations", "barter_matches", "transactions", "pulse_posts", "services"]) {
      const r = await db.query(`SELECT count(*)::int AS n FROM ${t}`);
      expect((r.rows[0] as { n: number }).n, t).toBe(0);
    }
    await db.close();
  });

  it("refuses the founder/admin account and bad ids with clear errors", async () => {
    const db = await setup();
    await db.query("INSERT INTO users (id,email,role) VALUES ($1,'amuthavananfl@gmail.com','USER')", [FOUNDER]);
    await expect(deleteUserAccount(q(db), FOUNDER)).rejects.toMatchObject({
      status: 403,
    });
    await expect(deleteUserAccount(q(db), "not-a-uuid")).rejects.toBeInstanceOf(
      AdminDeleteUserError,
    );
    await expect(
      deleteUserAccount(q(db), "99999999-9999-4999-8999-999999999999"),
    ).rejects.toMatchObject({ status: 404 });
    expect(() =>
      assertNotProtectedAccount({ email: "x@test.in", role: "ADMIN" }),
    ).toThrow(/founder\/admin/);
    await db.close();
  });
});
