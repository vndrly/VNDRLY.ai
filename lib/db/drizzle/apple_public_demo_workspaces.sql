CREATE TABLE IF NOT EXISTS "demo_workspaces" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "audience" text NOT NULL,
  "template_version" integer NOT NULL,
  "generation" integer NOT NULL DEFAULT 1,
  "status" text NOT NULL,
  "owner_key_hash" text,
  "expires_at" timestamptz NOT NULL,
  "last_reset_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "demo_workspaces_audience_status_idx" ON "demo_workspaces" ("audience", "status");
CREATE INDEX IF NOT EXISTS "demo_workspaces_expires_at_idx" ON "demo_workspaces" ("expires_at");
CREATE UNIQUE INDEX IF NOT EXISTS "demo_workspaces_owner_generation_unique" ON "demo_workspaces" ("owner_key_hash", "generation") WHERE "owner_key_hash" IS NOT NULL;
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "demo_workspace_id" uuid REFERENCES "demo_workspaces"("id") ON DELETE RESTRICT;
ALTER TABLE "partners" ADD COLUMN IF NOT EXISTS "demo_workspace_id" uuid REFERENCES "demo_workspaces"("id") ON DELETE RESTRICT;
ALTER TABLE "vendors" ADD COLUMN IF NOT EXISTS "demo_workspace_id" uuid REFERENCES "demo_workspaces"("id") ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS "users_demo_workspace_id_idx" ON "users" ("demo_workspace_id") WHERE "demo_workspace_id" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "partners_demo_workspace_id_idx" ON "partners" ("demo_workspace_id") WHERE "demo_workspace_id" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "vendors_demo_workspace_id_idx" ON "vendors" ("demo_workspace_id") WHERE "demo_workspace_id" IS NOT NULL;
CREATE TABLE IF NOT EXISTS "demo_workspace_sessions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "workspace_id" uuid NOT NULL REFERENCES "demo_workspaces"("id") ON DELETE RESTRICT,
  "user_id" integer NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "status" text NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "ended_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "demo_workspace_sessions_workspace_status_idx" ON "demo_workspace_sessions" ("workspace_id", "status");
CREATE INDEX IF NOT EXISTS "demo_workspace_sessions_user_status_idx" ON "demo_workspace_sessions" ("user_id", "status");
CREATE TABLE IF NOT EXISTS "demo_workspace_cleanup_audit" (
  "id" bigserial PRIMARY KEY,
  "workspace_id" uuid NOT NULL,
  "audience" text NOT NULL,
  "generation" integer NOT NULL,
  "reason" text NOT NULL,
  "row_counts" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "result" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "demo_workspace_cleanup_audit_workspace_idx" ON "demo_workspace_cleanup_audit" ("workspace_id", "created_at");
