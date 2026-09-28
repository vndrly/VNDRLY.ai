import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  runApplePublicDemoMigration,
  validateApplePublicDemoMigration,
} from "../apple-public-demo-migration.mjs";

const migrationUrl = new URL(
  "../../lib/db/drizzle/apple_public_demo_workspaces.sql",
  import.meta.url,
);

test("demo workspace migration is additive, guarded, and rerunnable", async () => {
  const migration = await readFile(migrationUrl, "utf8");
  const statements = validateApplePublicDemoMigration(migration);
  assert.ok(statements.length >= 12);
  for (const statement of statements) {
    assert.doesNotMatch(
      statement,
      /^(?:DROP|TRUNCATE|DELETE|UPDATE|INSERT|RENAME)\b/i,
    );
  }

  const executed = [];
  const client = { query: async (statement) => executed.push(statement) };
  await runApplePublicDemoMigration(client, migration);
  await runApplePublicDemoMigration(client, migration);
  assert.deepEqual(executed, [...statements, ...statements]);
});

test("migration creates workspace, session, audit, and scoped owner boundaries", async () => {
  const sql = validateApplePublicDemoMigration(
    await readFile(migrationUrl, "utf8"),
  ).join("\n");

  for (const table of [
    "demo_workspaces",
    "demo_workspace_sessions",
    "demo_workspace_cleanup_audit",
  ]) {
    assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS "${table}"`));
  }
  for (const table of ["users", "partners", "vendors"]) {
    assert.match(
      sql,
      new RegExp(
        `ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "demo_workspace_id" uuid`,
      ),
    );
  }
  assert.doesNotMatch(
    sql.match(/CREATE TABLE IF NOT EXISTS "demo_workspace_cleanup_audit"[\s\S]*?;/)?.[0] ?? "",
    /ON DELETE CASCADE/i,
  );
});

test("migration validator rejects unsafe or unguarded statements", () => {
  for (const unsafe of [
    "CREATE TABLE demo_bad (id uuid)",
    "CREATE INDEX demo_bad_idx ON demo_bad (id)",
    "DELETE FROM demo_workspaces",
    "ALTER TABLE users DROP COLUMN username",
  ]) {
    assert.throws(() => validateApplePublicDemoMigration(unsafe), /unsafe/i);
  }
});

test("API package and deployment workflow run the migration before restart", async () => {
  const apiPackage = JSON.parse(
    await readFile(
      new URL("../../artifacts/api-server/package.json", import.meta.url),
      "utf8",
    ),
  );
  assert.equal(
    apiPackage.scripts["migrate:apple-public-demo"],
    "node scripts/apply-apple-public-demo-migration.mjs",
  );

  const workflow = await readFile(
    new URL("../../.github/workflows/deploy-api.yml", import.meta.url),
    "utf8",
  );
  const migration = workflow.indexOf("run migrate:apple-public-demo");
  const restart = workflow.indexOf("systemctl restart vndrly-api");
  assert.ok(migration >= 0);
  assert.ok(restart > migration);
});
