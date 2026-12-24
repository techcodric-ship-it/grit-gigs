#!/usr/bin/env node
// Move legacy sensitive files (KYC / resumes / GritScore proof) out of the
// PUBLIC Supabase bucket onto local disk, point the DB at the local
// auth-checked /uploads path, then delete the bucket object. After this,
// an already-copied direct bucket URL stops working.
//
// Dry-run by default (lists what would move, changes nothing):
//   node scripts/migrate-sensitive-from-supabase.mjs
// Apply:
//   node scripts/migrate-sensitive-from-supabase.mjs --apply
// Also delete bucket objects in kyc/ + resumes/ that no DB row references
// (gritscore/ orphans are only reported — card photos live there too):
//   node scripts/migrate-sensitive-from-supabase.mjs --apply --delete-orphans
//
// Required env (server .env): DATABASE_URL, SUPABASE_URL,
// SUPABASE_SERVICE_ROLE_KEY (service role — anon key cannot delete).
// Run on the server, from the repo root, so files land in ./uploads.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";

const APPLY = process.argv.includes("--apply");
const DELETE_ORPHANS = process.argv.includes("--delete-orphans");
const BUCKET = "uploads";
const SENSITIVE_RE = /\/storage\/v1\/object\/public\/uploads\/(kyc|resumes|gritscore)\/([A-Za-z0-9._/-]+)$/;

for (const key of ["DATABASE_URL", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]) {
  if (!process.env[key]) {
    console.error(`Missing ${key} in env. Aborting (nothing changed).`);
    process.exit(1);
  }
}

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });

// DB columns that may hold a legacy public-bucket sensitive URL.
const TARGETS = [
  { table: "kyc_documents", column: "file_url" },
  { table: "users", column: "resume_url" },
  { table: "gritscore_items", column: "proof_file_url" },
];

async function main() {
  await db.connect();
  console.log(APPLY ? "APPLY mode" : "DRY-RUN (pass --apply to change anything)");

  const referenced = new Set(); // bucket paths referenced by any DB row
  let moved = 0, failed = 0;

  for (const { table, column } of TARGETS) {
    const { rows } = await db.query(
      `SELECT id, ${column} AS url FROM ${table} WHERE ${column} LIKE '%/storage/v1/object/public/uploads/%'`,
    );
    for (const row of rows) {
      const m = SENSITIVE_RE.exec(row.url);
      if (!m) continue;
      const [, kind, rest] = m;
      const bucketPath = `${kind}/${rest}`;
      referenced.add(bucketPath);
      const base = path.basename(rest).replace(/[^A-Za-z0-9._-]/g, "_");
      const localName = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}-${base}`;
      const localUrl = `/uploads/${kind}/${localName}`;
      console.log(`${table}.${column} ${row.id}: ${bucketPath} -> ${localUrl}`);
      if (!APPLY) continue;
      try {
        const { data, error } = await supabase.storage.from(BUCKET).download(bucketPath);
        if (error || !data) throw new Error(error?.message || "download failed");
        const dir = path.join(process.cwd(), "uploads", kind);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, localName), Buffer.from(await data.arrayBuffer()));
        await db.query(`UPDATE ${table} SET ${column} = $1 WHERE id = $2`, [localUrl, row.id]);
        const { error: delErr } = await supabase.storage.from(BUCKET).remove([bucketPath]);
        if (delErr) {
          console.warn(`  moved + DB updated, but bucket delete failed: ${delErr.message} (delete ${bucketPath} manually)`);
        }
        moved++;
      } catch (err) {
        failed++;
        console.error(`  FAILED: ${err.message} (row left unchanged)`);
      }
    }
  }

  // Orphans: bucket objects under sensitive folders no DB row references.
  // Card photos are DB-referenced via gritscore_scans.photo_url, so include
  // those in the referenced set before judging gritscore/ orphans.
  const { rows: photos } = await db.query(
    `SELECT photo_url AS url FROM gritscore_scans WHERE photo_url LIKE '%/storage/v1/object/public/uploads/%'`,
  );
  for (const r of photos) {
    const m = SENSITIVE_RE.exec(r.url);
    if (m) referenced.add(`${m[1]}/${m[2]}`);
  }
  for (const kind of ["kyc", "resumes", "gritscore"]) {
    const { data: objects, error } = await supabase.storage.from(BUCKET).list(kind, { limit: 1000 });
    if (error) { console.warn(`list ${kind}/ failed: ${error.message}`); continue; }
    for (const obj of objects ?? []) {
      const bucketPath = `${kind}/${obj.name}`;
      if (referenced.has(bucketPath)) continue;
      console.log(`orphan: ${bucketPath}${kind === "gritscore" ? " (report only — may be a card photo)" : ""}`);
      if (APPLY && DELETE_ORPHANS && kind !== "gritscore") {
        const { error: delErr } = await supabase.storage.from(BUCKET).remove([bucketPath]);
        console.log(delErr ? `  delete failed: ${delErr.message}` : "  deleted");
      }
    }
  }

  console.log(`Done. moved=${moved} failed=${failed}${APPLY ? "" : " (dry-run)"}`);
  await db.end();
}

main().catch(async (err) => {
  console.error(err);
  try { await db.end(); } catch { /* already closed */ }
  process.exit(1);
});
