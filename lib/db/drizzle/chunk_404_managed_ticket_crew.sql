ALTER TABLE tickets ADD COLUMN IF NOT EXISTS managed_crew jsonb NOT NULL DEFAULT '[]'::jsonb;
