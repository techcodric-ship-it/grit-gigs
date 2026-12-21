// Run:
//   node scripts/send-reactivation-old-users.js --dry-run --limit=70
//   node scripts/send-reactivation-old-users.js --send --limit=70
//
// Sends a reactivation email to old/inactive users (no recent post).
// Default is DRY RUN. Nothing is sent unless --send is passed.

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

const RESEND_API_KEY = env.RESEND_API_KEY;
const DATABASE_URL = env.DATABASE_URL;
const FROM_EMAIL = env.EMAIL_FROM || 'Grit&Gigs <team@gritandgigs.in>';
const APP_URL = (env.APP_URL || 'https://www.gritandgigs.in').trim();
const REPLY_TO = env.REPLY_TO_EMAIL || 'gritandgigsofficial@gmail.com';
// Never email the same address twice across reactivation batches.
const EXCLUDED = [
  ...(process.env.REACTIVATED_BATCH1_EMAILS || '').split(','),
  ...(process.env.REACTIVATED_BATCH2_EMAILS || '').split(','),
  ...(process.env.REACTIVATED_BATCH3_EMAILS || '').split(','),
  ...(process.env.REACTIVATED_BATCH4_EMAILS || '').split(','),
  ...(process.env.REACTIVATED_BATCH5_EMAILS || '').split(','),
]
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

const SEND = process.argv.includes('--send');
const DRY_RUN = !SEND;
const limitArg = process.argv.find((a) => a.startsWith('--limit='));
const LIMIT = Math.min(100, Math.max(1, Number(limitArg ? limitArg.split('=')[1] : 70) || 70));
const ADMIN_EMAIL = 'amuthavananfl@gmail.com';

if (!RESEND_API_KEY) { console.error('Missing RESEND_API_KEY in .env'); process.exit(1); }
if (!DATABASE_URL) { console.error('Missing DATABASE_URL in .env'); process.exit(1); }

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildEmail(firstName) {
  const name = esc((firstName || '').trim() || 'there');
  const feedUrl = `${APP_URL}/feed`;
  const subject = 'One small thing you can post on Grit&Gigs';
  const text = `Hey ${name},

I noticed you signed up on Grit&Gigs a while back.

If you're still building or learning something, try posting one simple barter:

What you can offer + what you need in return.

Example: "I can edit reels, need a logo."

Post it here: ${feedUrl}

No pressure - even one small post is enough.

- Amuthavanan
Grit&Gigs`;

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0;padding:0;background:#f6f5fb;font-family:Arial,Helvetica,sans-serif;color:#1f1f2a;">
  <div style="max-width:560px;margin:0 auto;padding:24px 16px;">
    <div style="background:#ffffff;border:1px solid #ece8f7;border-radius:16px;padding:28px 24px;">
      <div style="font-size:13px;font-weight:700;color:#6C3FE8;letter-spacing:.04em;margin-bottom:18px;">GRIT&amp;GIGS</div>
      <p style="margin:0 0 14px;font-size:15px;line-height:1.7;">Hey ${name},</p>
      <p style="margin:0 0 14px;font-size:15px;line-height:1.7;">I noticed you signed up on Grit&amp;Gigs a while back.</p>
      <p style="margin:0 0 14px;font-size:15px;line-height:1.7;">If you’re still building or learning something, try posting one simple barter:</p>
      <p style="margin:0 0 16px;font-size:15px;line-height:1.7;"><strong>What you can offer + what you need in return.</strong></p>
      <div style="margin:0 0 20px;padding:14px 16px;background:#f7f4ff;border:1px solid #e7defd;border-radius:12px;font-size:14px;line-height:1.7;color:#3f3563;">
        Example: “I can edit reels, need a logo.”
      </div>
      <p style="margin:0 0 22px;">
        <a href="${feedUrl}" style="display:inline-block;background:#6C3FE8;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 20px;border-radius:10px;">Post a barter</a>
      </p>
      <p style="margin:0 0 18px;font-size:14px;line-height:1.7;color:#5f5a72;">No pressure — even one small post is enough.</p>
      <p style="margin:0;font-size:14px;line-height:1.7;color:#1f1f2a;">— Amuthavanan<br/><span style="color:#6b657c;">Grit&amp;Gigs</span></p>
    </div>
    <p style="margin:14px 4px 0;font-size:12px;line-height:1.6;color:#8a8697;">
      You’re getting this because you have a Grit&amp;Gigs account.
      If you don’t want emails like this, just reply and I’ll stop.
    </p>
  </div>
</body>
</html>`;

  return { subject, text, html };
}

async function sendOne(to, subject, html, text) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: FROM_EMAIL,
      to,
      subject,
      html,
      text,
      reply_to: REPLY_TO,
    }),
  });
  const body = await res.text();
  let id = null;
  try { id = JSON.parse(body).id || null; } catch (_) { /* non-JSON error body */ }
  return { ok: res.ok, status: res.status, body: body.slice(0, 300), id };
}

async function main() {
  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();

  const { rows } = await client.query(
    `
    SELECT
      u.email,
      u.first_name,
      u.created_at,
      u.last_login_at,
      COUNT(p.id)::int AS post_count,
      MAX(p.created_at) AS last_post_at
    FROM users u
    LEFT JOIN community_posts p ON p.user_id = u.id
    WHERE u.is_active = true
      AND u.email IS NOT NULL
      AND lower(u.email) <> $1
      AND NOT (lower(u.email) = ANY($3::text[]))
      AND u.created_at < NOW() - INTERVAL '7 days'
    GROUP BY u.id, u.email, u.first_name, u.created_at, u.last_login_at
    HAVING COALESCE(MAX(p.created_at), '1970-01-01'::timestamptz) < NOW() - INTERVAL '30 days'
    ORDER BY
      (COUNT(p.id) = 0) DESC,
      COALESCE(u.last_login_at, u.created_at) ASC,
      u.created_at ASC
    LIMIT $2
    `,
    [ADMIN_EMAIL, LIMIT, EXCLUDED]
  );

  console.log(`${DRY_RUN ? 'DRY RUN' : 'SEND MODE'}: ${rows.length} users selected (limit ${LIMIT}, excluded ${EXCLUDED.length}).`);
  rows.forEach((u, i) => {
    const name = (u.first_name || '').trim() || '(no name)';
    console.log(`${String(i + 1).padStart(2, '0')}. ${u.email} | ${name} | posts=${u.post_count} | last_login=${u.last_login_at || 'never'} | created=${u.created_at.toISOString().slice(0, 10)}`);
  });

  if (DRY_RUN) {
    console.log('\nNo emails sent. Re-run with --send to actually send.');
    await client.end();
    return;
  }

  let sent = 0;
  let failed = 0;
  for (const u of rows) {
    const { subject, html, text } = buildEmail(u.first_name);
    const r = await sendOne(u.email, subject, html, text);
    if (r.ok) {
      sent++;
      console.log(`SENT ${sent}/${rows.length}: ${u.email} | resend_id=${r.id || 'unknown'}`);
    } else {
      failed++;
      console.error(`FAILED: ${u.email} | ${r.status} | ${r.body}`);
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 700));
  }

  console.log(`\nDone. Sent=${sent} Failed=${failed} Total=${rows.length}`);
  await client.end();
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
