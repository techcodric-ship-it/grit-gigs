// No withdrawal fee: the full requested amount is paid to the user's UPI.
// Platform fee is charged on top to the campaign owner (Free 10% /
// Business Pro 5%); contributor gets full reward. Never on withdrawal.
export const WITHDRAW_FEE_PCT = 0;

export function calcWithdrawFee(amount: number): { feePct: number; commission: number; netAmount: number } {
  const gross = Math.round(amount);
  const commission = Math.round((gross * WITHDRAW_FEE_PCT) / 100);
  return { feePct: WITHDRAW_FEE_PCT, commission, netAmount: gross - commission };
}

export const MIN_WITHDRAWAL_INR = 100;
export const MAX_WITHDRAWAL_INR = 1000000;

/** Whole rupees only: a fractional amount (e.g. ₹2.50) would round the
 *  net payout up to ₹3 and pay out more than was debited. */
export function parseWithdrawAmount(v: unknown): number | null {
  const n = typeof v === "number" || typeof v === "string" ? Number(v) : NaN;
  if (!Number.isInteger(n) || n < MIN_WITHDRAWAL_INR || n > MAX_WITHDRAWAL_INR) return null;
  return n;
}

/** Strict UPI VPA: local part starts alphanumeric, single dots/hyphens/
 *  underscores inside, PSP handle is letters (okaxis, paytm, ybl...). */
export function isValidUpiId(v: unknown): boolean {
  const s = String(v ?? "").trim();
  return s.length <= 100 && /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,63}@[a-zA-Z]{2,32}$/.test(s)
    && !s.includes("..") && !/[._-]@/.test(s);
}

export function normalizeIdempotencyKey(v: unknown): string | null {
  const s = String(v ?? "").trim();
  return /^[a-zA-Z0-9-]{8,80}$/.test(s) ? s : null;
}
