import "../../../../scripts/load-env-local.mjs";
import { Pool } from "pg";
import { guardAdditiveReplay } from "../../../../scripts/guard-additive-replay.mjs";
const urls = [...new Set([process.env.DATABASE_URL, process.env.DEMO_DATABASE_URL].filter((value): value is string => Boolean(value)))];
if (!urls.length) throw Error("Database connection is not configured");
for (const connectionString of urls) {
  const pool = new Pool({ connectionString, connectionTimeoutMillis: 10000 });
  try {
    await pool.query("SET lock_timeout = '5s'");
    await pool.query(guardAdditiveReplay("ALTER TABLE invoice_lines ADD COLUMN IF NOT EXISTS precise_tax_rate numeric(24,9)"));
    console.log("Invoice tax precision column ready; existing data unchanged");
  } finally { await pool.end(); }
}
