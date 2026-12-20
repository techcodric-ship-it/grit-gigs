// Diagnose which Resend team/account the server key belongs to.
// Never prints the API key. Recipient addresses are masked.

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

const KEY = env.RESEND_API_KEY;
const IDS = (process.env.RESEND_EMAIL_IDS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

if (!KEY) { console.error('Missing RESEND_API_KEY in .env'); process.exit(1); }

function maskEmail(value) {
  const s = String(value || '');
  const at = s.indexOf('@');
  if (at < 1) return '(none)';
  const name = s.slice(0, at);
  return `${name.slice(0, 1)}***${at > 3 ? name.slice(-1) : ''}@${s.slice(at + 1)}`;
}

async function getJson(path) {
  const res = await fetch(`https://api.resend.com${path}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${KEY}` },
  });
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch (_) { /* non-JSON */ }
  return { ok: res.ok, status: res.status, data, message: data.message || text.slice(0, 120) };
}

async function main() {
  const [keys, domains, emails] = await Promise.all([
    getJson('/api-keys?limit=100'),
    getJson('/domains?limit=100'),
    getJson('/emails?limit=100'),
  ]);

  if (keys.ok) {
    const list = keys.data.data || [];
    console.log(`API_KEYS: ${list.length} key(s)`);
    list.forEach((k) => console.log(`  ${k.name} | id=${k.id} | last_used=${k.last_used_at || 'never'}`));
  } else {
    console.log(`API_KEYS: unavailable (${keys.status}: ${keys.message})`);
  }

  if (domains.ok) {
    const list = domains.data.data || [];
    console.log(`DOMAINS: ${list.length} domain(s)`);
    list.forEach((d) => console.log(`  ${d.name} | status=${d.status} | region=${d.region || '-'} | sending=${d.capabilities?.sending || '-'}`));
  } else {
    console.log(`DOMAINS: unavailable (${domains.status}: ${domains.message})`);
  }

  if (emails.ok) {
    const list = emails.data.data || [];
    const wanted = new Set(IDS);
    const matched = list.filter((e) => wanted.has(e.id));
    console.log(`EMAIL_LIST: recent=${list.length} has_more=${!!emails.data.has_more} matched_ids=${matched.length}`);
  } else {
    console.log(`EMAIL_LIST: unavailable (${emails.status}: ${emails.message})`);
  }

  if (IDS.length) {
    const sample = await getJson(`/emails/${encodeURIComponent(IDS[0])}`);
    if (sample.ok) {
      const d = sample.data;
      const to = Array.isArray(d.to) ? d.to.map(maskEmail).join(', ') : maskEmail(d.to);
      console.log(`SAMPLE_EMAIL: id=${d.id}`);
      console.log(`  from=${d.from}`);
      console.log(`  to=${to}`);
      console.log(`  subject=${d.subject}`);
      console.log(`  created_at=${d.created_at}`);
      console.log(`  last_event=${d.last_event}`);
    } else {
      console.log(`SAMPLE_EMAIL: unavailable (${sample.status}: ${sample.message})`);
    }
  }
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
