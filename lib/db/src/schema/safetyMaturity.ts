import { pgTable, text, integer, jsonb, primaryKey } from "drizzle-orm/pg-core";
export const safetyMaturityAssessmentsTable = pgTable("safety_maturity_assessments", {
  orgType: text("org_type").notNull(),
  orgId: integer("org_id").notNull(),
  assessment: jsonb("assessment").notNull(),
  rubricState: jsonb("rubric_state"),
  rubricHistory: jsonb("rubric_history").notNull().default([]),
  rubricRevision: integer("rubric_revision").notNull().default(0),
}, table => [primaryKey({ columns: [table.orgType, table.orgId] })]);
