// Verify real Resend delivery events for a sent batch.
//
//   RESEND_EMAIL_IDS='id1,id2,...' node scripts/check-resend-delivery.js
//
// Reads RESEND_API_KEY from /opt/gritgigs/.env on the server. The key is never printed.

const { readFileSync } = require('fs');
const { resolve } = require('path');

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
const IDS = (process.env.RESEND_EMAIL_IDS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

if (!RESEND_API_KEY) { console.error('Missing RESEND_API_KEY in .env'); process.exit(1); }
if (!IDS.length) { console.error('Missing RESEND_EMAIL_IDS'); process.exit(1); }

function esc(s) {
  return String(s || '').replace(/[<>]/g, '');
}

async function checkOne(id) {
  const res = await fetch(`https://api.resend.com/emails/${encodeURIComponent(id)}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}` },
  });
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch (_) { /* non-JSON error */ }
  return {
    ok: res.ok,
    status: res.status,
    id,
    to: data.to || [],
    last_event: data.last_event || 'unknown',
    error: res.ok ? '' : String(data.message || text).slice(0, 160),
  };
}

async function main() {
  const results = [];
  for (const id of IDS) {
    results.push(await checkOne(id));
  }

  const tally = {};
  for (const r of results) tally[r.last_event] = (tally[r.last_event] || 0) + 1;

  console.log(`Resend delivery check: ${results.length} message IDs queried.`);
  console.log(`EVENTS: ${Object.entries(tally).map(([k, v]) => `${k}=${v}`).join(' ')}`);

  const problems = results.filter((r) => !r.ok || ['bounced', 'complained', 'failed'].includes(r.last_event));
  if (problems.length) {
    console.log(`PROBLEMS: ${problems.length}`);
    problems.forEach((r) => {
      console.log(`  ${r.id} | ${r.status} | ${esc(r.last_event)} | ${esc(r.error)}`);
    });
  } else {
    console.log('PROBLEMS: 0');
  }
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
