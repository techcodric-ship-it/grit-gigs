// Reactivation campaign v2 — "Your skill can buy what money cannot"
//
//   node scripts/send-reactivation-v2.js --count-only
//   node scripts/send-reactivation-v2.js --dry-run --limit=100 --provider=resend
//   node scripts/send-reactivation-v2.js --send --limit=100 --provider=resend --exclude-file=.reactivation-batch6-sent
//   node scripts/send-reactivation-v2.js --send --limit=300 --provider=brevo --exclude-file=.reactivation-batch6-sent --verify
//
// Never prints recipient addresses, message IDs, or secrets — counts only.
// Default is DRY RUN. Nothing is sent unless --send is passed.

const { readFileSync, writeFileSync, existsSync } = require('fs');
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

const DATABASE_URL = env.DATABASE_URL;
const APP_URL = (env.APP_URL || 'https://www.gritandgigs.in').trim();
const RESEND_API_KEY = env.RESEND_API_KEY;
const BREVO_API_KEY = process.env.BREVO_API_KEY || '';
const rawSender = process.env.BREVO_SENDER_EMAIL || env.EMAIL_FROM || 'team@gritandgigs.in';
const SENDER_EMAIL = rawSender.includes('<') ? rawSender.match(/<([^>]+)>/)[1] : rawSender;
const SENDER_NAME = process.env.BREVO_SENDER_NAME || 'Grit&Gigs';
const REPLY_TO = process.env.REPLY_TO_EMAIL || env.REPLY_TO_EMAIL || 'gritandgigsofficial@gmail.com';
const ADMIN_EMAIL = 'amuthavananfl@gmail.com';
const SUBJECT = 'Your skill can buy what money cannot';

const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
};
const SEND = process.argv.includes('--send');
const COUNT_ONLY = process.argv.includes('--count-only');
const VERIFY = process.argv.includes('--verify');
const ALLOW_REPEAT = process.argv.includes('--allow-repeat');
const PROVIDER = String(arg('provider', 'resend')).toLowerCase();
const LIMIT = Math.min(500, Math.max(1, Number(arg('limit', '100')) || 100));
const EXCLUDE_FILE = arg('exclude-file', '');
const HARD_BOUNCE_FILE = arg('hard-bounce-file', '');
const OUT_FILE = arg('out-file', '');

const EXCLUDED = new Set(
  [
    ...(ALLOW_REPEAT ? [] : (process.env.REACTIVATED_BATCH1_EMAILS || '').split(',')),
    ...(ALLOW_REPEAT ? [] : (process.env.REACTIVATED_BATCH2_EMAILS || '').split(',')),
    ...(ALLOW_REPEAT ? [] : (process.env.REACTIVATED_BATCH3_EMAILS || '').split(',')),
    ...(ALLOW_REPEAT ? [] : (process.env.REACTIVATED_BATCH4_EMAILS || '').split(',')),
    ...(ALLOW_REPEAT ? [] : (process.env.REACTIVATED_BATCH5_EMAILS || '').split(',')),
    ...(ALLOW_REPEAT ? [] : (process.env.REACTIVATED_BATCH6_EMAILS || '').split(',')),
  ]
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
);

for (const file of [EXCLUDE_FILE, HARD_BOUNCE_FILE]) {
  if (file && existsSync(resolve(__dirname, '..', file))) {
    readFileSync(resolve(__dirname, '..', file), 'utf-8')
      .split(/\r?\n/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
      .forEach((e) => EXCLUDED.add(e));
  }
}

if (!DATABASE_URL) { console.error('Missing DATABASE_URL in .env'); process.exit(1); }
if (SEND && PROVIDER === 'resend' && !RESEND_API_KEY) { console.error('Missing RESEND_API_KEY in .env'); process.exit(1); }
if (SEND && PROVIDER === 'brevo' && !BREVO_API_KEY) { console.error('Missing BREVO_API_KEY'); process.exit(1); }
if (SEND && PROVIDER !== 'resend' && PROVIDER !== 'brevo') { console.error('Unknown provider'); process.exit(1); }

function esc(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildEmail() {
  const barterUrl = `${APP_URL}/feed`;
  const scoreUrl = `${APP_URL}/gritscore`;

  const text = `Hi,

You joined Grit&Gigs, but your first swap is still waiting.

Post what you can do, say what you need in return, and swap skills. No money. Both sides get proof of work.

Post my first barter: ${barterUrl}
Create my free GritScore card: ${scoreUrl}`;

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0;padding:0;background:#f7f6fb;font-family:Arial,Helvetica,sans-serif;color:#181522;">
  <div style="max-width:560px;margin:0 auto;padding:24px 16px;">
    <div style="background:#ffffff;border:1px solid #ece8f7;border-radius:16px;padding:28px 24px;">
      <p style="margin:0 0 14px;font-size:15px;line-height:1.7;">Hi,</p>
      <p style="margin:0 0 14px;font-size:15px;line-height:1.7;">You joined Grit&amp;Gigs, but your first swap is still waiting.</p>
      <p style="margin:0 0 18px;font-size:15px;line-height:1.7;">Post what you can do, say what you need in return, and swap skills. No money. Both sides get proof of work.</p>
      <p style="margin:0 0 12px;font-size:15px;line-height:1.7;">
        <a href="${barterUrl}" style="color:#6C3FE8;font-weight:700;text-decoration:underline;">Post my first barter: ${esc(barterUrl)}</a>
      </p>
      <p style="margin:0;font-size:15px;line-height:1.7;">
        <a href="${scoreUrl}" style="color:#6C3FE8;font-weight:700;text-decoration:underline;">Create my free GritScore card: ${esc(scoreUrl)}</a>
      </p>
    </div>
  </div>
</body>
</html>`;
  return { subject: SUBJECT, text, html };
}

async function sendResend(to, { subject, html, text }) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.EMAIL_FROM || 'Grit&Gigs <team@gritandgigs.in>',
      to: [to],
      reply_to: REPLY_TO,
      subject,
      html,
      text,
    }),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, id: data.id || '', reason: res.ok ? '' : String(data.message || res.status).slice(0, 60) };
}

async function sendBrevo(to, { subject, html, text }) {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': BREVO_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sender: { email: SENDER_EMAIL, name: SENDER_NAME },
      to: [{ email: to }],
      replyTo: { email: REPLY_TO, name: 'Grit&Gigs' },
      subject,
      htmlContent: html,
      textContent: text,
    }),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, id: data.messageId || '', reason: res.ok ? '' : String(data.message || res.status).slice(0, 60) };
}

async function verifyDelivery(ids) {
  if (!ids.length) return;
  await new Promise((r) => setTimeout(r, 15000));
  if (PROVIDER === 'resend') {
    const tally = {};
    for (const id of ids) {
      const res = await fetch(`https://api.resend.com/emails/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${RESEND_API_KEY}` },
      });
      const data = await res.json().catch(() => ({}));
      const key = res.ok ? String(data.last_event || 'unknown') : `http_${res.status}`;
      tally[key] = (tally[key] || 0) + 1;
      await new Promise((r) => setTimeout(r, 350));
    }
    console.log('DELIVERY_EVENTS: ' + Object.entries(tally).map(([k, v]) => `${k}=${v}`).join(' '));
    return;
  }
  const res = await fetch('https://api.brevo.com/v3/smtp/statistics/events?days=1&limit=2500', {
    headers: { 'api-key': BREVO_API_KEY },
  });
  const data = await res.json().catch(() => ({}));
  const ours = (Array.isArray(data.events) ? data.events : []).filter((e) => e.subject === SUBJECT);
  const tally = {};
  ours.forEach((e) => { tally[String(e.event || 'unknown')] = (tally[String(e.event || 'unknown')] || 0) + 1; });
  console.log('DELIVERY_EVENTS: ' + (Object.entries(tally).map(([k, v]) => `${k}=${v}`).join(' ') || 'pending'));
}

async function main() {
  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();
  const result = await client.query(
    `SELECT u.id, u.email, u.first_name
     FROM users u
     LEFT JOIN community_posts p ON p.user_id = u.id
     WHERE u.is_active = true
       AND u.email IS NOT NULL
       AND lower(u.email) <> $1
       AND NOT (lower(u.email) = ANY($2::text[]))
       AND u.created_at < NOW() - INTERVAL '7 days'
     GROUP BY u.id, u.email, u.first_name
     HAVING COALESCE(MAX(p.created_at), '1970-01-01'::timestamptz) < NOW() - INTERVAL '30 days'
     ORDER BY
       (COUNT(p.id) = 0) DESC,
       COALESCE(u.last_login_at, u.created_at) ASC,
       u.created_at ASC`,
    [ADMIN_EMAIL, [...EXCLUDED]]
  );
  const rows = result.rows;
  console.log(`ELIGIBLE_REMAINING=${rows.length} EXCLUDED=${EXCLUDED.size}`);
  if (COUNT_ONLY) { await client.end(); return; }

  const batch = rows.slice(0, LIMIT);
  console.log(`MODE=${SEND ? 'send' : 'dry-run'} PROVIDER=${PROVIDER} SELECTED=${batch.length} LIMIT=${LIMIT}`);
  if (!SEND) { await client.end(); return; }

  const sendFn = PROVIDER === 'resend' ? sendResend : sendBrevo;
  const accepted = [];
  const ids = [];
  const failures = {};
  for (const u of batch) {
    try {
      const r = await sendFn(u.email.toLowerCase(), buildEmail(u.first_name));
      if (r.ok) {
        accepted.push(u.email.toLowerCase());
        if (r.id) ids.push(r.id);
      } else {
        const key = `http_${r.status}`;
        failures[key] = (failures[key] || 0) + 1;
      }
    } catch (e) {
      failures.network = (failures.network || 0) + 1;
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  console.log(`REQUESTED=${batch.length} ACCEPTED=${accepted.length} FAILED=${batch.length - accepted.length}`);
  if (Object.keys(failures).length) console.log('FAILURE_TALLY: ' + Object.entries(failures).map(([k, v]) => `${k}=${v}`).join(' '));
  if (OUT_FILE) {
    const p = resolve(__dirname, '..', OUT_FILE);
    writeFileSync(p, accepted.join('\n') + '\n', { mode: 0o600 });
  }
  await client.end();
  if (VERIFY) await verifyDelivery(ids);
}

main().catch((e) => { console.error('ERROR: ' + String(e.message || e).slice(0, 160)); process.exit(1); });
