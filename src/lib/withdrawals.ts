// Commission is charged once when paid work is released (7%).
// Withdrawals therefore have no second platform fee.
export const WITHDRAW_FEE_PCT = 0;

export function calcWithdrawFee(amount: number): { feePct: number; commission: number; netAmount: number } {
  return { feePct: WITHDRAW_FEE_PCT, commission: 0, netAmount: Math.round(amount) };
}
