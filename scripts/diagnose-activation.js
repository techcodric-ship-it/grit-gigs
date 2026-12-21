// Read-only activation diagnostic. Prints aggregates only (no PII, no secrets).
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
  const q = async (name, sql) => {
    const r = await c.query(sql);
    console.log(`\n== ${name} ==`);
    console.table(r.rows);
  };

  await q('users_by_month', `
    select to_char(created_at,'YYYY-MM') as month, count(*)::int as users,
      sum(case when email_verified then 1 else 0 end)::int as verified,
      sum(case when last_login_at is not null then 1 else 0 end)::int as ever_logged_in
    from users group by 1 order by 1 desc limit 12`);

  await q('recent_signups_14d', `
    select count(*)::int as signups_14d,
      sum(case when email_verified then 1 else 0 end)::int as verified_14d,
      sum(case when last_login_at >= now()-interval '14 days' then 1 else 0 end)::int as logged_in_14d
    from users where created_at >= now()-interval '14 days'`);

  await q('activation_funnel_active', `
    select
      count(*)::int as total_users,
      sum(case when email_verified then 1 else 0 end)::int as verified,
      sum(case when last_login_at is not null then 1 else 0 end)::int as logged_in_ever,
      sum(case when exists(select 1 from community_posts p where p.user_id=u.id) then 1 else 0 end)::int as posted_any,
      sum(case when exists(select 1 from community_posts p where p.user_id=u.id and p.kind='BARTER') then 1 else 0 end)::int as posted_barter,
      sum(case when exists(select 1 from barter_requests b where b.user_id=u.id) then 1 else 0 end)::int as barter_request,
      sum(case when exists(select 1 from community_comments cc where cc.user_id=u.id) then 1 else 0 end)::int as commented,
      sum(case when exists(select 1 from community_likes cl where cl.user_id=u.id) then 1 else 0 end)::int as liked
    from users u where u.is_active=true`);

  await q('new_users_30d_funnel', `
    select
      count(*)::int as new_users_30d,
      sum(case when last_login_at >= now()-interval '30 days' then 1 else 0 end)::int as logged_in_30d,
      sum(case when exists(select 1 from community_posts p where p.user_id=u.id) then 1 else 0 end)::int as posted_any,
      sum(case when exists(select 1 from community_posts p where p.user_id=u.id and p.kind='BARTER') then 1 else 0 end)::int as posted_barter,
      sum(case when exists(select 1 from barter_requests b where b.user_id=u.id) then 1 else 0 end)::int as barter_request
    from users u where u.is_active=true and u.created_at >= now()-interval '30 days'`);

  await q('posts_by_kind_all', `select kind, count(*)::int as posts from community_posts group by kind order by posts desc`);
  await q('posts_last_30d', `select kind, count(*)::int as posts from community_posts where created_at >= now()-interval '30 days' group by kind order by posts desc`);
  await q('barter_requests_total', `select status, count(*)::int as n from barter_requests group by status order by n desc`);
  await q('barter_matches_total', `select status, count(*)::int as n from barter_matches group by status order by n desc`);
  await q('orders_total', `select status, count(*)::int as n from community_orders group by status order by n desc`);
  await q('recent_posts_7d', `select count(*)::int as posts_7d, count(distinct user_id)::int as posters_7d from community_posts where created_at >= now()-interval '7 days'`);
  await q('recent_logins_7d', `select count(*)::int as users_logged_in_7d from users where last_login_at >= now()-interval '7 days'`);
  await q('signup_to_post', `
    with first_post as (select user_id, min(created_at) first_post_at from community_posts group by user_id)
    select
      count(*)::int as posters,
      round(avg(extract(epoch from (fp.first_post_at-u.created_at))/86400)::numeric,1) as avg_days,
      percentile_disc(0.5) within group (order by extract(epoch from (fp.first_post_at-u.created_at))/86400) as median_days
    from first_post fp join users u on u.id=fp.user_id`);
  await q('barter_posts_missing_want', `
    select count(*)::int as barter_posts_missing_want
    from community_posts where kind='BARTER' and (want_text is null or btrim(want_text)='')`);
  await q('login_audit_7d', `select count(*)::int as login_events_7d, count(distinct user_id)::int as users_7d from login_audit where created_at >= now()-interval '7 days'`).catch(()=>console.log('(login_audit missing)'));

  await c.end();
}
main().catch((e) => { console.error(e.message || e); process.exit(1); });
