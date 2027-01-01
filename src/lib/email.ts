import { db } from "../db";
import { usersTable } from "../db/schema/users";
import { logger } from "./logger";
import { eq } from "drizzle-orm";

function htmlEscape(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

const RESEND_API_KEY = process.env.RESEND_API_KEY;
const FROM_EMAIL = process.env.EMAIL_FROM || "Grit&Gigs <team@gritandgigs.in>";
const APP_URL = (process.env.APP_URL || "https://www.gritandgigs.in").trim();
const DEFAULT_REPLY_TO = process.env.REPLY_TO_EMAIL || "gritandgigsofficial@gmail.com";

// ── Daily email quota guard ──────────────────────────────────────────────
// Resend's free tier is 100 emails/day. Bulk notifications can burn that in
// one batch and block critical OTP / verification / welcome emails for users,
// which manifests as "can't log in / can't sign up". We keep an in-memory
// rolling 24h counter and cap non-critical sends so the quota is always
// reserved for auth-critical mail.
const DAILY_EMAIL_LIMIT = Number(process.env.EMAIL_DAILY_LIMIT || 90);
const BULK_LISTING_CAP = Number(process.env.EMAIL_BULK_LISTING_CAP || 80);
const SENT_TIMES: number[] = [];
const DAY_MS = 24 * 60 * 60 * 1000;

function emailsSentInWindow(): number {
  const cutoff = Date.now() - DAY_MS;
  while (SENT_TIMES.length && SENT_TIMES[0] < cutoff) SENT_TIMES.shift();
  return SENT_TIMES.length;
}

function markEmailSent(): void {
  SENT_TIMES.push(Date.now());
}

function canSendEmail(): boolean {
  return emailsSentInWindow() < DAILY_EMAIL_LIMIT;
}

function canSendBatch(count: number): boolean {
  return emailsSentInWindow() + count <= DAILY_EMAIL_LIMIT;
}

interface EmailOptions {
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
  /** Full standalone document (own layout) instead of the default shell. */
  rawHtml?: boolean;
}

// PULSE brand lockup: black Grit&Gigs wordmark + lime PULSE pill, one
// line (nowrap). Inter 800; clients that block web fonts fall back to a
// bold system sans. Old violet brand is gone everywhere in email.
const BRAND_LOCKUP = `<span style="white-space:nowrap;text-transform:none;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;font-weight:800;letter-spacing:-0.04em;color:#111111;">Grit&amp;Gigs <span style="background-color:#BFFF00;color:#111111;border-radius:999px;padding:2px 10px;font-size:0.55em;letter-spacing:0.12em;vertical-align:2px;">PULSE</span></span>`;

export function layout(content: string): string {
  // Email-safe: table layout + inline styles (many clients strip <style>).
  // The <style> block only enhances clients that keep it (button hover,
  // content classes used by the individual email bodies).
  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <meta name="color-scheme" content="light"/>
  <meta name="supported-color-schemes" content="light"/>
  <title>Grit&amp;Gigs PULSE</title>
  <!-- Inter for the brand lockup; unsupported clients ignore this and use the
       bold system-sans fallback in the lockup's font stack. -->
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@700;800&amp;display=swap" rel="stylesheet"/>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@700;800&display=swap');
    body { margin:0 !important; padding:0 !important; background:#F9FAF7; }
    img { border:0; height:auto; line-height:100%; outline:none; text-decoration:none; }
    table { border-collapse:collapse !important; }
    .btn { display:inline-block; background-color:#BFFF00; color:#111111 !important; border:1.5px solid #111111; font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif; font-weight:700; font-size:15px; line-height:1; padding:14px 30px; border-radius:999px; text-decoration:none; }
    .btn:hover { background-color:#D1FF4D; }
    h1 { font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif; font-size:24px; line-height:1.25; font-weight:800; letter-spacing:-0.02em; color:#111111; margin:0 0 14px; }
    p { font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif; font-size:15px; color:#2B2B2B; line-height:1.7; margin:0 0 16px; }
    .otp { font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif; font-size:36px; font-weight:800; text-align:center; letter-spacing:10px; background:#F6FFDB; color:#111111; padding:22px 12px 22px 22px; border:1.5px solid #BFFF00; border-radius:16px; margin:22px 0; }
    .meta { font-size:12.5px; color:#64748B; }
    .meta p { font-size:12.5px; color:#64748B; }
    .brand { color:#445700; font-weight:700; }
    @media only screen and (max-width:620px) {
      .email-wrap { width:100% !important; }
      .email-pad { padding-left:16px !important; padding-right:16px !important; }
      .email-card-pad { padding:30px 22px !important; }
      h1 { font-size:21px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:#F9FAF7;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F9FAF7;">
    <tr>
      <td align="center" style="padding:28px 12px 34px;">
        <table role="presentation" class="email-wrap" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;">
          <tr>
            <td class="email-pad" style="padding:0 8px 20px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto;background-color:#FFFFFF;border:1.5px solid #111111;border-radius:999px;box-shadow:0 10px 26px rgba(17,17,17,0.08);">
                <tr>
                  <td style="padding:10px 22px;vertical-align:middle;">
                    <img src="${APP_URL}/pulse/logo-black.png?v=brand-lime-103" width="190" alt="Grit&amp;Gigs PULSE" style="display:block;width:190px;max-width:70vw;height:auto;border:0;margin:0 auto;"/>
                    <div style="margin-top:4px;text-align:center;font-size:15px;line-height:1;">${BRAND_LOCKUP}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="background-color:#ffffff;border:1px solid #E0F3A7;border-radius:24px;box-shadow:0 22px 50px rgba(17,17,17,0.10);overflow:hidden;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr><td style="height:6px;line-height:6px;font-size:6px;background-color:#111111;background-image:linear-gradient(90deg,#111111,#BFFF00,#111111);">&nbsp;</td></tr>
                <tr>
                  <td class="email-card-pad" style="padding:38px 40px 34px;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;">
                    ${content}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:24px 16px 0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;">
              <p style="margin:0 0 6px;font-size:15px;line-height:1.4;">${BRAND_LOCKUP}<span style="color:#64748B;"> &mdash; Connecting Businesses. Empowering People.</span></p>
              <p style="margin:0 0 6px;font-size:12.5px;line-height:1.6;">
                <a href="${APP_URL}/" style="color:#111111;text-decoration:none;font-weight:700;">Open PULSE</a>
                <span style="color:#C5E566;">&nbsp;&middot;&nbsp;</span>
                <a href="${APP_URL}/#earn" style="color:#111111;text-decoration:none;font-weight:700;">Earn</a>
                <span style="color:#C5E566;">&nbsp;&middot;&nbsp;</span>
                <a href="${APP_URL}/#business" style="color:#111111;text-decoration:none;font-weight:700;">Business</a>
              </p>
              <p style="margin:0;font-size:12px;line-height:1.6;color:#94A3B8;">You&rsquo;re receiving this because you have a Grit&amp;Gigs PULSE account.<br/>If you didn&rsquo;t request this email, you can safely ignore it.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/** Body for admin-composed mail (single user + email-all): subject as the
 *  heading, the typed message as paragraphs, one lime CTA. Everything the
 *  admin typed is escaped — it is text, never HTML. */
export function adminEmailHtml(subject: string, message: string): string {
  const paragraphs = message
    .trim()
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.7;color:#2B2B2B;">${htmlEscape(block).replace(/\n/g, "<br/>")}</p>`)
    .join("");
  // Eyebrow: only "A message from" is uppercase/tracked dark gold. The
  // Grit&Gigs part is the exact Inter header lockup (Grit #17151d,
  // lime PULSE pill, mixed case, -0.04em) — never uppercased or recoloured.
  return `<p style="margin:0 0 10px;font-size:11px;font-weight:800;color:#445700;"><span style="letter-spacing:0.14em;text-transform:uppercase;">A message from</span> <span style="font-size:15px;text-transform:none;letter-spacing:-0.04em;">${BRAND_LOCKUP}</span></p>
    <h1 style="margin:0 0 16px;font-size:24px;line-height:1.25;font-weight:800;letter-spacing:-0.02em;color:#111111;">${htmlEscape(subject.trim())}</h1>
    ${paragraphs}
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:26px auto 6px;">
      <tr>
        <td align="center" bgcolor="#BFFF00" style="border-radius:999px;background-color:#BFFF00;border:1.5px solid #111111;">
          <a href="${APP_URL}/" class="btn" style="display:inline-block;padding:14px 30px;font-size:15px;font-weight:700;line-height:1;color:#111111;text-decoration:none;border-radius:999px;">Open Grit&amp;Gigs PULSE &rarr;</a>
        </td>
      </tr>
    </table>`;
}

async function sendResend({ to, subject, html, replyTo, rawHtml }: EmailOptions): Promise<boolean> {
  if (!RESEND_API_KEY) {
    logger.warn({ to, subject }, "Email skipped — no RESEND_API_KEY set");
    return false;
  }

  if (!canSendEmail()) {
    logger.warn({ to, subject }, "Email skipped — daily email quota reached");
    return false;
  }

  try {
    const body = { from: FROM_EMAIL, to, subject, html: rawHtml ? html : layout(html) } as any;
    body.reply_to = replyTo || DEFAULT_REPLY_TO;
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const body = await res.text();
      console.error("=== RESEND API ERROR ===", { status: res.status, body: body.substring(0, 500) });
      logger.error({ status: res.status, body }, "Resend API error");
      return false;
    }

    markEmailSent();
    logger.info({ to, subject }, "Email sent");
    return true;
  } catch (err) {
    logger.error({ err }, "Failed to send email via Resend");
    return false;
  }
}

const PULSE_ROLE_COPY: Record<string, { label: string; detail: string }> = {
  MEMBER: { label: "Member", detail: "View campaigns and submissions" },
  REVIEWER: { label: "Reviewer", detail: "Review and approve submissions" },
  ADMIN: { label: "Admin", detail: "Manage team, campaigns and billing" },
};

/** Premium black/lime PULSE team invite. Standalone email-safe document:
 *  table layout, inline styles, logo image from the public site with a text
 *  lockup fallback directly under it for clients that block images. */
export function pulseTeamInviteEmailHtml(opts: {
  brandName: string; inviterName: string; role: string;
  inviteUrl: string; expiresAt: Date | string;
}): string {
  const role = PULSE_ROLE_COPY[String(opts.role || "MEMBER").toUpperCase()] || PULSE_ROLE_COPY.MEMBER;
  const brand = htmlEscape(opts.brandName);
  const inviter = htmlEscape(opts.inviterName || "A business owner");
  const url = htmlEscape(opts.inviteUrl);
  const expires = new Date(opts.expiresAt).toLocaleDateString("en-IN", {
    day: "numeric", month: "long", year: "numeric",
  });
  const logoUrl = `${APP_URL.replace(/\/+$/, "")}/pulse/logo-black.png?v=brand-lime-103`;
  const font = "Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif";
  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <meta name="color-scheme" content="light"/>
  <title>You are invited to ${brand} on Grit&amp;Gigs PULSE</title>
</head>
<body style="margin:0;padding:0;background-color:#F9FAF7;">
  <div style="display:none;max-height:0;overflow:hidden;">${inviter} invited you to join ${brand} on Grit&amp;Gigs PULSE as ${role.label}. Accept before ${expires}.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F9FAF7;">
    <tr><td align="center" style="padding:34px 14px 42px;">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:100%;">
        <tr><td align="center" style="padding:0 8px 22px;">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto;background-color:#FFFFFF;border:1.5px solid #111111;border-radius:999px;box-shadow:0 10px 26px rgba(17,17,17,0.08);"><tr><td style="padding:12px 26px;">
          <img src="${logoUrl}" width="230" alt="Grit&amp;Gigs PULSE" style="display:block;width:230px;max-width:72vw;height:auto;border:0;margin:0 auto;"/>
          </td></tr></table>
          <div style="margin-top:8px;font-family:'Inter',${font};font-size:19px;font-weight:800;letter-spacing:-0.03em;color:#111111;">Grit&amp;Gigs <span style="background-color:#BFFF00;border-radius:999px;padding:2px 10px;font-size:12px;letter-spacing:0.12em;vertical-align:2px;">PULSE</span></div>
        </td></tr>
        <tr><td style="background-color:#111111;border-radius:28px 28px 0 0;padding:38px 42px 30px;">
          <div style="font-family:${font};font-size:11px;font-weight:800;letter-spacing:0.18em;color:#BFFF00;">TEAM INVITATION</div>
          <h1 style="margin:12px 0 10px;font-family:${font};font-size:30px;line-height:1.18;font-weight:800;letter-spacing:-0.02em;color:#FFFFFF;">Join ${brand} on PULSE</h1>
          <p style="margin:0;font-family:${font};font-size:15.5px;line-height:1.65;color:#F6FFDB;">${inviter} invited you to work together on real campaigns, submissions and research.</p>
        </td></tr>
        <tr><td style="background-color:#FFFFFF;border:1px solid #F6FFDB;border-top:0;border-radius:0 0 28px 28px;padding:30px 42px 36px;box-shadow:0 22px 50px rgba(17,17,17,0.10);">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F6FFDB;border:1px solid #BFFF00;border-radius:18px;">
            <tr>
              <td style="padding:18px 20px;font-family:${font};">
                <div style="font-size:11px;font-weight:800;letter-spacing:0.14em;color:#445700;">YOUR ROLE</div>
                <div style="margin-top:4px;font-size:19px;font-weight:800;color:#111111;">${role.label}</div>
                <div style="margin-top:2px;font-size:13.5px;color:#3F3F3F;">${role.detail}</div>
              </td>
              <td align="right" style="padding:18px 20px;font-family:${font};vertical-align:top;">
                <span style="display:inline-block;background-color:#111111;color:#BFFF00;border-radius:999px;padding:6px 12px;font-size:11px;font-weight:800;letter-spacing:0.08em;">PENDING</span>
              </td>
            </tr>
          </table>
          <p style="margin:24px 0 8px;font-family:${font};font-size:15px;line-height:1.7;color:#2B2B2B;">Open the invitation, sign in with this email address, then accept. You will see ${brand} in your Business dashboard straight away.</p>
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:26px auto 8px;">
            <tr><td align="center" bgcolor="#BFFF00" style="border-radius:999px;background-color:#BFFF00;box-shadow:0 12px 28px rgba(191,255,0,0.35);">
              <a href="${url}" style="display:inline-block;padding:16px 36px;font-family:${font};font-size:16px;font-weight:800;line-height:1;color:#111111;text-decoration:none;border-radius:999px;">Accept invitation &rarr;</a>
            </td></tr>
          </table>
          <p style="margin:18px 0 0;text-align:center;font-family:${font};font-size:13px;line-height:1.6;color:#64748B;">This secure link expires on <strong style="color:#111111;">${expires}</strong> and can be used once.<br/>Button not working? Paste this link into your browser:</p>
          <p style="margin:8px 0 0;text-align:center;font-family:${font};font-size:12.5px;line-height:1.6;word-break:break-all;"><a href="${url}" style="color:#445700;font-weight:700;">${url}</a></p>
          <p style="margin:24px 0 0;padding-top:18px;border-top:1px solid #F6FFDB;font-family:${font};font-size:12.5px;line-height:1.65;color:#64748B;">Not expecting this? You can decline from the invitation page or ignore this email. Nothing is added to your account until you accept.</p>
        </td></tr>
        <tr><td align="center" style="padding:24px 16px 0;font-family:${font};font-size:12.5px;line-height:1.65;color:#64748B;">
          <strong style="color:#111111;">Grit&amp;Gigs PULSE</strong> &mdash; Connecting Businesses. Empowering People.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

export async function sendPulseTeamInviteEmail(to: string, opts: {
  brandName: string; inviterName: string; role: string;
  inviteUrl: string; expiresAt: Date | string;
}): Promise<boolean> {
  return sendResend({
    to,
    subject: `You are invited to join ${opts.brandName} on Grit&Gigs PULSE`,
    html: pulseTeamInviteEmailHtml(opts),
    rawHtml: true,
  });
}

export async function sendWelcomeEmail(to: string, firstName: string): Promise<boolean> {
  return sendResend({
    to,
    subject: "Welcome to Grit&Gigs PULSE, " + firstName + "!",
    html: `<h1>Welcome to PULSE</h1>
      <p>Hey ${htmlEscape(firstName)},</p>
      <p>You have joined <strong>Grit&amp;Gigs PULSE</strong> — Connecting Businesses. Empowering People. Join hubs, complete paid missions, withdraw earnings to UPI after KYC and build your GritScore proof.</p>
      <p style="margin-bottom:24px;">Here is what to do next:</p>
      <table style="width:100%;margin-bottom:24px;">
        <tr><td style="padding:8px 12px;font-size:15px;color:#111111;background-color:#F6FFDB;border:1px solid #BFFF00;border-radius:12px;">1. Set up your profile</td></tr>
        <tr><td style="padding:8px 12px;font-size:15px;color:#111111;">2. Join a hub and follow people</td></tr>
        <tr><td style="padding:8px 12px;font-size:15px;color:#111111;background-color:#F6FFDB;border:1px solid #BFFF00;border-radius:12px;">3. Complete your first paid mission</td></tr>
      </table>
      <p style="text-align:center;margin-bottom:0;"><a href="${APP_URL}/" class="btn">Open PULSE &rarr;</a></p>`,
  });
}

export async function sendPasswordResetEmail(to: string, token: string): Promise<boolean> {
  const resetUrl = `${APP_URL}/reset-password?token=${token}`;
  return sendResend({
    to,
    subject: "Reset your Grit&Gigs PULSE password",
    html: `<h1>Password reset requested</h1>
      <p>Someone requested to reset the password for your Grit&amp;Gigs account. Click the button below to set a new one. This link expires in <strong>1 hour</strong>.</p>
      <p style="text-align:center;margin:24px 0;"><a href="${resetUrl}" class="btn">Reset Password →</a></p>
      <div class="meta"><p>If the button doesn't work, copy and paste this link into your browser:</p><p style="word-break:break-all;">${resetUrl}</p></div>
      <p style="margin-top:20px;">If you didn't request this, you can safely ignore this email.</p>`,
  });
}

export async function sendEmailVerificationEmail(to: string, token: string): Promise<boolean> {
  const verifyUrl = `${APP_URL}/verify-email?token=${token}`;
  return sendResend({
    to,
    subject: "Verify your Grit&Gigs PULSE email",
    html: `<h1>Verify your email address</h1>
      <p>Thanks for signing up! Please confirm this is your email address by clicking the button below.</p>
      <p style="text-align:center;margin:24px 0;"><a href="${verifyUrl}" class="btn">Verify Email →</a></p>
      <div class="meta"><p>Or paste this link in your browser:</p><p style="word-break:break-all;">${verifyUrl}</p></div>`,
  });
}

export async function sendOtpEmail(to: string, otp: string): Promise<boolean> {
  return sendResend({
    to,
    subject: "Your Grit&Gigs PULSE verification code",
    html: `<h1>Verification code</h1>
      <p>Use the code below to verify your email address. It expires in <strong>10 minutes</strong>.</p>
      <div class="otp">${otp}</div>
      <p class="meta" style="text-align:center;">If you didn't request this, you can ignore this email.</p>`,
  });
}

export const WITHDRAWAL_REFLECT_NOTE = "Money will reflect within 42 hours after approval.";

/** Withdrawal requested/approved email body. The 42-hour reflect note is
 *  shown clearly so users know when money reaches their UPI after approval. */
export function withdrawalEmailHtml(opts: {
  status: "requested" | "approved";
  amount: number;
  netAmount?: number;
  upiId?: string | null;
}): string {
  const approved = opts.status === "approved";
  const shown = approved && opts.netAmount !== undefined ? opts.netAmount : opts.amount;
  return `<h1>${approved ? "Withdrawal approved" : "Withdrawal requested"}</h1>
      <p>${approved
        ? `Your withdrawal of <strong>&#8377;${htmlEscape(String(shown))}</strong> has been approved${opts.upiId ? ` and sent to your UPI <strong>${htmlEscape(opts.upiId)}</strong>` : ""}.`
        : `We received your withdrawal request of <strong>&#8377;${htmlEscape(String(shown))}</strong>${opts.upiId ? ` to your UPI <strong>${htmlEscape(opts.upiId)}</strong>` : ""}. It is pending admin approval.`}</p>
      <p>No withdrawal fee is charged — the full amount is paid to your UPI.</p>
      <p style="background-color:#F6FFDB;border:1.5px solid #BFFF00;border-radius:14px;padding:14px 16px;color:#111111;font-weight:700;">${WITHDRAWAL_REFLECT_NOTE}</p>
      <p style="text-align:center;margin:24px 0;"><a href="${APP_URL}/#wallet" class="btn">View Wallet</a></p>`;
}

export async function sendWithdrawalEmail(
  to: string,
  opts: { status: "requested" | "approved"; amount: number; netAmount?: number; upiId?: string | null },
): Promise<boolean> {
  return sendResend({
    to,
    subject: opts.status === "approved" ? "Withdrawal approved — Grit&Gigs PULSE" : "Withdrawal requested — Grit&Gigs PULSE",
    html: withdrawalEmailHtml(opts),
  });
}

export async function sendNotificationEmail(to: string, title: string, message: string, linkUrl?: string): Promise<boolean> {
  return sendResend({
    to,
    subject: title,
    html: `<h1>${htmlEscape(title)}</h1>
      <p>${htmlEscape(message)}</p>
      ${linkUrl ? `<p style="text-align:center;margin:24px 0;"><a href="${APP_URL}${htmlEscape(linkUrl)}" class="btn">View Details →</a></p>` : ''}`,
  });
}

export async function sendCompleteProfileEmail(to: string, firstName: string): Promise<boolean> {
  return sendResend({
    to,
    subject: `Complete your PULSE profile, ${firstName}!`,
    html: `<h1>Thanks for joining PULSE</h1>
      <p>Hey ${htmlEscape(firstName)},</p>
      <p>Welcome to <strong>Grit&amp;Gigs PULSE</strong> — Connecting Businesses. Empowering People.</p>
      <p>A complete profile helps businesses trust you for paid missions. Here is what to do next:</p>
      <table style="width:100%;margin-bottom:24px;">
        <tr><td style="padding:8px 12px;font-size:15px;color:#111111;background-color:#F6FFDB;border:1px solid #BFFF00;border-radius:12px;">Add your photo and headline</td></tr>
        <tr><td style="padding:8px 12px;font-size:15px;color:#111111;">Add your city and skills</td></tr>
        <tr><td style="padding:8px 12px;font-size:15px;color:#111111;background-color:#F6FFDB;border:1px solid #BFFF00;border-radius:12px;">Submit KYC so you can withdraw earnings</td></tr>
      </table>
      <p style="text-align:center;margin-bottom:0;"><a href="${APP_URL}/#profile" class="btn">Complete Your Profile &rarr;</a></p>
      <p style="margin-top:24px;">Need help? Reply to this email — we personally read every message.</p>`,
  });
}

export async function sendAdminEmail(to: string, subject: string, message: string, replyTo?: string): Promise<boolean> {
  return sendResend({
    to,
    subject,
    html: adminEmailHtml(subject, message),
    replyTo,
  });
}

export async function sendWaitlistConfirmationEmail(to: string, firstName: string | undefined | null, position: number): Promise<boolean> {
  const name = firstName || "Hustler";
  return sendResend({
    to,
    subject: "You're on the Grit&Gigs PULSE waitlist",
    html: `<h1>You are in. Spot #${position}.</h1>
      <p>Hey ${htmlEscape(name)},</p>
      <p>Thanks for joining the <strong>Grit&amp;Gigs PULSE</strong> waitlist — you are <strong>#${position}</strong> in line.</p>
      <p>PULSE connects businesses with real answers and empowers people to earn:</p>
      <table style="width:100%;margin-bottom:24px;">
        <tr><td style="padding:8px 12px;font-size:15px;color:#111111;background-color:#F6FFDB;border:1px solid #BFFF00;border-radius:12px;">Join hubs and share real information</td></tr>
        <tr><td style="padding:8px 12px;font-size:15px;color:#111111;">Complete paid missions for businesses</td></tr>
        <tr><td style="padding:8px 12px;font-size:15px;color:#111111;background-color:#F6FFDB;border:1px solid #BFFF00;border-radius:12px;">Withdraw earnings to UPI and build GritScore proof</td></tr>
      </table>
      <p style="text-align:center;margin-bottom:0;"><a href="${APP_URL}/" class="btn">Open Grit&amp;Gigs PULSE</a></p>
      <p style="margin-top:24px;">Questions? Reply to this email — a human reads it.</p>`,
  });
}

function getListingEmailContent(posterName: string, title: string, linkUrl: string) {
  const subject = "New on Grit&Gigs PULSE!";
  const message = `${htmlEscape(posterName)} just posted on PULSE: "${htmlEscape(title)}". Open PULSE to see it.`;
  return {
    subject,
    html: `<h1>${subject}</h1>
      <p>${message}</p>
      <p style="text-align:center;margin:24px 0;"><a href="${APP_URL}${linkUrl}" class="btn">View Details →</a></p>`,
  };
}

export async function notifyAllUsersNewListing(
  _listingType: "barter",
  title: string,
  posterName: string,
  linkUrl: string,
  posterEmail?: string,
): Promise<void> {
  if (!RESEND_API_KEY) {
    logger.warn("Bulk email skipped — no RESEND_API_KEY set");
    return;
  }

  try {
    const allUsers = await db.select({ email: usersTable.email }).from(usersTable).where(eq(usersTable.isActive, true));
    const recipients = posterEmail
      ? allUsers.filter((u) => u.email !== posterEmail).map((u) => u.email)
      : allUsers.map((u) => u.email);

    if (!recipients.length) return;

    // Never let a single listing burn the whole daily quota (free tier = 100/day).
    // Cap recipients and skip entirely when we can't fit the batch.
    const batch = recipients.slice(0, BULK_LISTING_CAP);
    if (!canSendBatch(batch.length)) {
      logger.warn({ title, attempted: batch.length }, "Bulk listing notification skipped — daily email quota reached");
      return;
    }

    const { subject, html } = getListingEmailContent(posterName, title, linkUrl);
    let sent = 0;
    for (const email of batch) {
      try {
        const r = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${RESEND_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: FROM_EMAIL,
            to: email,
            subject,
            html: layout(html),
            reply_to: DEFAULT_REPLY_TO,
          }),
        });
        if (r.ok) {
          sent++;
          markEmailSent();
        } else {
          const body = await r.text();
          logger.error({ email, status: r.status, body }, "Resend individual email error");
        }
      } catch (e) { logger.error({ email, err: e }, "Resend individual email error"); }
    }

    logger.info({ title, recipients: batch.length, sent }, "Bulk listing notification sent");
  } catch (err) {
    logger.error({ err }, "Failed to send bulk listing notification");
  }
}

// ── Free tool (Rate & Budget Calculator) lead emails ──────────────────────
export async function sendToolReportEmail(to: string, firstName: string | undefined, role: "freelancer" | "client", lines: string[], ctaText: string, ctaUrl: string): Promise<boolean> {
  const heading = role === "freelancer" ? "Your personalized rate report" : "Your budget estimate";
  const rows = lines
    .map((l) => `<tr><td style="padding:8px 12px;border:1px solid #eee;font-size:0.9rem;color:#333;">${l}</td></tr>`)
    .join("");
  return sendResend({
    to,
    subject: `${heading} is ready — Grit&Gigs PULSE`,
    html: `<h1>${heading}</h1>
      <p>Hi${firstName ? " " + htmlEscape(firstName) : ""},</p>
      <p>Here's what you asked for. This is based on current market rates for freelancers across India — your actual price depends on your portfolio, reviews, and how quickly you deliver.</p>
      <table style="width:100%;border-collapse:collapse;margin:20px 0;border:1px solid #eee;border-radius:12px;overflow:hidden;">
        ${rows}
      </table>
      ${role === "freelancer"
        ? `<p><strong>Make it easy for businesses to trust you.</strong> Complete your profile on Grit&amp;Gigs PULSE and build GritScore proof from approved missions.</p>`
        : `<p><strong>Ready to get real answers?</strong> Launch a campaign on Grit&amp;Gigs PULSE — clear tiered PULSE Campaign Service Fee on top of rewards (Free 8% / 6% / 5% / 4%, Business Pro 5% / 4% / 3% / 2.5% by total reward budget) on approved payouts.</p>`}
      <p style="text-align:center;margin:24px 0;"><a href="${ctaUrl}" class="btn">${ctaText}</a></p>
      <div class="meta"><p>You're receiving this because you used the Grit&Gigs PULSE Rate Calculator. <a href="${APP_URL}/rate-calculator?unsubscribe=${encodeURIComponent(to)}">Unsubscribe</a> anytime.</p></div>`,
  });
}

export async function sendToolFollowupEmail(to: string, firstName: string | undefined, subject: string, htmlBody: string): Promise<boolean> {
  return sendResend({
    to,
    subject,
    html: `${htmlBody}
      <div class="meta" style="margin-top:20px;"><p>You're receiving this because you used the Grit&Gigs PULSE Rate Calculator. <a href="${APP_URL}/rate-calculator?unsubscribe=${encodeURIComponent(to)}">Unsubscribe</a> anytime.</p></div>`,
  });
}
