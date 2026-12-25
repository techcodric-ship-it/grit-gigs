// Builds a local file of hard-bounced / blocked / unsubscribed addresses from Brevo events.
// Prints counts only — never prints recipient addresses.
//
//   BREVO_API_KEY=... node scripts/collect-hard-bounces.js --out-file=.reactivation-hard-bounces

const { readFileSync, writeFileSync } = require('fs');
const { resolve } = require('path');

const BREVO_API_KEY = process.env.BREVO_API_KEY;
if (!BREVO_API_KEY) { console.error('Missing BREVO_API_KEY'); process.exit(1); }

const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=').slice(1).join('=') : fallback;
};
const OUT_FILE = resolve(__dirname, '..', arg('out-file', '.reactivation-hard-bounces'));
const DAYS = Math.min(90, Math.max(1, Number(arg('days', '30')) || 30));

async function main() {
  const bad = new Set();
  const tally = {};
  for (let offset = 0; offset < 20000; offset += 2500) {
    const url = `https://api.brevo.com/v3/smtp/statistics/events?days=${DAYS}&limit=2500&offset=${offset}`;
    const res = await fetch(url, { headers: { 'api-key': BREVO_API_KEY } });
    if (!res.ok) { console.error(`BREVO_EVENTS_HTTP=${res.status}`); break; }
    const data = await res.json().catch(() => ({}));
    const events = Array.isArray(data.events) ? data.events : [];
    for (const e of events) {
      const name = String(e.event || 'unknown');
      const email = String(e.email || '').trim().toLowerCase();
      if (!email) continue;
      if (['hardBounce', 'hardBounces', 'softBounce', 'softBounces', 'blocked', 'unsubscribed', 'spam'].includes(name)) bad.add(email);
      tally[name] = (tally[name] || 0) + 1;
    }
    if (events.length < 2500) break;
  }
  writeFileSync(OUT_FILE, [...bad].join('\n') + '\n', { mode: 0o600 });
  console.log(`EXCLUDED_BAD_ADDRESSES=${bad.size} DAYS=${DAYS}`);
  console.log('EVENT_TALLY: ' + Object.entries(tally).map(([k, v]) => `${k}=${v}`).join(' '));
}

main().catch((e) => { console.error('ERROR: ' + String(e.message || e).slice(0, 160)); process.exit(1); });
