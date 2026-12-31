import { Router, type IRouter, type Request } from "express";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import { v4 as uuidv4 } from "uuid";
import { db, usersTable, notificationsTable, passwordResetsTable, conversationsTable, messagesTable } from "../db";
import { eq, and, gt, sql } from "drizzle-orm";
import {
  generateAccessToken,
  generateRefreshToken,
  rotateRefreshToken,
  deleteAllRefreshTokens,
  deleteRefreshToken,
} from "../lib/auth";
import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import { authenticate } from "../middlewares/authenticate";
import { sendWelcomeEmail, sendPasswordResetEmail, sendEmailVerificationEmail, sendOtpEmail } from "../lib/email";
import { verifySupabaseToken, getSupabase } from "../lib/supabase";
import { attachPlanBadge, attachPlanBadges } from "../lib/planBadge";
import { generateReferralCode, attachReferral } from "../lib/referrals";
import { recordLogin } from "../lib/loginEvents";
import { signedSensitiveUrl, withSignedFile } from "../lib/sensitive-files";

const router: IRouter = Router();

function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.length === 12 ? digits.slice(2) : digits.length === 11 ? digits.slice(1) : digits;
}

function isValidPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 8 && digits.length <= 15;
}

const registerLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 5, message: { success: false, message: "Too many registration attempts. Try again in 15 minutes." } });
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: { success: false, message: "Too many login attempts. Try again in 15 minutes." } });
const otpLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 5, message: { success: false, message: "Too many OTP requests. Try again in 15 minutes." } });
const verifyOtpLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: { success: false, message: "Too many verification attempts. Try again in 15 minutes." } });
const forgotLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 5, message: { success: false, message: "Too many password reset requests. Try again in 15 minutes." } });

// Signup OTP sessions, password resets and email verification share the
// password_resets table. Purpose-prefix every token and require the matching
// prefix at redemption, so a token minted for one flow (e.g. the signupToken
// returned by /auth/resend-otp) can never be replayed at another endpoint
// (e.g. /auth/reset-password) to take over an unverified account.
type TokenPurpose = "signup" | "reset" | "verify";
const purposeToken = (purpose: TokenPurpose): string => `${purpose}:${uuidv4()}`;
const hasPurpose = (token: unknown, purpose: TokenPurpose): token is string =>
  typeof token === "string" && token.startsWith(`${purpose}:`);
const newOtp = (): string => String(crypto.randomInt(100000, 1000000));

/** Pre-hijack guard: an attacker can register a password account with a
 *  victim's email and never verify it. When the real owner later signs in
 *  with a verified Google/Supabase identity for that email, the attacker's
 *  password and any sessions/tokens minted for the unverified account must
 *  die, or the attacker keeps access to the now-verified account. */
async function neutralizeUnverifiedPasswordAccount(user: { id: string; emailVerified: boolean }): Promise<boolean> {
  if (user.emailVerified) return false;
  const passwordHash = await bcrypt.hash(uuidv4() + uuidv4(), 12);
  await db.update(usersTable).set({ passwordHash, emailVerified: true }).where(eq(usersTable.id, user.id));
  await db.update(passwordResetsTable).set({ used: true }).where(eq(passwordResetsTable.userId, user.id));
  await deleteAllRefreshTokens(user.id);
  return true;
}
const otpAttempts = new Map<string, number>();

router.post("/auth/register", registerLimiter, async (req, res): Promise<void> => {
  const { firstName, lastName, email, password, phone } = req.body;

  if (!firstName || !lastName || typeof email !== "string" || typeof password !== "string" || !phone) {
    res.status(400).json({ success: false, message: "Required fields missing" });
    return;
  }
  if (!String(phone).trim()) {
    res.status(400).json({ success: false, message: "Phone number is required" });
    return;
  }
  if (!isValidPhone(String(phone))) {
    res.status(400).json({ success: false, message: "Enter a valid phone number (8-15 digits)" });
    return;
  }
  const fullName = ((firstName || '') + ' ' + (lastName || '')).trim().toLowerCase();
  if (fullName === 'grit&gigs admin' || fullName.indexOf('grit&gigs admin') !== -1) {
    res.status(400).json({ success: false, message: "This name is reserved for the platform administrator. Please choose a different name." });
    return;
  }
  if (password.length < 8) {
    res.status(400).json({ success: false, message: "Password must be at least 8 characters" });
    return;
  }

  const [existing] = await db
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.email, email.toLowerCase()));

  if (existing) {
    res.status(400).json({ success: false, message: "An account with this email already exists" });
    return;
  }

  if (phone) {
    const normalized = normalizePhone(phone);
    const allPhones = await db.select({ phone: usersTable.phone }).from(usersTable).where(sql`${usersTable.phone} IS NOT NULL`);
    if (allPhones.some(p => p.phone && normalizePhone(p.phone) === normalized)) {
      res.status(400).json({ success: false, message: "Phone number already registered" });
      return;
    }
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const seed = uuidv4().replace(/-/g, "").slice(0, 12);

  const isAdminEmail = email.toLowerCase() === "amuthavananfl@gmail.com";
  const [user] = await db
    .insert(usersTable)
    .values({
      firstName,
      lastName,
      email: email.toLowerCase(),
      passwordHash,
      phone,
      city: null,
      profilePhoto: `https://api.dicebear.com/7.x/adventurer/svg?seed=${seed}`,
      role: isAdminEmail ? "ADMIN" : undefined,
      referralCode: await generateReferralCode(),
    })
    .returning();

  await attachReferral(req, user.id);

  await db.insert(notificationsTable).values({
    userId: user.id,
    type: "WELCOME",
    title: "Welcome to Grit&Gigs!",
    message: "Verify your email to get started. Check your inbox for the verification code.",
    linkUrl: null,
  });

  // Auto-create admin support conversation
  try {
    const [admin] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.email, "amuthavananfl@gmail.com")).limit(1);
    if (admin) {
      const [conv] = await db.insert(conversationsTable).values({
        user1Id: admin.id, user2Id: user.id, lastMessageAt: new Date(),
      }).returning();
      await db.insert(messagesTable).values({
        conversationId: conv.id, senderId: admin.id,
        messageText: "Welcome to Grit&Gigs Support! 👋 Feel free to ask any questions about the platform, your account, or how things work. We're here to help!",
        attachments: [],
      });
    }
  } catch (e) { /* non-critical */ }

  // Send OTP via Resend
  const otp = newOtp();
  const signupToken = purposeToken("signup");
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 min
  await db.insert(passwordResetsTable).values({ userId: user.id, token: signupToken, expiresAt, otp });

  const otpSent = await sendOtpEmail(email.toLowerCase(), otp);

  // Send welcome email immediately
  sendWelcomeEmail(user.email, user.firstName);

  res.status(201).json({
    success: true,
    message: otpSent ? "Verification code sent to your email." : "Account created but email service unavailable. Contact support to verify your account.",
    data: { signupToken, email: email.toLowerCase(), otpSent },
  });
});

router.post("/auth/verify-signup", verifyOtpLimiter, async (req, res): Promise<void> => {
  const { email, otp, signupToken } = req.body;
  if (!email || !otp || !hasPurpose(signupToken, "signup")) {
    res.status(400).json({ success: false, message: "Email, OTP, and signup token required" });
    return;
  }

  const [reset] = await db
    .select()
    .from(passwordResetsTable)
    .where(and(eq(passwordResetsTable.token, signupToken), eq(passwordResetsTable.used, false), gt(passwordResetsTable.expiresAt, new Date())));

  if (!reset) {
    res.status(400).json({ success: false, message: "Invalid or expired signup session. Please try signing up again." });
    return;
  }

  if (!reset.otp || reset.otp !== String(otp)) {
    const tries = (otpAttempts.get(reset.id) ?? 0) + 1;
    otpAttempts.set(reset.id, tries);
    if (tries >= 5) {
      otpAttempts.delete(reset.id);
      await db.update(passwordResetsTable).set({ used: true }).where(eq(passwordResetsTable.id, reset.id));
      res.status(429).json({ success: false, message: "Too many wrong codes. Request a new code." });
      return;
    }
    res.status(400).json({ success: false, message: "Invalid OTP. Please try again." });
    return;
  }
  otpAttempts.delete(reset.id);

  await db.update(usersTable).set({ emailVerified: true }).where(eq(usersTable.id, reset.userId));
  await db.update(passwordResetsTable).set({ used: true }).where(eq(passwordResetsTable.id, reset.id));

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, reset.userId));
  if (!user) { res.status(500).json({ success: false, message: "User not found" }); return; }

  sendWelcomeEmail(user.email, user.firstName);
  await recordLogin(req, user.id, "signup");

  const accessToken = generateAccessToken(user.id);
  const refreshToken = await generateRefreshToken(user.id);

  res.json({
    success: true,
    message: "Email verified successfully",
    data: {
      accessToken,
      refreshToken,
      user: {
        id: user.id, firstName: user.firstName, lastName: user.lastName, email: user.email,
        phone: user.phone, profilePhoto: user.profilePhoto, bannerPhoto: user.bannerPhoto, city: user.city, role: user.role,
        reputationScore: user.reputationScore, emailVerified: true, onboardingComplete: user.onboardingComplete,
        whatsappOptIn: user.whatsappOptIn, whatsappOptInAt: user.whatsappOptInAt,
        ggId: 'G&G-' + user.id.replace(/-/g, '').slice(0, 8).toUpperCase(),
      },
    },
  });
});

router.post("/auth/resend-otp", otpLimiter, async (req, res): Promise<void> => {
  const { email } = req.body;
  if (typeof email !== "string" || !email) { res.status(400).json({ success: false, message: "Email required" }); return; }
  const [user] = await db.select({ id: usersTable.id, emailVerified: usersTable.emailVerified }).from(usersTable).where(eq(usersTable.email, email.toLowerCase())).limit(1);
  if (!user) { res.status(404).json({ success: false, message: "No account found with this email" }); return; }
  if (user.emailVerified) { res.json({ success: true, message: "Email is already verified. You can log in." }); return; }
  const otp = newOtp();
  const signupToken = purposeToken("signup");
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
  // Invalidate prior unused signup/verification codes so the latest code is the one that works.
  await db.update(passwordResetsTable).set({ used: true }).where(and(eq(passwordResetsTable.userId, user.id), eq(passwordResetsTable.used, false), sql`${passwordResetsTable.token} LIKE 'signup:%'`));
  await db.insert(passwordResetsTable).values({ userId: user.id, token: signupToken, expiresAt, otp });
  const sent = await sendOtpEmail(email.toLowerCase(), otp);
  if (!sent) { res.status(503).json({ success: false, message: "Email service unavailable. Please try again later." }); return; }
  res.json({ success: true, message: "Verification code resent to your email", data: { signupToken, email: email.toLowerCase() } });
});

router.post("/auth/login", loginLimiter, async (req, res): Promise<void> => {
  const { email, password } = req.body;

  if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
    res.status(400).json({ success: false, message: "Email and password required" });
    return;
  }

  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.email, email.toLowerCase()));

  if (!user) {
    res.status(401).json({ success: false, message: "Invalid email or password" });
    return;
  }
  if (!user.isActive) {
    res.status(401).json({ success: false, message: "Account has been deactivated" });
    return;
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    res.status(401).json({ success: false, message: "Invalid email or password" });
    return;
  }

  // Enforce email verification
  if (!user.emailVerified) {
    res.status(403).json({ success: false, message: "Please verify your email first. Check your inbox for the verification code." });
    return;
  }

  await recordLogin(req, user.id, "password");

  const accessToken = generateAccessToken(user.id);
  const refreshToken = await generateRefreshToken(user.id);

  res.json({
    success: true,
    message: "Login successful",
    data: {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
        profilePhoto: user.profilePhoto,
        bannerPhoto: user.bannerPhoto,
        city: user.city,
        role: user.role,
        reputationScore: user.reputationScore,
        emailVerified: user.emailVerified,
        onboardingComplete: user.onboardingComplete,
        whatsappOptIn: user.whatsappOptIn,
        whatsappOptInAt: user.whatsappOptInAt,
        seekingTo: user.seekingTo,
        resumeUrl: signedSensitiveUrl(user.resumeUrl),
        resumeName: user.resumeName,
        ggId: 'G&G-' + user.id.replace(/-/g, '').slice(0, 8).toUpperCase(),
      },
    },
  });
});

router.post("/auth/refresh", async (req, res): Promise<void> => {
  const { refreshToken } = req.body;
  if (!refreshToken) {
    res.status(400).json({ success: false, message: "Refresh token required" });
    return;
  }

  try {
    const tokens = await rotateRefreshToken(refreshToken);
    const [user] = await db
      .select({ id: usersTable.id, firstName: usersTable.firstName, lastName: usersTable.lastName, email: usersTable.email, role: usersTable.role })
      .from(usersTable)
      .where(eq(usersTable.id, tokens.userId));

    res.json({ success: true, message: "Token refreshed", data: { ...tokens, user } });
  } catch (err: unknown) {
    res.status(401).json({ success: false, message: "Invalid or expired refresh token" });
  }
});

router.post("/auth/logout", async (req, res): Promise<void> => {
  const { refreshToken } = req.body;
  if (refreshToken) {
    await deleteRefreshToken(refreshToken);
  }
  res.json({ success: true, message: "Logged out successfully" });
});

router.post("/auth/logout-all", authenticate, async (req, res): Promise<void> => {
  await deleteAllRefreshTokens(req.user!.id);
  res.json({ success: true, message: "Logged out from all devices" });
});

router.get("/auth/me", authenticate, async (req, res): Promise<void> => {
  const [user] = await db
    .select({
      id: usersTable.id,
      firstName: usersTable.firstName,
      lastName: usersTable.lastName,
      email: usersTable.email,
      phone: usersTable.phone,
      profilePhoto: usersTable.profilePhoto,
      bannerPhoto: usersTable.bannerPhoto,
      bio: usersTable.bio,
      city: usersTable.city,
      country: usersTable.country,
      skillsOffered: usersTable.skillsOffered,
      skillsNeeded: usersTable.skillsNeeded,
      tagline: usersTable.tagline,
      languages: usersTable.languages,
      isAvailable: usersTable.isAvailable,
      hourlyRate: usersTable.hourlyRate,
      portfolioLinks: usersTable.portfolioLinks,
      sampleWorks: usersTable.sampleWorks,
      socialLinks: usersTable.socialLinks,
      reputationScore: usersTable.reputationScore,
      emailVerified: usersTable.emailVerified,
      phoneVerified: usersTable.phoneVerified,
      whatsappOptIn: usersTable.whatsappOptIn,
      whatsappOptInAt: usersTable.whatsappOptInAt,
      kycVerified: usersTable.kycVerified,
      role: usersTable.role,
      seekingTo: usersTable.seekingTo,
      resumeUrl: usersTable.resumeUrl,
      resumeName: usersTable.resumeName,
      onboardingComplete: usersTable.onboardingComplete,
      createdAt: usersTable.createdAt,
    })
    .from(usersTable)
    .where(eq(usersTable.id, req.user!.id));

  await attachPlanBadge(user);
  res.json({
    success: true,
    data: { user: withSignedFile(user, "resumeUrl") },
  });
});

router.post("/auth/forgot-password", forgotLimiter, async (req, res): Promise<void> => {
  const { email } = req.body;
  if (!email) {
    res.status(400).json({ success: false, message: "Email required" });
    return;
  }

  const [user] = await db
    .select({ id: usersTable.id, email: usersTable.email })
    .from(usersTable)
    .where(eq(usersTable.email, email.toLowerCase()));

  if (user) {
    const token = purposeToken("reset");
    await db.update(passwordResetsTable).set({ used: true }).where(and(eq(passwordResetsTable.userId, user.id), eq(passwordResetsTable.used, false), sql`${passwordResetsTable.token} LIKE 'reset:%'`));
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await db.insert(passwordResetsTable).values({ userId: user.id, token, expiresAt });
    sendPasswordResetEmail(user.email, token);
  }

  res.json({ success: true, message: "If that email exists, a reset link has been sent." });
});

router.post("/auth/reset-password", async (req, res): Promise<void> => {
  const { token, password } = req.body;
  if (!hasPurpose(token, "reset") || typeof password !== "string" || password.length < 8) {
    res.status(400).json({ success: false, message: "Token and password (min 8 chars) required" });
    return;
  }

  const [reset] = await db
    .select()
    .from(passwordResetsTable)
    .where(
      and(
        eq(passwordResetsTable.token, token),
        eq(passwordResetsTable.used, false),
        gt(passwordResetsTable.expiresAt, new Date()),
      ),
    );

  if (!reset) {
    res.status(400).json({ success: false, message: "Invalid or expired reset token" });
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await db.update(usersTable).set({ passwordHash }).where(eq(usersTable.id, reset.userId));
  await db.update(passwordResetsTable).set({ used: true }).where(eq(passwordResetsTable.userId, reset.userId));
  await deleteAllRefreshTokens(reset.userId);

  res.json({ success: true, message: "Password reset successfully" });
});

router.put("/auth/change-password", authenticate, async (req, res): Promise<void> => {
  const { currentPassword, newPassword } = req.body;
  if (!currentPassword || !newPassword || newPassword.length < 8) {
    res.status(400).json({ success: false, message: "Current and new password (min 8 chars) required" });
    return;
  }

  const [user] = await db
    .select({ passwordHash: usersTable.passwordHash })
    .from(usersTable)
    .where(eq(usersTable.id, req.user!.id));

  const valid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!valid) {
    res.status(400).json({ success: false, message: "Current password is incorrect" });
    return;
  }

  const passwordHash = await bcrypt.hash(newPassword, 12);
  await db.update(usersTable).set({ passwordHash }).where(eq(usersTable.id, req.user!.id));
  await deleteAllRefreshTokens(req.user!.id);

  res.json({ success: true, message: "Password changed successfully. Please log in again." });
});

// ── Supabase Auth (Google login / Phone OTP) ──────────────────────────────

router.post("/auth/supabase", loginLimiter, async (req, res): Promise<void> => {
  const { accessToken } = req.body;
  if (!accessToken) {
    res.status(400).json({ success: false, message: "Supabase access token required" });
    return;
  }

  const supabaseUser = await verifySupabaseToken(accessToken);
  if (!supabaseUser) {
    res.status(401).json({ success: false, message: "Invalid Supabase token" });
    return;
  }

  let email = supabaseUser.email;
  if (email && !supabaseUser.emailConfirmed) {
    res.status(403).json({ success: false, message: "Please confirm your email first, then log in." });
    return;
  }
  if (!email && supabaseUser.phone && !supabaseUser.phoneConfirmed) {
    res.status(403).json({ success: false, message: "Please confirm your phone first, then log in." });
    return;
  }

  if (!email) {
    // Try to find user by phone
    if (supabaseUser.phone) {
      const [existing] = await db
        .select()
        .from(usersTable)
        .where(eq(usersTable.phone, supabaseUser.phone));

      if (existing) {
        if (existing.isActive === false) { res.status(403).json({ success: false, message: "Account has been deactivated" }); return; }
        if (!existing.emailVerified) {
          // Phone proof does not prove the email; kill the unverified
          // password credential/sessions but leave email unverified.
          const passwordHash = await bcrypt.hash(uuidv4() + uuidv4(), 12);
          await db.update(usersTable).set({ passwordHash }).where(eq(usersTable.id, existing.id));
          await db.update(passwordResetsTable).set({ used: true }).where(eq(passwordResetsTable.userId, existing.id));
          await deleteAllRefreshTokens(existing.id);
        }
        await recordLogin(req, existing.id, "phone");
        const accessToken2 = generateAccessToken(existing.id);
        const refreshToken2 = await generateRefreshToken(existing.id);
        res.json({
          success: true,
          message: "Authenticated via phone",
          data: {
            accessToken: accessToken2,
            refreshToken: refreshToken2,
            user: {
              id: existing.id,
              firstName: existing.firstName,
              lastName: existing.lastName,
              email: existing.email,
              profilePhoto: existing.profilePhoto,
              city: existing.city,
              role: existing.role,
              reputationScore: existing.reputationScore,
              onboardingComplete: existing.onboardingComplete,
              ggId: 'G&G-' + existing.id.replace(/-/g, '').slice(0, 8).toUpperCase(),
            },
          },
        });
        return;
      }
    }

    res.status(400).json({ success: false, message: "Email required from Supabase account" });
    return;
  }

  // Find or create user by Supabase email
  let [user] = await db
    .select()
    .from(usersTable)
    .where(sql`lower(${usersTable.email}) = ${email.toLowerCase()}`);

  if (!user) {
    // Create new user from Supabase social login
    const metadata = supabaseUser.user_metadata || {};
    const firstName = metadata.full_name?.split(" ")[0] || metadata.name || "User";
    const lastName = metadata.full_name?.split(" ").slice(1).join(" ") || "";

    const photo = metadata.avatar_url || metadata.picture || null;
    const randomPass = uuidv4() + uuidv4();
    const seed = uuidv4().replace(/-/g, "").slice(0, 12);

    [user] = await db
      .insert(usersTable)
      .values({
        firstName,
        lastName,
        email: email.toLowerCase(),
        passwordHash: await bcrypt.hash(randomPass, 12),
        profilePhoto: photo || `https://api.dicebear.com/7.x/adventurer/svg?seed=${seed}`,
        emailVerified: true,
        referralCode: await generateReferralCode(),
      })
      .returning();

    await attachReferral(req, user.id);

    await db.insert(notificationsTable).values({
      userId: user.id,
      type: "WELCOME",
      title: "Welcome to Grit&Gigs!",
      message: "Account created via Google. Complete your profile to get started.",
      linkUrl: "/dashboard",
    });
    sendWelcomeEmail(user.email, user.firstName);
  } else if (await neutralizeUnverifiedPasswordAccount(user as { id: string; emailVerified: boolean })) {
    user = { ...user, emailVerified: true };
  }

  if (user.isActive === false) { res.status(403).json({ success: false, message: "Account has been deactivated" }); return; }
  await recordLogin(req, user.id, "supabase");

  const accessToken2 = generateAccessToken(user.id);
  const refreshToken2 = await generateRefreshToken(user.id);

  const needsPhone = !user.phone;
  res.json({
    success: true,
    message: "Authenticated via Supabase",
    data: {
      accessToken: accessToken2,
      refreshToken: refreshToken2,
      needsPhone,
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
        profilePhoto: user.profilePhoto,
        city: user.city,
        role: user.role,
        reputationScore: user.reputationScore,
        emailVerified: user.emailVerified,
        onboardingComplete: user.onboardingComplete,
        whatsappOptIn: user.whatsappOptIn,
        whatsappOptInAt: user.whatsappOptInAt,
        seekingTo: user.seekingTo,
        resumeUrl: signedSensitiveUrl(user.resumeUrl),
        resumeName: user.resumeName,
        ggId: 'G&G-' + user.id.replace(/-/g, '').slice(0, 8).toUpperCase(),
      },
    },
  });
});

// ── Set phone after Supabase signup ──
router.post("/auth/supabase/phone", async (req, res): Promise<void> => {
  const { phone, whatsappOptIn } = req.body;
  if (whatsappOptIn !== undefined && typeof whatsappOptIn !== "boolean") {
    res.status(400).json({ success: false, message: "whatsappOptIn must be true or false" });
    return;
  }
  if (!phone?.trim()) {
    res.status(400).json({ success: false, message: "Phone number required" });
    return;
  }
  if (!isValidPhone(phone)) {
    res.status(400).json({ success: false, message: "Enter a valid phone number (8-15 digits)" });
    return;
  }
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ success: false, message: "Unauthorized" });
    return;
  }
  try {
    const payload = jwt.verify(authHeader.slice(7), process.env.JWT_SECRET || "fallback-dev-secret") as { userId: string };
    const [existingUser] = await db.select({ phone: usersTable.phone, whatsappOptIn: usersTable.whatsappOptIn, whatsappOptInAt: usersTable.whatsappOptInAt }).from(usersTable).where(eq(usersTable.id, payload.userId)).limit(1);
    if (existingUser?.phone) {
      if (normalizePhone(existingUser.phone) !== normalizePhone(phone.trim())) {
        res.status(403).json({ success: false, message: "Phone number cannot be changed. Contact support if you need to update it." });
        return;
      }
      // Same number re-submitted: still honour an explicit opt-in choice.
      let optIn = existingUser.whatsappOptIn;
      let optInAt = existingUser.whatsappOptInAt;
      if (whatsappOptIn !== undefined && whatsappOptIn !== optIn) {
        optIn = whatsappOptIn;
        optInAt = whatsappOptIn ? new Date() : null;
        await db.update(usersTable).set({ whatsappOptIn: optIn, whatsappOptInAt: optInAt }).where(eq(usersTable.id, payload.userId));
      }
      res.json({ success: true, message: "Phone number verified", data: { phone: existingUser.phone, whatsappOptIn: optIn, whatsappOptInAt: optInAt } });
      return;
    }
    const normalized = normalizePhone(phone);
    const allPhones = await db.select({ phone: usersTable.phone }).from(usersTable).where(sql`${usersTable.phone} IS NOT NULL`);
    if (allPhones.some(p => p.phone && normalizePhone(p.phone) === normalized)) {
      res.status(409).json({ success: false, message: "Phone number already in use" });
      return;
    }
    const optIn = whatsappOptIn === true;
    const optInAt = optIn ? new Date() : null;
    await db.update(usersTable).set({ phone: phone.trim(), whatsappOptIn: optIn, whatsappOptInAt: optInAt }).where(eq(usersTable.id, payload.userId));
    res.json({ success: true, message: "Phone number saved", data: { phone: phone.trim(), whatsappOptIn: optIn, whatsappOptInAt: optInAt } });
  } catch {
    res.status(401).json({ success: false, message: "Unauthorized" });
  }
});

// ── Google OAuth (server-side redirect flow) ──────────────────────────────

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const GOOGLE_CALLBACK_URL = process.env.GOOGLE_CALLBACK_URL || ((process.env.APP_URL || "https://www.gritandgigs.in").replace(/\/$/, "") + "/api/auth/google/callback");

// Shared helper: find or create user from Google profile
async function findOrCreateGoogleUser(email: string, fullName: string, photo: string | null, req: Request) {
  const emailLower = email.toLowerCase();
  const nameParts = (fullName || emailLower.split("@")[0]).split(" ");
  const firstName = nameParts[0] || "User";
  const lastName = nameParts.slice(1).join(" ") || "";

  let [user] = await db
    .select()
    .from(usersTable)
    .where(sql`lower(${usersTable.email}) = ${emailLower}`);

  if (!user) {
    const randomPass = uuidv4() + uuidv4();
    const seed = uuidv4().replace(/-/g, "").slice(0, 12);
    [user] = await db
      .insert(usersTable)
      .values({
        firstName,
        lastName,
        email: emailLower,
        passwordHash: await bcrypt.hash(randomPass, 12),
        profilePhoto: photo || `https://api.dicebear.com/7.x/adventurer/svg?seed=${seed}`,
        emailVerified: true,
        referralCode: await generateReferralCode(),
      })
      .returning();

    await attachReferral(req, user.id);

    await db.insert(notificationsTable).values({
      userId: user.id,
      type: "WELCOME",
      title: "Welcome to Grit&Gigs!",
      message: "Account created via Google. Complete your profile to get started.",
      linkUrl: "/dashboard",
    });
    sendWelcomeEmail(user.email, user.firstName);
  } else if (await neutralizeUnverifiedPasswordAccount(user as { id: string; emailVerified: boolean })) {
    user = { ...user, emailVerified: true };
  }

  if (!user.isActive) return null;

  await recordLogin(req, user.id, "google");

  const accessToken = generateAccessToken(user.id);
  const refreshToken = await generateRefreshToken(user.id);

  return {
    accessToken,
    refreshToken,
    needsPhone: !user.phone,
    user: {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      profilePhoto: user.profilePhoto,
      city: user.city,
      role: user.role,
      reputationScore: user.reputationScore,
        emailVerified: user.emailVerified,
        phoneVerified: user.phoneVerified,
        onboardingComplete: user.onboardingComplete,
        whatsappOptIn: user.whatsappOptIn,
        whatsappOptInAt: user.whatsappOptInAt,
        seekingTo: user.seekingTo,
        resumeUrl: signedSensitiveUrl(user.resumeUrl),
        resumeName: user.resumeName,
        ggId: 'G&G-' + user.id.replace(/-/g, '').slice(0, 8).toUpperCase(),
    },
  };
}

// Step 1: Redirect user to Google consent screen
router.get("/auth/google/login", (req, res) => {
  if (!GOOGLE_CLIENT_ID) {
    res.status(503).json({ success: false, message: "Google OAuth not configured" });
    return;
  }

  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: GOOGLE_CALLBACK_URL,
    response_type: "code",
    scope: "openid email profile",
    access_type: "offline",
    prompt: "consent",
  });

  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

// Step 2: Google redirects here after user consent
router.get("/auth/google/callback", async (req, res): Promise<void> => {
  const { code, error } = req.query as { code?: string; error?: string };

  if (error) {
    res.status(400).send(googleCallbackHtml(null, "Access denied: " + error));
    return;
  }

  if (!code) {
    res.status(400).send(googleCallbackHtml(null, "No authorization code received"));
    return;
  }

  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    res.status(503).send(googleCallbackHtml(null, "Google OAuth not configured on server"));
    return;
  }

  try {
    // Exchange authorization code for tokens
    const tokenResp = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: GOOGLE_CALLBACK_URL,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenResp.ok) {
      const errText = await tokenResp.text();
      res.status(400).send(googleCallbackHtml(null, "Token exchange failed: " + errText));
      return;
    }

    const tokenData = await tokenResp.json() as { id_token?: string; access_token?: string };

    // Decode the ID token (it's a JWT) to get user info
    if (!tokenData.id_token) {
      res.status(400).send(googleCallbackHtml(null, "No ID token returned"));
      return;
    }

    // Decode JWT payload (verify with Google's tokeninfo for extra safety)
    const verifyResp = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${tokenData.id_token}`);
    if (!verifyResp.ok) {
      res.status(401).send(googleCallbackHtml(null, "Failed to verify Google token"));
      return;
    }

    const payload = await verifyResp.json() as {
      email_verified?: string | boolean;
      email?: string;
      name?: string;
      picture?: string;
      aud?: string;
    };

    if (payload.aud !== GOOGLE_CLIENT_ID) {
      res.status(401).send(googleCallbackHtml(null, "Token audience mismatch"));
      return;
    }

    if (payload.email_verified !== true && payload.email_verified !== "true") {
      res.status(401).send(googleCallbackHtml(null, "Google email is not verified"));
      return;
    }
    if (!payload.email) {
      res.status(400).send(googleCallbackHtml(null, "Google account has no email"));
      return;
    }

    const result = await findOrCreateGoogleUser(payload.email, payload.name || "", payload.picture || null, req);
    if (!result) {
      res.status(401).send(googleCallbackHtml(null, "Account has been deactivated"));
      return;
    }

    // Send success back via postMessage HTML
    res.send(googleCallbackHtml(result, null));
  } catch (err: unknown) {
    res.status(500).send(googleCallbackHtml(null, "Google authentication failed. Please try again."));
  }
});

// Renders an HTML page that posts the result to the opener window
function googleCallbackHtml(data: { accessToken: string; refreshToken: string; user: Record<string, unknown> } | null, errorMsg: string | null) {
  // Every display string is computed here: raw interpolation of a quoted
  // fragment used to render `"failed: "Token…"` — a syntax error that killed
  // the whole script, so errors never reached the opener and the popup hung.
  const js = (s: string) => JSON.stringify(s).replace(/</g, "\\u003c");
  const messageJson = JSON.stringify(data ? { success: true, data } : { success: false, message: errorMsg }).replace(/</g, "\\u003c");
  const doneText = js("Google sign-in complete — you can close this window.");
  const failText = js("Google sign-in failed: " + (errorMsg || "unknown error"));
  const errText = js(errorMsg || "Google sign-in failed");

  return `<!DOCTYPE html><html><body><script>
    try {
      var ok = ${data ? "true" : "false"};
      if (ok) {
        var d = ${messageJson};
        // Also persist here: same-origin openers can pick the session up by
        // polling localStorage if this postMessage is ever lost.
        try {
          localStorage.setItem('se_token', d.data.accessToken);
          localStorage.setItem('se_refresh', d.data.refreshToken);
          localStorage.setItem('se_user', JSON.stringify(d.data.user));
        } catch (storeErr) { /* private mode */ }
      }
      if (window.opener) {
        window.opener.postMessage(${messageJson}, window.location.origin);
        if (!ok) {
          document.body.textContent = ${errText};
        }
      } else {
        // No opener — redirect-based flow fallback
        var params = new URLSearchParams();
        if (ok) {
          params.set('accessToken', d.data.accessToken);
          params.set('refreshToken', d.data.refreshToken);
          params.set('user', JSON.stringify(d.data.user));
        } else {
          params.set('error', ${js(errorMsg || "Unknown error")});
        }
        window.location.href = '/google-callback?' + params.toString();
      }
    } catch(e) {
      document.body.textContent = ${data ? doneText : failText};
    }
    // Always close — an error used to leave a blank popup stuck open forever.
    setTimeout(function(){ window.close(); }, ${data ? 500 : 1500});
  <\/script></body></html>`;
}

// ── Email verification ────────────────────────────────────────────────────

router.post("/auth/send-verification", authenticate, async (req, res): Promise<void> => {
  const user = req.user!;
  const token = purposeToken("verify");
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await db.insert(passwordResetsTable).values({ userId: user.id, token, expiresAt });
  sendEmailVerificationEmail(user.email, token);
  res.json({ success: true, message: "Verification email sent" });
});

// Test email — returns exact Resend API response
router.post("/auth/test-email", authenticate, async (req, res): Promise<void> => {
  if (req.user!.role !== "ADMIN") { res.status(403).json({ success: false, message: "Admin only" }); return; }
  const user = req.user!;
  const otp = newOtp();
  const result = await sendOtpEmail(user.email, otp);
  if (!result) {
    res.json({ success: false, message: "Resend API call failed — check Railway logs for details", data: { apiKeySet: !!process.env.RESEND_API_KEY, fromEmail: process.env.EMAIL_FROM || 'noreply@gritandgigs.in', appUrl: process.env.APP_URL || 'https://www.gritandgigs.in' } });
    return;
  }
  res.json({ success: true, message: "Test email sent to " + user.email });
});

router.post("/auth/verify-email", async (req, res): Promise<void> => {
  const { token } = req.body;
  if (!hasPurpose(token, "verify")) {
    res.status(400).json({ success: false, message: "Token required" });
    return;
  }

  const [reset] = await db
    .select()
    .from(passwordResetsTable)
    .where(
      and(
        eq(passwordResetsTable.token, token),
        eq(passwordResetsTable.used, false),
        gt(passwordResetsTable.expiresAt, new Date()),
      ),
    );

  if (!reset) {
    res.status(400).json({ success: false, message: "Invalid or expired token" });
    return;
  }

  await db.update(usersTable).set({ emailVerified: true }).where(eq(usersTable.id, reset.userId));
  await db.update(passwordResetsTable).set({ used: true }).where(eq(passwordResetsTable.id, reset.id));

  res.json({ success: true, message: "Email verified successfully" });
});

// ── Phone OTP via Supabase ────────────────────────────────────────────────

router.post("/auth/phone/send-otp", otpLimiter, async (req, res): Promise<void> => {
  const { phone } = req.body;
  if (!phone) {
    res.status(400).json({ success: false, message: "Phone number required" });
    return;
  }

  const sb = getSupabase();
  if (!sb) {
    res.status(503).json({ success: false, message: "Supabase not configured" });
    return;
  }

  const { error } = await sb.auth.signInWithOtp({ phone });
  if (error) {
    res.status(400).json({ success: false, message: "Could not send OTP. Check the number and try again." });
    return;
  }

  res.json({ success: true, message: "OTP sent to phone" });
});

router.post("/auth/phone/verify", verifyOtpLimiter, async (req, res): Promise<void> => {
  const { phone, otp } = req.body;
  if (!phone || !otp) {
    res.status(400).json({ success: false, message: "Phone and OTP required" });
    return;
  }

  const sb = getSupabase();
  if (!sb) {
    res.status(503).json({ success: false, message: "Supabase not configured" });
    return;
  }

  const { data, error } = await sb.auth.verifyOtp({ phone, token: otp, type: "sms" });
  if (error || !data.user) {
    res.status(400).json({ success: false, message: error?.message || "Invalid OTP" });
    return;
  }

  // Update or create user with this phone number
  let [user] = await db.select().from(usersTable).where(eq(usersTable.phone, phone));

  if (!user) {
    // Create stub user
    const randomPass = uuidv4() + uuidv4();
    [user] = await db
      .insert(usersTable)
      .values({
        firstName: "User",
        lastName: "",
        email: `phone_${phone.replace(/\D/g, "")}@temp.gritandgigs.com`,
        passwordHash: await bcrypt.hash(randomPass, 12),
        phone,
        phoneVerified: true,
        referralCode: await generateReferralCode(),
      })
      .returning();

    await attachReferral(req, user.id);

    await db.insert(notificationsTable).values({
      userId: user.id,
      type: "WELCOME",
      title: "Welcome to Grit&Gigs!",
      message: "Account created via phone. Complete your profile to continue.",
      linkUrl: "/dashboard",
    });
  } else {
    if (user.isActive === false) { res.status(403).json({ success: false, message: "Account has been deactivated" }); return; }
    await db.update(usersTable).set({ phoneVerified: true }).where(eq(usersTable.id, user.id));
  }

  const accessToken = generateAccessToken(user.id);
  const refreshToken = await generateRefreshToken(user.id);

  res.json({
    success: true,
    message: "Phone verified successfully",
    data: {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        profilePhoto: user.profilePhoto,
        city: user.city,
        role: user.role,
        phoneVerified: user.phoneVerified,
        onboardingComplete: user.onboardingComplete,
        whatsappOptIn: user.whatsappOptIn,
        whatsappOptInAt: user.whatsappOptInAt,
        ggId: 'G&G-' + user.id.replace(/-/g, '').slice(0, 8).toUpperCase(),
      },
    },
  });
});

router.post("/auth/skip-onboarding", authenticate, async (req: any, res): Promise<void> => {
  const userId = req.user?.id || req.userId;
  await db.update(usersTable).set({ onboardingComplete: true, updatedAt: new Date() }).where(eq(usersTable.id, userId));
  const [updated] = await db.select().from(usersTable).where(eq(usersTable.id, userId));
  const { passwordHash: _omit, ...safeUser } = updated ?? ({} as Record<string, unknown>);
  res.json({ success: true, data: { user: safeUser } });
});

router.post("/auth/onboarding", authenticate, async (req: any, res): Promise<void> => {
  const { tagline, bio, city, skillsOffered, skillsNeeded, portfolioLinks, socialLinks, seekingTo, sampleWorks } = req.body;
  const userId = req.user?.id || req.userId;

  if (!seekingTo || !["freelancer", "client", "both"].includes(seekingTo)) {
    res.status(400).json({ success: false, message: "Please select what you're seeking (freelancer, client, or both)" });
    return;
  }

  const updateData: any = { onboardingComplete: true, seekingTo, updatedAt: new Date() };
  if (tagline) updateData.tagline = tagline;
  if (bio) updateData.bio = bio;
  if (city) updateData.city = city;
  if (skillsOffered && Array.isArray(skillsOffered)) updateData.skillsOffered = skillsOffered;
  if (skillsNeeded && Array.isArray(skillsNeeded)) updateData.skillsNeeded = skillsNeeded;
  if (portfolioLinks && Array.isArray(portfolioLinks)) updateData.portfolioLinks = portfolioLinks;
  if (socialLinks && typeof socialLinks === "object") updateData.socialLinks = socialLinks;
  if (sampleWorks && Array.isArray(sampleWorks)) {
    updateData.sampleWorks = sampleWorks
      .filter((w: any) => w && typeof w === "object")
      .slice(0, 12)
      .map((w: any) => ({
        title: String(w.title || "").slice(0, 200),
        description: String(w.description || "").slice(0, 1000),
        url: String(w.url || "").slice(0, 500),
        image: String(w.image || "").slice(0, 500),
      }));
  }

  const [updated] = await db.update(usersTable).set(updateData).where(eq(usersTable.id, userId)).returning({
    id: usersTable.id,
    firstName: usersTable.firstName,
    lastName: usersTable.lastName,
    email: usersTable.email,
    phone: usersTable.phone,
    profilePhoto: usersTable.profilePhoto,
    city: usersTable.city,
    role: usersTable.role,
    reputationScore: usersTable.reputationScore,
    onboardingComplete: usersTable.onboardingComplete,
    seekingTo: usersTable.seekingTo,
    skillsOffered: usersTable.skillsOffered,
    skillsNeeded: usersTable.skillsNeeded,
    bio: usersTable.bio,
    tagline: usersTable.tagline,
    portfolioLinks: usersTable.portfolioLinks,
    sampleWorks: usersTable.sampleWorks,
    socialLinks: usersTable.socialLinks,
    resumeUrl: usersTable.resumeUrl,
    resumeName: usersTable.resumeName,
  });

  res.json({ success: true, message: "Profile setup complete!", data: { user: withSignedFile(updated, "resumeUrl") } });
});

export default router;
