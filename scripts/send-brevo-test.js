// One-off Brevo test send using the approved reactivation copy.
// Triggered by .github/workflows/brevo-test.yml — never prints the API key.
const key = process.env.BREVO_API_KEY;
const sender = process.env.BREVO_SENDER_EMAIL;
const replyTo = process.env.REPLY_TO_EMAIL || sender;
const to = (process.env.TEST_TO || '').trim();
if (!key || !sender) { console.error('Missing BREVO_API_KEY or BREVO_SENDER_EMAIL'); process.exit(1); }
if (!/^\S+@\S+\.\S+$/.test(to)) { console.error('Missing or invalid TEST_TO'); process.exit(1); }

const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const firstName = esc('there');
const feedUrl = 'https://www.gritandgigs.in/feed';
const subject = 'Got one skill to trade?';
const text = `Hey ${firstName},\n\nYou joined Grit&Gigs a while back. This isn't a "be active" reminder — just one idea.\n\nWrite one post with two lines:\n- what you can offer\n- what you need in return\n\nExample: "I can make a logo — need help with a college assignment."\n\nThat's a barter. No money, no commission. Even one post is a start.\n\nPost yours: ${feedUrl}\n\n— Amuthavanan\nGrit&Gigs\n\nIf you'd rather not hear from me again, reply "stop" and I'll remove you.`;
const html = `<!doctype html>
<html lang="en">
<head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1.0"/></head>
<body style="margin:0;padding:0;background:#f6f5fb;font-family:Arial,Helvetica,sans-serif;color:#1f1f2a;">
  <div style="max-width:560px;margin:0 auto;padding:24px 16px;">
    <div style="background:#ffffff;border:1px solid #ece8f7;border-radius:16px;padding:28px 24px;">
      <div style="font-size:13px;font-weight:700;color:#6C3FE8;letter-spacing:.04em;margin-bottom:18px;">GRIT&amp;GIGS</div>
      <p style="margin:0 0 14px;font-size:15px;line-height:1.7;">Hey ${firstName},</p>
      <p style="margin:0 0 14px;font-size:15px;line-height:1.7;">You joined Grit&amp;Gigs a while back. This isn’t a “be active” reminder — just one idea.</p>
      <p style="margin:0 0 10px;font-size:15px;line-height:1.7;">Write one post with two lines:</p>
      <p style="margin:0 0 6px;font-size:15px;line-height:1.7;">— what you can offer<br/>— what you need in return</p>
      <div style="margin:16px 0 20px;padding:14px 16px;background:#f7f4ff;border:1px solid #e7defd;border-radius:12px;font-size:14px;line-height:1.7;color:#3f3563;">
        Example: “I can make a logo — need help with a college assignment.”
      </div>
      <p style="margin:0 0 8px;font-size:15px;line-height:1.7;">That’s a barter. No money, no commission. Even one post is a start.</p>
      <p style="margin:0 0 22px;">
        <a href="${feedUrl}" style="display:inline-block;background:#6C3FE8;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 20px;border-radius:10px;">Post yours</a>
      </p>
      <p style="margin:0;font-size:14px;line-height:1.7;color:#1f1f2a;">— Amuthavanan<br/><span style="color:#6b657c;">Grit&amp;Gigs</span></p>
    </div>
    <p style="margin:14px 4px 0;font-size:12px;line-height:1.6;color:#8a8697;">
      If you’d rather not hear from me again, reply “stop” and I’ll remove you.
    </p>
  </div>
</body>
</html>`;

async function main() {
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: 'Grit&Gigs', email: sender },
      to: [{ email: to, name: 'there' }],
      subject, htmlContent: html, textContent: text,
      replyTo: { email: replyTo, name: 'Grit&Gigs' },
    }),
  });
  const body = await res.text();
  console.log(`Test email to ${to}: HTTP ${res.status}`);
  if (!res.ok) { console.error(body.slice(0, 400)); process.exit(1); }
  const parsed = JSON.parse(body);
  console.log(`Brevo messageId: ${parsed.messageId || '(not returned)'}`);
}

main().catch((e) => { console.error(e.message || e); process.exit(1); });
