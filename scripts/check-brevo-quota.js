// Prints Brevo account quota only — never prints the API key.
// Run via .github/workflows/brevo-status.yml
const key = process.env.BREVO_API_KEY;
if (!key) { console.error('Missing BREVO_API_KEY'); process.exit(1); }

async function main() {
  const res = await fetch('https://api.brevo.com/v3/account', {
    headers: { 'api-key': key, Accept: 'application/json' },
  });
  const body = await res.text();
  if (!res.ok) {
    console.error(`Brevo account API ${res.status}: ${body.slice(0, 300)}`);
    process.exit(1);
  }
  const a = JSON.parse(body);
  console.log('Brevo account check (no key printed):');
  console.log('  account:', a.email || '(not returned)');
  console.log('  plan:', a.plan || '(not returned)');
  console.log('  dailyQuota:', a.dailyQuota ?? '(not returned)');
  console.log('  dailyQuotaSent:', a.dailyQuotaSent ?? '(not returned)');
  console.log('  credits:', a.credits ?? '(not returned)');
  console.log('  timezone:', a.timezone || '(not returned)');
}

main().catch((e) => { console.error(e.message || e); process.exit(1); });
