import { readFile } from "node:fs/promises";
import pg from "pg";
const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) throw new Error("DATABASE_URL is required");
const client = new pg.Client({ connectionString: databaseUrl });
try {
  await client.connect();
  await client.query(await readFile(new URL("../../../lib/db/drizzle/chunk_404_managed_ticket_crew.sql", import.meta.url), "utf8"));
  process.stdout.write("Managed ticket crew migration passed\n");
} finally { await client.end().catch(() => undefined); }
