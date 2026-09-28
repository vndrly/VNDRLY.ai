import { pgTable, uuid, text, integer, timestamp, jsonb, bigserial, index, uniqueIndex } from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export type DemoAudience = "public" | "apple_review";
export type DemoWorkspaceStatus = "provisioning" | "active" | "cleaning" | "expired" | "failed";

export const demoWorkspacesTable = pgTable("demo_workspaces", {
  id: uuid("id").primaryKey().defaultRandom(), audience: text("audience").$type<DemoAudience>().notNull(),
  templateVersion: integer("template_version").notNull(), generation: integer("generation").notNull().default(1),
  status: text("status").$type<DemoWorkspaceStatus>().notNull(), ownerKeyHash: text("owner_key_hash"),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(), lastResetAt: timestamp("last_reset_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({ audienceStatusIdx: index("demo_workspaces_audience_status_idx").on(table.audience, table.status), expiresAtIdx: index("demo_workspaces_expires_at_idx").on(table.expiresAt), ownerGenerationUnique: uniqueIndex("demo_workspaces_owner_generation_unique").on(table.ownerKeyHash, table.generation) }));

export const demoWorkspaceSessionsTable = pgTable("demo_workspace_sessions", {
  id: uuid("id").primaryKey().defaultRandom(), workspaceId: uuid("workspace_id").notNull().references(() => demoWorkspacesTable.id, { onDelete: "restrict" }),
  userId: integer("user_id").notNull().references(() => usersTable.id, { onDelete: "restrict" }), status: text("status").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(), endedAt: timestamp("ended_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({ workspaceStatusIdx: index("demo_workspace_sessions_workspace_status_idx").on(table.workspaceId, table.status), userStatusIdx: index("demo_workspace_sessions_user_status_idx").on(table.userId, table.status) }));

export const demoWorkspaceCleanupAuditTable = pgTable("demo_workspace_cleanup_audit", {
  id: bigserial("id", { mode: "number" }).primaryKey(), workspaceId: uuid("workspace_id").notNull(), audience: text("audience").$type<DemoAudience>().notNull(),
  generation: integer("generation").notNull(), reason: text("reason").notNull(), rowCounts: jsonb("row_counts").$type<Record<string, number>>().notNull().default({}),
  result: text("result").notNull(), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({ workspaceIdx: index("demo_workspace_cleanup_audit_workspace_idx").on(table.workspaceId, table.createdAt) }));
