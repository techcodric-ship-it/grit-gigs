// Read-only pending-work diagnostic. Aggregates only, no emails/PII printed.
const { readFileSync } = require('fs');
const { resolve } = require('path');
const { Client } = require('pg');

const envPath = resolve(__dirname, '..', '.env');
const env = {};
readFileSync(envPath, 'utf-8').split(/\r?\n/).forEach((line) => {
  const t = line.trim();
  if (!t || t.startsWith('#')) return;
  const eq = t.indexOf('=');
  if (eq === -1) return;
  env[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
});
if (!env.DATABASE_URL) { console.error('Missing DATABASE_URL'); process.exit(1); }

async function main() {
  const c = new Client({ connectionString: env.DATABASE_URL });
  await c.connect();
  const q = async (name, sql) => { const r = await c.query(sql); console.log(`\n== ${name} ==`); console.table(r.rows); };
  await q('pending_barter_matches', `
    select status, count(*)::int as matches,
      count(distinct user1_id)::int as user1s, count(distinct user2_id)::int as user2s,
      sum(case when created_at < now() - interval '24 hours' then 1 else 0 end)::int as older_24h,
      sum(case when created_at < now() - interval '72 hours' then 1 else 0 end)::int as older_72h
    from barter_matches where status='PENDING' group by status`);
  await q('pending_community_orders', `
    select kind, status, count(*)::int as orders,
      count(distinct seller_id)::int as sellers, count(distinct buyer_id)::int as buyers,
      sum(case when created_at < now() - interval '24 hours' then 1 else 0 end)::int as older_24h,
      sum(case when created_at < now() - interval '72 hours' then 1 else 0 end)::int as older_72h
    from community_orders where status='PENDING' group by kind, status order by orders desc`);
  await q('stale_orders_recipients', `
    select count(distinct seller_id)::int as sellers_with_pending_orders
    from community_orders where status='PENDING' and created_at < now() - interval '24 hours'`);
  await q('activation_events', `
    select event, count(*)::int as total, count(distinct user_id)::int as users
    from activation_events where created_at >= now() - interval '7 days' group by event order by total desc`);
  await c.end();
}
main().catch((e) => { console.error(e.message || e); process.exit(1); });
