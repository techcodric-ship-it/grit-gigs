import { Router, type IRouter, type Request, type Response } from "express";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { db, freelanceWalletsTable, transactionsTable, notificationsTable } from "../db";
import { authenticate } from "../middlewares/authenticate";
import { isWalletCreditAllowed } from "../lib/subscriptions";
import { grantQuotaBundle, planForAmount } from "../lib/community-quota";
import { recordWalletTopup } from "../lib/wallet-ledger";

const RAZORPAY_KEY_ID = process.env.RAZORPAY_KEY_ID;
const RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET;

function razorpayConfigured(): boolean {
  return !!(RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET);
}

const router: IRouter = Router();

router.post("/credits/create-order", authenticate, async (req: Request, res: Response): Promise<void> => {
  const { amount } = req.body;
  if (!Number.isInteger(Number(amount)) || Number(amount) < 1 || Number(amount) > 100000) {
    res.status(400).json({ success: false, message: "Invalid amount. Whole rupees, ₹1 to ₹1,00,000." });
    return;
  }
  if (!razorpayConfigured()) {
    res.status(503).json({ success: false, message: "Payment gateway not configured" });
    return;
  }
  const amtInr = Number(amount);
  const amountInPaise = Math.round(amtInr * 100);

  try {
    const cap = await isWalletCreditAllowed(req.user!.id, amtInr);
    if (!cap.allowed) {
      res.status(403).json({
        success: false,
        message: `Your ${cap.planName} plan caps wallet balance at ₹${cap.limit.toLocaleString("en-IN")}. Upgrade your plan for an unlimited wallet.`,
        _planLimitExceeded: true,
      });
      return;
    }
  } catch { res.status(503).json({ success: false, message: "Could not verify wallet limit. Try again." }); return; }

  try {
    const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString("base64");
    const receipt = `cr_${Date.now()}_${req.user!.id.substring(0,4)}`;
    const rzResp = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        "Authorization": `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ amount: amountInPaise, currency: "INR", receipt }),
    });
    if (!rzResp.ok) {
      const errBody = await rzResp.text();
      res.status(502).json({ success: false, message: "Razorpay order failed. Try again." });
      return;
    }
    const order = await rzResp.json() as { id: string };

    // Store order→user mapping for webhook fallback. gatewayOrderId is the
    // permanent lookup key; gatewayTxnId is only a mirror while pending and gets
    // replaced by the payment id when the wallet is credited.
    await db.insert(transactionsTable).values({
      userId: req.user!.id,
      type: "CREDIT_PURCHASE",
      amount: amtInr,
      status: "PENDING",
      paymentMethod: "razorpay",
      gatewayOrderId: order.id,
      gatewayTxnId: order.id,
      description: `Pending wallet top-up ₹${amtInr}`,
    });

    res.json({ success: true, data: { order, key: RAZORPAY_KEY_ID } });
  } catch (err) {
    res.status(502).json({ success: false, message: "Failed to create payment order" });
  }
});

router.post("/credits/verify-payment", authenticate, async (req: Request, res: Response): Promise<void> => {
  const { razorpayOrderId, razorpayPaymentId } = req.body;
  if (!razorpayConfigured()) {
    res.status(503).json({ success: false, message: "Payment gateway not configured" });
    return;
  }
  if (!razorpayOrderId) {
    res.status(400).json({ success: false, message: "Missing order ID" });
    return;
  }

  // Use the amount stored in the pending transaction — never trust client amount.
  // gatewayOrderId is the stable key; gatewayTxnId is also matched so callbacks
  // and rows written before the migration still resolve.
  const [txn] = await db
    .select({ id: transactionsTable.id, amount: transactionsTable.amount, status: transactionsTable.status, userId: transactionsTable.userId, type: transactionsTable.type })
    .from(transactionsTable)
    .where(or(eq(transactionsTable.gatewayOrderId, razorpayOrderId), eq(transactionsTable.gatewayTxnId, razorpayOrderId)))
    .limit(1);
  if (!txn) {
    res.status(400).json({ success: false, message: "Transaction not found" });
    return;
  }
  if (txn.userId !== req.user!.id) {
    res.status(403).json({ success: false, message: "Unauthorized" });
    return;
  }
  if (txn.type !== "CREDIT_PURCHASE") {
    res.status(400).json({ success: false, message: "Invalid transaction type" });
    return;
  }
  if (txn.status === "COMPLETED") {
    res.json({ success: true, message: "Already processed" });
    return;
  }

  const amtInr = Number(txn.amount);
  if (!amtInr || amtInr < 1) {
    res.status(400).json({ success: false, message: "Invalid amount" });
    return;
  }

  // Server-side verify with Razorpay API — never trust the client. A payment
  // that cannot be confirmed as captured must never credit the wallet.
  if (!razorpayPaymentId) {
    res.status(400).json({ success: false, message: "Missing payment ID" });
    return;
  }
  try {
    const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString("base64");
    const pmtResp = await fetch(`https://api.razorpay.com/v1/payments/${razorpayPaymentId}`, {
      headers: { Authorization: `Basic ${auth}` },
    });
    if (!pmtResp.ok) {
      res.status(502).json({ success: false, message: "Unable to verify payment with Razorpay" });
      return;
    }
    const payment = await pmtResp.json() as { status: string; amount: number; order_id: string };
    if (payment.status !== "captured") {
      res.status(400).json({ success: false, message: "Payment not captured" });
      return;
    }
    if (payment.order_id !== razorpayOrderId) {
      res.status(400).json({ success: false, message: "Order mismatch" });
      return;
    }
    if (payment.amount !== Math.round(amtInr * 100)) {
      res.status(400).json({ success: false, message: "Amount mismatch" });
      return;
    }
  } catch {
    res.status(502).json({ success: false, message: "Unable to verify payment with Razorpay" });
    return;
  }

  const cap = await isWalletCreditAllowed(req.user!.id, amtInr);
  if (!cap.allowed) {
    res.status(403).json({ success: false, message: `Your ${cap.planName} plan caps wallet balance at ₹${cap.limit.toLocaleString("en-IN")}. Upgrade your plan for an unlimited wallet.` });
    return;
  }

  // Atomically credit wallet and mark transaction completed (only if still PENDING).
  // The conditional UPDATE is the single source of truth for "was this already
  // credited", so a webhook that got here first means we must not credit again —
  // and the user must still be told the money landed.
  let credited = false;
  await db.transaction(async (tx) => {
    const updResult = await tx
      .update(transactionsTable)
      // The description is the title the member sees in their wallet history, and
      // it is written as "Pending ..." when the order is created. Rewrite it on
      // settle so a successful top-up never reads as pending.
      .set({ status: "COMPLETED", gatewayTxnId: razorpayPaymentId || "", description: `Wallet top-up ₹${amtInr}`, updatedAt: new Date() })
      .where(and(eq(transactionsTable.id, txn.id), eq(transactionsTable.status, "PENDING")));
    if (updResult.rowCount === 0) return; // already processed by concurrent request
    credited = true;
    const addResult = await tx.execute(
      sql`UPDATE ${freelanceWalletsTable} SET balance = balance + ${amtInr}, updated_at = NOW() WHERE ${freelanceWalletsTable.userId} = ${req.user!.id}`
    );
    if (addResult.rowCount === 0) {
      await tx.insert(freelanceWalletsTable).values({
        userId: req.user!.id,
        balance: amtInr,
        totalEarned: 0,
        updatedAt: new Date(),
      });
    }
    await recordWalletTopup(tx, req.user!.id, amtInr, razorpayPaymentId);
  });

  if (!credited) {
    // The webhook credited it moments earlier. Report success, not an error:
    // the money is in the wallet and the member did nothing wrong.
    res.json({ success: true, message: "Amount added successfully" });
    return;
  }

  await db.insert(notificationsTable).values({
    userId: req.user!.id,
    type: "CREDITS_ADDED",
    title: `₹${amtInr.toLocaleString("en-IN")} added!`,
    message: "Your wallet has been topped up successfully.",
    linkUrl: "/dashboard.html",
  });
  res.json({ success: true, message: "Amount added successfully" });
});

// Polling endpoint — check if order has been paid (checks Razorpay API directly so UPI QR works)
router.get("/credits/check-order/:orderId", authenticate, async (req: Request, res: Response): Promise<void> => {
  const orderId = req.params.orderId as string;
  const [txn] = await db
    .select({ id: transactionsTable.id, type: transactionsTable.type, status: transactionsTable.status, amount: transactionsTable.amount, gatewayTxnId: transactionsTable.gatewayTxnId, gatewayOrderId: transactionsTable.gatewayOrderId, userId: transactionsTable.userId })
    .from(transactionsTable)
    .where(or(eq(transactionsTable.gatewayOrderId, orderId), eq(transactionsTable.gatewayTxnId, orderId)))
    .limit(1);
  if (!txn || txn.userId !== req.user!.id || txn.type !== "CREDIT_PURCHASE") {
    res.json({ success: true, data: { status: "PENDING" } });
    return;
  }
  if (txn.status === "COMPLETED") {
    res.json({ success: true, data: { status: "COMPLETED" } });
    return;
  }
  // Check Razorpay directly for payments linked to this order
  if (razorpayConfigured()) {
    try {
      const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString("base64");
      const rzResp = await fetch("https://api.razorpay.com/v1/orders/" + orderId + "/payments", {
        headers: { Authorization: "Basic " + auth },
      });
      if (rzResp.ok) {
        const rzData = await rzResp.json() as { items?: { status: string; id: string; amount: number }[] };
        const captured = (rzData.items || []).find((p) => p.status === "captured" && p.amount === Math.round(Number(txn.amount) * 100));
        if (captured) {
          await db.transaction(async (tx) => {
            const claim = await tx
              .update(transactionsTable)
              .set({ status: "COMPLETED", gatewayTxnId: captured.id, description: `Wallet top-up ₹${txn.amount}`, updatedAt: new Date() })
              .where(and(eq(transactionsTable.id, txn.id), eq(transactionsTable.status, "PENDING")));
            if (claim.rowCount === 0) return;
            const addResult = await tx.execute(
              sql`UPDATE ${freelanceWalletsTable} SET balance = balance + ${txn.amount}, updated_at = NOW() WHERE ${freelanceWalletsTable.userId} = ${req.user!.id}`
            );
            if (addResult.rowCount === 0) {
              await tx.insert(freelanceWalletsTable).values({
                userId: req.user!.id,
                balance: txn.amount,
                totalEarned: 0,
                updatedAt: new Date(),
              });
            }
            await recordWalletTopup(tx, req.user!.id, Number(txn.amount), captured.id);
          });
          await db.insert(notificationsTable).values({
            userId: req.user!.id,
            type: "CREDITS_ADDED",
            title: `₹${Number(txn.amount).toLocaleString("en-IN")} added!`,
            message: "Your wallet has been topped up successfully.",
            linkUrl: "/dashboard.html",
          });
          res.json({ success: true, data: { status: "COMPLETED" } });
          return;
        }
      }
    } catch {}
  }
  res.json({ success: true, data: { status: txn.status || "PENDING" } });
});

// Recover pending payments — checks Razorpay for captured orders and credits wallet
router.post("/credits/check-pending", authenticate, async (req: Request, res: Response): Promise<void> => {
  const pending = await db
    .select({ id: transactionsTable.id, gatewayTxnId: transactionsTable.gatewayTxnId, gatewayOrderId: transactionsTable.gatewayOrderId, amount: transactionsTable.amount, type: transactionsTable.type })
    .from(transactionsTable)
    .where(and(
      eq(transactionsTable.userId, req.user!.id),
      eq(transactionsTable.status, "PENDING"),
      inArray(transactionsTable.type, ["CREDIT_PURCHASE", "QUOTA_BUNDLE"]),
    ));
  if (pending.length === 0) {
    res.json({ success: true, message: "No pending payments", data: { credited: false } });
    return;
  }
  let credited = false;
  let totalAmount = 0;
  let cleaned = 0;
  for (const txn of pending) {
    // Rows are still PENDING, so gatewayTxnId still holds the order id, but
    // gatewayOrderId is the authoritative one now.
    const razorpayOrderId = txn.gatewayOrderId || txn.gatewayTxnId;
    if (!razorpayOrderId) continue;
    try {
      const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString("base64");
      // Check payments linked to this order
      const payResp = await fetch("https://api.razorpay.com/v1/orders/" + razorpayOrderId + "/payments", {
        headers: { Authorization: `Basic ${auth}` },
      });
      if (!payResp.ok) continue;
      const payData = await payResp.json() as { items?: { status: string; id: string }[] };
      const payments = payData.items || [];
      const captured = payments.find((p: { status: string }) => p.status === "captured");
      if (captured) {
        // Bundle orders buy posting allowances, never wallet cash — crediting the
        // wallet here too would hand the member ₹80 for a ₹80 purchase.
        const plan = txn.type === "QUOTA_BUNDLE" ? planForAmount(Number(txn.amount)) : null;
        if (txn.type === "QUOTA_BUNDLE" && !plan) continue;
        await db.transaction(async (tx) => {
          const claim = await tx
            .update(transactionsTable)
            .set({
              status: "COMPLETED",
              gatewayTxnId: captured.id,
              description: plan ? `${plan.label} (₹${plan.priceInr})` : `Wallet top-up ₹${txn.amount}`,
              updatedAt: new Date(),
            })
            .where(and(eq(transactionsTable.id, txn.id), eq(transactionsTable.status, "PENDING")));
          if (claim.rowCount === 0) return;
          if (plan) {
            await grantQuotaBundle(req.user!.id, plan.gigBonus, plan.propBonus);
            return;
          }
          const addResult = await tx.execute(
            sql`UPDATE ${freelanceWalletsTable} SET balance = balance + ${txn.amount}, updated_at = NOW() WHERE ${freelanceWalletsTable.userId} = ${req.user!.id}`
          );
          if (addResult.rowCount === 0) {
            await tx.insert(freelanceWalletsTable).values({
              userId: req.user!.id,
              balance: txn.amount,
              totalEarned: 0,
              updatedAt: new Date(),
            });
          }
          await recordWalletTopup(tx, req.user!.id, Number(txn.amount), captured.id);
        });
        totalAmount += txn.amount;
        credited = true;
      } else if (payments.some((p: { status: string }) => p.status === "failed") || payments.length === 0) {
        // Payment failed or never attempted — check order status too
        let shouldFail = payments.some((p: { status: string }) => p.status === "failed");
        if (payments.length === 0) {
          const ordResp = await fetch("https://api.razorpay.com/v1/orders/" + razorpayOrderId, {
            headers: { Authorization: `Basic ${auth}` },
          });
          if (ordResp.ok) {
            const ordData = await ordResp.json() as { status: string; attempt_count?: number };
            shouldFail = ordData.status === "attempted" || (ordData.status === "created" && (ordData.attempt_count ?? 0) > 0);
          }
        }
        if (shouldFail) {
          // Same reasoning as the COMPLETED paths: the description is the label
          // the member reads, so a failed attempt must not still say "Pending".
          await db.update(transactionsTable)
            .set({
              status: "FAILED",
              description: txn.type === "QUOTA_BUNDLE" ? `Failed quota bundle ₹${txn.amount}` : `Failed top-up ₹${txn.amount}`,
              updatedAt: new Date(),
            })
            .where(eq(transactionsTable.id, txn.id));
          cleaned++;
        }
      }
    } catch { continue; }
  }
  if (credited) {
    res.json({ success: true, data: { credited: true, amount: totalAmount, cleaned } });
  } else {
    res.json({ success: true, message: cleaned > 0 ? `Marked ${cleaned} failed payment(s) as FAILED` : "No captured payments found", data: { credited: false, cleaned } });
  }
});

// Diagnostic: check Razorpay account status
router.get("/credits/diagnose", authenticate, async (req: Request, res: Response): Promise<void> => {
  if (req.user!.role !== "ADMIN") { res.status(403).json({ success: false, message: "Admin only" }); return; }
  if (!razorpayConfigured()) {
    res.json({ success: false, message: "Payment gateway not configured" });
    return;
  }
  try {
    const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString("base64");
    // Check a recent failed payment for error details
    const [failed] = await db
      .select({ gatewayTxnId: transactionsTable.gatewayTxnId, gatewayOrderId: transactionsTable.gatewayOrderId })
      .from(transactionsTable)
      .where(and(eq(transactionsTable.userId, req.user!.id), eq(transactionsTable.status, "FAILED")))
      .limit(1);
    let failureReason: any = null;
    const failedOrderId = failed?.gatewayOrderId || failed?.gatewayTxnId;
    if (failedOrderId) {
      const payResp = await fetch("https://api.razorpay.com/v1/orders/" + failedOrderId + "/payments", {
        headers: { Authorization: `Basic ${auth}` },
      });
      if (payResp.ok) {
        const payData = await payResp.json() as { items?: any[] };
        const failedPayment = (payData.items || []).find((p: any) => p.status === "failed");
        if (failedPayment) {
          failureReason = {
            id: failedPayment.id,
            status: failedPayment.status,
            error_description: (failedPayment as any).error_description,
            error_code: (failedPayment as any).error_code,
            error_source: (failedPayment as any).error_source,
            error_step: (failedPayment as any).error_step,
            error_reason: (failedPayment as any).error_reason,
          };
        }
      }
    }
    res.json({ success: true, data: { failureReason } });
  } catch (e: any) {
    res.json({ success: false, message: "Could not check payout status. Please try again." });
  }
});

export default router;
