// Flat 5% platform commission, deducted only when a freelancer withdraws
// money from the wallet (client escrow releases land in full).
export const WITHDRAW_FEE_PCT = 5;

export function calcWithdrawFee(amount: number): { feePct: number; commission: number; netAmount: number } {
  const commission = Math.round((amount * WITHDRAW_FEE_PCT) / 100);
  return { feePct: WITHDRAW_FEE_PCT, commission, netAmount: Math.round(amount) - commission };
}
