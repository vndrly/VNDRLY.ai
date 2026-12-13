import { guardAdditiveReplay } from "../../../scripts/guard-additive-replay.mjs";
import pg from "pg";
export const ticketRoutingStatements = [
  "ALTER TABLE tickets ADD COLUMN IF NOT EXISTS partner_tracking_number text",
  "ALTER TABLE work_types ADD COLUMN IF NOT EXISTS partner_catalog_code text",
  "ALTER TABLE tickets ADD COLUMN IF NOT EXISTS submission_routing jsonb",
  "ALTER TABLE vendor_partner_billing_settings ADD COLUMN IF NOT EXISTS ticket_routing_profile jsonb",
];
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
  await client.connect();
  await client.query(guardAdditiveReplay("BEGIN"));
  await client.query(guardAdditiveReplay("SET LOCAL lock_timeout = '5s'"));
  await client.query(
    guardAdditiveReplay("SET LOCAL statement_timeout = '30s'"),
  );
  for (const statement of ticketRoutingStatements)
    await client.query(guardAdditiveReplay(statement));
  await client.query(guardAdditiveReplay("COMMIT"));
  console.log("Ticket routing additive migration passed");
} finally {
  await client.end();
}
