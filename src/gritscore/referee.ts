// Referee anti-abuse rules, kept pure so they can be unit-tested without a DB.

export const REFEREE_RELATIONS = ["Client", "Manager", "Teammate", "Other"] as const;
export type RefereeRelation = (typeof REFEREE_RELATIONS)[number];

export const REFEREE_LINK_TTL_DAYS = 14;

/** Completed barters are already verified by the platform itself, so asking
 *  a referee to confirm them again is redundant. */
export function isBarterVerifiedItem(item: { evidenceType?: string | null }): boolean {
  return item.evidenceType === "barter_completion";
}

export function normaliseRefereeRelation(value: unknown): RefereeRelation | null {
  const raw = String(value ?? "").trim().toLowerCase();
  return REFEREE_RELATIONS.find((r) => r.toLowerCase() === raw) ?? null;
}

/** Lowercase + trim; for Gmail, dots and +tags do not create a new inbox, so
 *  they must not create a "new" referee either. */
export function normaliseRefereeEmail(value: unknown): string {
  const email = String(value ?? "").trim().toLowerCase();
  const at = email.lastIndexOf("@");
  if (at < 1) return email;
  let local = email.slice(0, at);
  const domain = email.slice(at + 1);
  if (domain === "gmail.com" || domain === "googlemail.com") {
    local = local.split("+")[0].replace(/\./g, "");
    return `${local}@gmail.com`;
  }
  return email;
}

/** Digits only, with Indian trunk/country prefixes folded away so
 *  +91 98… , 098… and 98… compare equal. */
export function normaliseRefereePhone(value: unknown): string {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}

export interface RefereeContact {
  email?: string | null;
  phone?: string | null;
}

export function isOwnRefereeContact(contact: RefereeContact, owner: RefereeContact): boolean {
  const email = normaliseRefereeEmail(contact.email);
  const ownerEmail = normaliseRefereeEmail(owner.email);
  if (email && ownerEmail && email === ownerEmail) return true;
  const phone = normaliseRefereePhone(contact.phone);
  const ownerPhone = normaliseRefereePhone(owner.phone);
  return Boolean(phone && ownerPhone && phone === ownerPhone);
}

export interface ExistingReferee extends RefereeContact {
  status: string;
  expiresAt?: Date | string | null;
  createdAt?: Date | string | null;
}

export function refereeExpiresAt(from: Date = new Date()): Date {
  return new Date(from.getTime() + REFEREE_LINK_TTL_DAYS * 24 * 60 * 60 * 1000);
}

/** Pending links die after the TTL. Rows created before expires_at existed
 *  fall back to created_at + TTL. Already-answered links never "expire" —
 *  their outcome stays visible. */
export function isRefereeLinkExpired(
  referee: { status: string; expiresAt?: Date | string | null; createdAt?: Date | string | null },
  now: Date = new Date(),
): boolean {
  if (referee.status !== "PENDING") return false;
  const expiry = referee.expiresAt
    ? new Date(referee.expiresAt)
    : referee.createdAt
      ? refereeExpiresAt(new Date(referee.createdAt))
      : null;
  return Boolean(expiry && !Number.isNaN(expiry.getTime()) && expiry.getTime() <= now.getTime());
}

/** One invite per contact per card. A declined/confirmed/pending contact
 *  cannot be re-invited; the only exception is a pending link that expired
 *  unanswered, so an owner is not locked out forever by a stale invite. */
export function findDuplicateReferee(
  existing: ExistingReferee[],
  contact: RefereeContact,
  now: Date = new Date(),
): ExistingReferee | null {
  const email = normaliseRefereeEmail(contact.email);
  const phone = normaliseRefereePhone(contact.phone);
  for (const r of existing) {
    const sameEmail = Boolean(email && normaliseRefereeEmail(r.email) === email);
    const samePhone = Boolean(phone && normaliseRefereePhone(r.phone) === phone);
    if (!sameEmail && !samePhone) continue;
    if (isRefereeLinkExpired(r, now)) continue;
    return r;
  }
  return null;
}
