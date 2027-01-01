/**
 * Full money-process E2E against disposable PGlite + real app routes.
 * Every campaign type: create -> wallet pay (escrow) -> accept -> submit ->
 * approve (checklist) -> contributor full reward, owner fee on top -> platform
 * fee ledger -> balances reconcile (me/wallet/billing/plan) -> withdraw ->
 * admin confirm paid. No production access: loopback PGlite only.
 * Run: node scripts/e2e-pulse-money.mjs
 */
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { spawn } from "node:child_process";
import jwt from "jsonwebtoken";
import pg from "pg";

const DB_PORT = 55433, APP_PORT = 3199;
const DB_URL = `postgres://postgres:postgres@127.0.0.1:${DB_PORT}/postgres`;
const SECRET = "e2e-test-secret-at-least-32-characters-long";
const env = { ...process.env, DATABASE_URL: DB_URL, JWT_SECRET: SECRET,
  ADMIN_API_KEY: "e2e-admin-key", PORT: String(APP_PORT), NODE_ENV: "test" };
let pass = 0, fail = 0;
const check = (name, cond, extra = "") => {
  if (cond) { pass++; console.log("  PASS", name); }
  else { fail++; console.log("  FAIL", name, extra); }
};
const run = (cmd, args) => new Promise((res, rej) => {
  const p = spawn(cmd, args, { env, shell: true, stdio: "pipe" });
  let out = ""; p.stdout.on("data", d => out += d); p.stderr.on("data", d => out += d);
  p.on("close", c => c === 0 ? res(out) : rej(new Error(cmd + " exit " + c + "\n" + out.slice(-2000))));
});
const api = async (method, path, token, body, headers = {}) => {
  const r = await fetch(`http://127.0.0.1:${APP_PORT}/api${path}`, { method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, j, data: j.data ?? j };
};
const deadline = new Date(Date.now() + 7 * 864e5).toISOString();
const TYPES = [
  { type: "Online", cfg: { websiteUrl: "https://example.com/product", checkItems: ["Price visible", "Buy button works"] },
    evidence: { summary: "Checked the product page, price and buy button both work fine", link: "https://example.com/product" },
    checklist: ["linkOrScreenshot", "matchesTask", "findingsClear"] },
  { type: "Field (On-site)", cfg: { placeName: "E2E Store", area: "Chennai", checkItems: ["Shelf price", "Stock available"] },
    evidence: { summary: "Visited the store, shelf price noted and stock was available", visitedPlace: "E2E Store Chennai",
      files: ["/uploads/pulse/e2e-field.jpg"] },
    checklist: ["placeMatches", "photoClear", "priceVisible", "answersMatch"] },
  { type: "Survey", cfg: { questions: [{ question: "How often do you buy online?", options: ["Daily", "Weekly", "Monthly", "Rarely"] },
      { question: "What matters most?", options: ["Price", "Quality", "Speed", "Support"] }] },
    evidence: { surveyAnswers: ["Weekly", "Price"] },
    checklist: ["allAnswered", "answersRelevant", "noSpam"] },
  { type: "App Testing", cfg: { appName: "E2E App", appLink: "https://example.com/app", platform: "Android",
      testSteps: ["Install app", "Sign up", "Open home"] },
    evidence: { summary: "Installed and tested signup and home, no crash found at all", device: "Redmi Note 13",
      rating: 4, files: ["/uploads/pulse/e2e-app.png"] },
    checklist: ["deviceGiven", "stepsDone", "feedbackClear", "screenshotClear"] },
];

async function main() {
  const db = await PGlite.create();
  const server = new PGLiteSocketServer({ db, port: DB_PORT, host: "127.0.0.1", maxConnections: 10 });
  await server.start();
  console.log("PGlite up, pushing schema...");
  await run("npx", ["drizzle-kit push --config=drizzle.config.js --force"]);
  const pool = new pg.Pool({ connectionString: DB_URL, max: 2 });
  const mkUser = async (email, first, kyc) => (await pool.query(
    `INSERT INTO users (email,password_hash,first_name,last_name,city,kyc_verified) VALUES ($1,'x',$2,'E2E','Chennai',$3) RETURNING id`,
    [email, first, kyc])).rows[0].id;
  const bizId = await mkUser("biz@e2e.invalid", "Biz", true);
  const workerId = await mkUser("worker@e2e.invalid", "Worker", true);
  // Business Pro owner: 4 active campaigns fit (Free limit is 3) and the
  // tiered service fee is 5% ON TOP (₹1,000 budget, Pro tier), paid by owner. Escrow per
  // campaign = 1000 reward + 50 fee = 1050; contributor gets full 1000.
  await pool.query(`CREATE TABLE IF NOT EXISTS pulse_subscriptions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id UUID, plan TEXT, amount_inr INT, status TEXT, starts_at TIMESTAMPTZ DEFAULT now(), expires_at TIMESTAMPTZ, created_at TIMESTAMPTZ DEFAULT now())`);
  await mkUser("amuthavananfl@gmail.com", "Founder", true); // admin-key actor lookup
  const bizTok = jwt.sign({ userId: bizId, type: "access" }, SECRET, { expiresIn: "1h" });
  const workerTok = jwt.sign({ userId: workerId, type: "access" }, SECRET, { expiresIn: "1h" });

  const app = spawn("npx", ["tsx", "src/index.ts"], { env, shell: true, stdio: "pipe" });
  let appLog = ""; app.stdout.on("data", d => appLog += d); app.stderr.on("data", d => appLog += d);
  try {
    for (let i = 0; i < 60; i++) {
      try { const r = await fetch(`http://127.0.0.1:${APP_PORT}/`); if (r.ok) break; } catch {}
      await new Promise(r => setTimeout(r, 1000));
      if (i === 59) throw new Error("app did not start\n" + appLog.slice(-3000));
    }
    console.log("app up");
    await api("GET", "/pulse/wallet", bizTok); // run ensureTables (one-time wallet reset) before funding
    await pool.query(`INSERT INTO freelance_wallets (user_id,balance) VALUES ($1,10000) ON CONFLICT (user_id) DO UPDATE SET balance=10000,bonus_balance=0`, [bizId]);
    await pool.query(`INSERT INTO pulse_subscriptions (user_id,plan,amount_inr,status,expires_at) VALUES ($1,'pro',999,'ACTIVE',now()+interval '30 days')`, [bizId]);
    await pool.query(`INSERT INTO freelance_wallets (user_id,balance) VALUES ($1,0) ON CONFLICT (user_id) DO UPDATE SET balance=0,bonus_balance=0`, [workerId]);
    let expectedWorker = 0, expectedBiz = 10000;
    for (const t of TYPES) {
      console.log("\n== " + t.type + " ==");
      const created = await api("POST", "/pulse/campaigns", bizTok, {
        business: "E2E Brand", title: `E2E ${t.type} campaign check`, description: "E2E full process verification campaign, do the checks and submit evidence.",
        type: t.type, reward: 1000, slots: 1, deadline, ...t.cfg });
      check("create campaign", created.status === 200 && created.data.campaignId, JSON.stringify(created.j).slice(0, 300));
      const campaignId = created.data.campaignId, missionId = created.data.id;
      const paid = await api("POST", `/pulse/campaigns/${campaignId}/pay`, bizTok, { method: "wallet" });
      expectedBiz -= 1050; // 1000 reward + 50 owner fee on top
      check("wallet pay into escrow", paid.status === 200 && paid.data.paid === true, JSON.stringify(paid.j).slice(0, 300));
      check("business wallet debited", Number(paid.data.walletBalance) === expectedBiz, `got ${paid.data.walletBalance} want ${expectedBiz}`);
      const esc = await pool.query(`SELECT escrow_inr,status,payment_status FROM pulse_missions WHERE id=$1`, [missionId]);
      check("escrow funded 1050 (reward+fee) + mission OPEN/PAID", Number(esc.rows[0].escrow_inr) === 1050 && esc.rows[0].status === "OPEN" && esc.rows[0].payment_status === "PAID", JSON.stringify(esc.rows[0]));
      const acc = await api("POST", `/pulse/missions/${missionId}/accept`, workerTok, {});
      check("worker accepts", acc.status === 200 && acc.data.id, JSON.stringify(acc.j).slice(0, 200));
      const sub = await api("POST", `/pulse/missions/${missionId}/submit`, workerTok, t.evidence);
      check("worker submits evidence", sub.status === 200 && sub.data.status === "IN_REVIEW", JSON.stringify(sub.j).slice(0, 300));
      const rev = await api("POST", `/pulse/submissions/${acc.data.id}/review`, bizTok,
        { approve: true, checklist: t.checklist, note: "Verified" });
      expectedWorker += 1000; // contributor receives the FULL reward
      check("approve credits full 1000, owner fee 50 (5% Pro on top)", rev.status === 200 && rev.data.credited === 1000 && rev.data.platformFee === 50 && rev.data.platformFeePct === 5,
        JSON.stringify(rev.j).slice(0, 300));
      const w = await api("GET", "/pulse/wallet", workerTok);
      check("worker wallet balance", Number(w.data.balance) === expectedWorker, `got ${w.data.balance} want ${expectedWorker}`);
      const esc2 = await pool.query(`SELECT escrow_inr FROM pulse_missions WHERE id=$1`, [missionId]);
      check("escrow drained", Number(esc2.rows[0].escrow_inr) === 0);
      const fee = await pool.query(`SELECT amount_inr FROM pulse_ledger WHERE mission_id=$1 AND kind='PLATFORM_FEE'`, [missionId]);
      check("platform fee ledger row 50", fee.rows.length === 1 && Number(fee.rows[0].amount_inr) === 50, JSON.stringify(fee.rows));
    }
    console.log("\n== balance reconcile + notifications + withdraw ==");
    const me = await api("GET", "/pulse/me", bizTok);
    const wallet = await api("GET", "/pulse/wallet", bizTok);
    const billing = await api("GET", "/pulse/business/billing", bizTok);
    const plan = await api("GET", "/pulse/business/plan", bizTok);
    const bals = [me.data.wallet?.balance, wallet.data.balance, billing.data.walletBalance, plan.data.walletBalance].map(Number);
    check("biz balance same in me/wallet/billing/plan = 5800", bals.every(b => b === 5800), bals.join(",")+" wallet="+JSON.stringify(wallet.j).slice(0,200)+" billing="+JSON.stringify(billing.j).slice(0,200));
    const notifs = await api("GET", "/pulse/notifications", workerTok);
    const ntext = JSON.stringify(notifs.data);
    check("worker notifications have rupee, no Rs/UUID", ntext.includes("1000") && !/\bRs\b/.test(ntext) &&
      !/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(ntext.replace(/"id":"[^"]+"/g, "")), ntext.slice(0, 400));
    const wd = await api("POST", "/pulse/wallet/withdraw", workerTok,
      { amount: 600, upiId: "worker@okaxis", idempotencyKey: "e2e-wd-1" });
    check("withdraw 600 requested (full, no fee)", wd.status === 200 && wd.data.status === "PENDING", JSON.stringify(wd.j).slice(0, 300));
    const w2 = await api("GET", "/pulse/wallet", workerTok);
    check("worker balance after withdraw = 3400 (4x1000 full reward - 600)", Number(w2.data.balance) === 3400, String(w2.data.balance));
    const confirm = await api("POST", `/pulse/admin/withdrawals/${wd.data.id}/confirm`, null, {},
      { "X-Admin-Key": "e2e-admin-key" });
    check("admin confirm paid", confirm.status === 200, JSON.stringify(confirm.j).slice(0, 300));
    const w3 = await api("GET", "/pulse/wallet", workerTok);
    check("payout completed, balance stays 3400", Number(w3.data.balance) === 3400 && Number(w3.data.payoutsCompleted) >= 1,
      JSON.stringify({ b: w3.data.balance, pc: w3.data.payoutsCompleted }));
    const search = await api("GET", "/pulse/search?q=E2E&type=all", workerTok);
    const people = search.data.users || [];
    check("search no duplicate people", new Set(people.map(u => u.id)).size === people.length, JSON.stringify(people).slice(0, 200));
  } finally {
    app.kill("SIGTERM"); await pool.end().catch(() => {});
    await server.stop().catch(() => {}); await db.close().catch(() => {});
  }
  console.log(`\nE2E RESULT: ${pass} pass, ${fail} fail`);
  process.exit(fail ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
