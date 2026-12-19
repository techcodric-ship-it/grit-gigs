// Verifies Brevo accepted/processed the reactivation batch — never prints the API key.
// Run via .github/workflows/brevo-status.yml
const key = process.env.BREVO_API_KEY;
if (!key) { console.error('Missing BREVO_API_KEY'); process.exit(1); }

const SUBJECT = 'Got one skill to trade?';

async function get(path) {
  const res = await fetch(`https://api.brevo.com/v3${path}`, {
    headers: { 'api-key': key, Accept: 'application/json' },
  });
  const body = await res.text();
  if (!res.ok) throw new Error(`${path} -> ${res.status}: ${body.slice(0, 300)}`);
  return JSON.parse(body);
}

async function main() {
  const account = await get('/account');
  const plan = Array.isArray(account.plan) ? account.plan[0] : account.plan;
  console.log('Brevo account check (key not printed):');
  console.log('  account:', account.email || '(not returned)');
  console.log('  plan:', plan?.type || '(not returned)', 'credits:', plan?.credits ?? '(not returned)');

  const checkEmail = (process.env.BREVO_CHECK_EMAIL || '').trim().toLowerCase();
  const query = `/smtp/statistics/events?days=1&limit=2500${checkEmail ? `&email=${encodeURIComponent(checkEmail)}` : ''}`;
  const report = await get(query);
  const events = Array.isArray(report.events) ? report.events : [];
  const ours = checkEmail ? events : events.filter((e) => e.subject === SUBJECT);
  if (checkEmail) console.log(`  filtered to recipient: ${checkEmail}`);
  const byType = (list) => list.reduce((acc, e) => { acc[e.event] = (acc[e.event] || 0) + 1; return acc; }, {});
  const senders = [...new Set(ours.map((e) => e.from).filter(Boolean))];
  const recipients = new Set(ours.filter((e) => e.event === 'requests').map((e) => e.email));

  console.log(`  today total events (all emails): ${events.length}`);
  console.log('  today events by type:', JSON.stringify(byType(events)));
  console.log(`  reactivation events (subject "${SUBJECT}"): ${ours.length}`);
  console.log('  reactivation events by type:', JSON.stringify(byType(ours)));
  const bySenderEvent = ours.reduce((acc, e) => {
    const k = `${e.from || '(no from)'}|${e.event}`;
    acc[k] = (acc[k] || 0) + 1;
    return acc;
  }, {});
  console.log('  by sender+event:', JSON.stringify(bySenderEvent));
  console.log('  reactivation senders:', JSON.stringify(senders));
  console.log(`  unique recipients with a "requests" event: ${recipients.size}`);
  const errorReasons = ours.filter((e) => e.event === 'error').reduce((acc, e) => {
    const r = e.reason || '(no reason)';
    acc[r] = (acc[r] || 0) + 1;
    return acc;
  }, {});
  console.log('  error reasons:', JSON.stringify(errorReasons));

  const senderList = await get('/senders');
  console.log('  Brevo senders:', JSON.stringify(
    (senderList.senders || []).map((s) => ({ email: s.email, active: s.active, domain: s.domain })),
  ));
}

main().catch((e) => { console.error(e.message || e); process.exit(1); });
