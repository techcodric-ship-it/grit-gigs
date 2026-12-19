// Add or validate a Brevo sender. Never prints the API key.
//   node scripts/manage-brevo-sender.js add
//   node scripts/manage-brevo-sender.js validate <senderId> <otp>
const key = process.env.BREVO_API_KEY;
const email = process.env.BREVO_SENDER_EMAIL;
if (!key || !email) { console.error('Missing BREVO_API_KEY or BREVO_SENDER_EMAIL'); process.exit(1); }

async function call(path, method, body) {
  const res = await fetch(`https://api.brevo.com/v3${path}`, {
    method,
    headers: { 'api-key': key, Accept: 'application/json', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : {};
}

async function main() {
  const action = process.argv[2];
  if (action === 'add') {
    const r = await call('/senders', 'POST', { email, name: 'Grit&Gigs' });
    console.log(`Sender added: id=${r.id} dkimError=${r.dkimError} spfError=${r.spfError}`);
    console.log(`Verification email sent to ${email}. Reply with the OTP to validate.`);
    return;
  }
  if (action === 'validate') {
    const id = process.argv[3];
    const otp = process.argv[4];
    if (!id || !otp) throw new Error('Usage: validate <senderId> <otp>');
    await call(`/senders/${id}/validate`, 'PUT', { otp: Number(otp) });
    console.log(`Sender ${id} validated successfully.`);
    return;
  }
  throw new Error('Usage: add | validate <senderId> <otp>');
}

main().catch((e) => { console.error(e.message || e); process.exit(1); });
