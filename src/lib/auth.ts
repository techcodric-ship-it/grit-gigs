import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { v4 as uuidv4 } from "uuid";
import { db } from "../db";
import { refreshTokensTable, usersTable } from "../db";
import { eq, and, gt, inArray } from "drizzle-orm";
import { logger } from "./logger";

const rawSecret = process.env["JWT_SECRET"];
if (!rawSecret) {
  throw new Error("JWT_SECRET environment variable is required but was not provided. Set it to a long random string (min 32 characters).");
}
const JWT_SECRET = rawSecret;
const JWT_EXPIRES_IN = process.env["JWT_EXPIRES_IN"] ?? "15m";

export function generateAccessToken(userId: string): string {
  return jwt.sign({ userId, type: "access" }, JWT_SECRET, {
    expiresIn: JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"],
  });
}

/** Refresh tokens are stored only as SHA-256 hashes: a DB leak must not
 *  hand out live sessions. The raw token exists only on the client. */
export function hashRefreshToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function generateRefreshToken(userId: string): Promise<string> {
  const token = uuidv4();
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await db.insert(refreshTokensTable).values({ userId, token: hashRefreshToken(token), expiresAt });
  return token;
}

/** Delete a refresh token by its raw value (logout). Also matches legacy
 *  plaintext rows so old sessions can still log out cleanly. */
export async function deleteRefreshToken(rawToken: string): Promise<void> {
  await db
    .delete(refreshTokensTable)
    .where(inArray(refreshTokensTable.token, [hashRefreshToken(rawToken), rawToken]));
}

export function verifyAccessToken(token: string): { userId: string } {
  const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] }) as { userId?: string; type?: string };
  // Admin tokens share the signing secret but carry role:"admin" and no
  // type:"access" — they must never double as a user session token.
  if (decoded.type !== "access" || !decoded.userId) throw new Error("Invalid token type");
  return { userId: decoded.userId };
}

export async function rotateRefreshToken(
  oldToken: string,
): Promise<{ accessToken: string; refreshToken: string; userId: string }> {
  // Match the stored hash; legacy plaintext rows (pre-hashing) are accepted
  // once and upgraded, because rotation deletes the row and issues a new
  // hashed token — no forced logout for existing sessions.
  const [stored] = await db
    .select()
    .from(refreshTokensTable)
    .where(
      and(
        inArray(refreshTokensTable.token, [hashRefreshToken(oldToken), oldToken]),
        gt(refreshTokensTable.expiresAt, new Date()),
      ),
    );

  if (!stored) {
    await deleteRefreshToken(oldToken);
    throw new Error("Invalid or expired refresh token");
  }

  // A deactivated or email-unverified account must not keep a session alive
  // through refresh rotation; revoke the token instead of rotating it.
  const [owner] = await db
    .select({ isActive: usersTable.isActive, emailVerified: usersTable.emailVerified, phoneVerified: usersTable.phoneVerified })
    .from(usersTable)
    .where(eq(usersTable.id, stored.userId));
  if (!owner || owner.isActive === false || (!owner.emailVerified && !owner.phoneVerified)) {
    await deleteAllRefreshTokens(stored.userId);
    throw new Error("Invalid or expired refresh token");
  }

  // Grace window instead of instant deletion: several tabs/pages can try to
  // refresh with the same token at once (feed + GritScore + index). Deleting
  // immediately made every loser look like an invalid session and the client
  // cleared the fresh login — the "automatic logoff" bug. Cap the old token
  // to a short 2-minute life (never extended by reuse) and issue the new one.
  const graceUntil = new Date(Date.now() + 2 * 60 * 1000);
  if (stored.expiresAt > graceUntil || stored.token === oldToken) {
    await db
      .update(refreshTokensTable)
      .set({
        token: hashRefreshToken(oldToken),
        expiresAt: stored.expiresAt > graceUntil ? graceUntil : stored.expiresAt,
      })
      .where(eq(refreshTokensTable.id, stored.id));
  }

  const newToken = await generateRefreshToken(stored.userId);
  const accessToken = generateAccessToken(stored.userId);

  return { accessToken, refreshToken: newToken, userId: stored.userId };
}

export async function deleteAllRefreshTokens(userId: string): Promise<void> {
  await db
    .delete(refreshTokensTable)
    .where(eq(refreshTokensTable.userId, userId));
}
