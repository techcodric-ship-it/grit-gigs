import crypto from "node:crypto";

// Sensitive uploads (KYC documents, resumes, GritScore proof files) must
// never be reachable from a bare copied link. Stored URLs stay in the DB,
// but API responses hand out short-lived HMAC-signed proxy URLs instead
// (GET /api/files/view?t=...), and the old /uploads/<kind>/... paths are
// auth-checked (see sensitive-file-routes.ts). Ordinary public uploads
// (avatars, banners, post media, group photos, card photos) are untouched.

export const SENSITIVE_KINDS = ["kyc", "resumes", "gritscore"] as const;
export type SensitiveKind = (typeof SENSITIVE_KINDS)[number];

const LOCAL_RE = /^\/uploads\/(kyc|resumes|gritscore)\/([A-Za-z0-9._-]+)$/;
const SUPABASE_RE =
  /\/storage\/v1\/object\/public\/uploads\/(kyc|resumes|gritscore)\/([A-Za-z0-9._/-]+)$/;

export function sensitiveKindOf(stored: string | null | undefined): SensitiveKind | null {
  if (!stored) return null;
  const local = LOCAL_RE.exec(stored);
  if (local) return local[1] as SensitiveKind;
  if (/^https:\/\//i.test(stored)) {
    const remote = SUPABASE_RE.exec(stored);
    if (remote) return remote[1] as SensitiveKind;
  }
  return null;
}

export function isSensitiveStoredUrl(stored: string | null | undefined): boolean {
  return sensitiveKindOf(stored) !== null;
}

function secret(): string | null {
  return process.env.JWT_SECRET || process.env.ADMIN_API_KEY || null;
}

function sign(payload: string, key: string): string {
  return crypto.createHmac("sha256", key).update(payload).digest("base64url");
}

/** Short-lived signed proxy URL for a sensitive stored file. Non-sensitive
 *  URLs (external resume links, public uploads) pass through unchanged. */
export function signedSensitiveUrl(
  stored: string | null | undefined,
  ttlSeconds = 3600,
): string | null {
  if (!stored) return null;
  if (!isSensitiveStoredUrl(stored)) return stored;
  const key = secret();
  if (!key) return null; // fail closed: never hand out the raw sensitive URL
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = Buffer.from(JSON.stringify({ u: stored, exp }), "utf8").toString("base64url");
  return `/api/files/view?t=${payload}.${sign(payload, key)}`;
}

/** Verify a signed token; returns the stored URL or null (tampered/expired). */
export function verifySensitiveToken(token: string | null | undefined): string | null {
  if (!token) return null;
  const key = secret();
  if (!key) return null;
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const given = token.slice(dot + 1);
  const expected = sign(payload, key);
  if (given.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(given), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      u?: string;
      exp?: number;
    };
    if (!data.u || !data.exp || data.exp < Math.floor(Date.now() / 1000)) return null;
    if (!isSensitiveStoredUrl(data.u)) return null;
    return data.u;
  } catch {
    return null;
  }
}

/** Map a row/object's sensitive URL field to its signed form, in place copy. */
export function withSignedFile<T extends Record<string, unknown>>(row: T, field: string): T {
  const value = row[field];
  if (typeof value === "string" && value) {
    return { ...row, [field]: signedSensitiveUrl(value) };
  }
  return row;
}
