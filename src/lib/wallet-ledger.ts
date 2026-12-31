import { sql } from "drizzle-orm";

/** Mirror a settled Razorpay wallet top-up into pulse_ledger so it shows in
 *  the PULSE Wallet transactions list. Idempotent by payment reference and
 *  a no-op until the pulse_ledger table exists. Call inside the same DB
 *  transaction that credits freelance_wallets. */
export async function recordWalletTopup(
  tx: { execute: (query: ReturnType<typeof sql>) => Promise<any> },
  userId: string, amountInr: number, paymentId: string,
): Promise<void> {
  const exists = await tx.execute(sql`SELECT to_regclass('public.pulse_ledger') AS reg`);
  const reg = exists?.rows?.[0]?.reg ?? exists?.[0]?.reg;
  if (!reg) return;
  await tx.execute(sql`
    INSERT INTO pulse_ledger (user_id, kind, amount_inr, method, reference, note)
    SELECT ${userId}, 'WALLET_TOPUP', ${amountInr}, 'razorpay', ${paymentId},
           ${"Wallet top-up via Razorpay"}
    WHERE NOT EXISTS (SELECT 1 FROM pulse_ledger
                      WHERE kind = 'WALLET_TOPUP' AND reference = ${paymentId})`);
}
