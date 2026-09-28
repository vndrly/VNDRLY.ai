import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { runApplePublicDemoMigration } from "../../../scripts/apple-public-demo-migration.mjs";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) throw new Error("DATABASE_URL is required for the Apple/public demo migration");
const migrationPath = fileURLToPath(new URL("../../../lib/db/drizzle/apple_public_demo_workspaces.sql", import.meta.url));
const client = new pg.Client({ connectionString: databaseUrl });
try {
  await client.connect();
  await runApplePublicDemoMigration(client, await readFile(migrationPath, "utf8"));
  process.stdout.write("Apple/public demo workspace migration passed\n");
} finally {
  await client.end().catch(() => undefined);
}
