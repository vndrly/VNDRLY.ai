import {
  pgTable,
  serial,
  integer,
  text,
  jsonb,
  timestamp,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { assistantConversationsTable } from "./assistantConversations";
import { assistantMessagesTable } from "./assistantMessages";
import { usersTable } from "./users";

/** Admin review queue for AskV answer quality (user reports + auto heuristics). */
export const assistantReviewItemsTable = pgTable(
  "assistant_review_items",
  {
    id: serial("id").primaryKey(),
    assistantMessageId: integer("assistant_message_id")
      .notNull()
      .references(() => assistantMessagesTable.id, { onDelete: "cascade" }),
    conversationId: integer("conversation_id")
      .notNull()
      .references(() => assistantConversationsTable.id, { onDelete: "cascade" }),
    userMessageId: integer("user_message_id").references(() => assistantMessagesTable.id, {
      onDelete: "set null",
    }),
    /** user_report | auto_heuristic */
    source: text("source").notNull(),
    /** Rubric category — see assistant/quality-rubric.ts */
    category: text("category").notNull(),
    /** Which auto rule fired, when source=auto_heuristic */
    autoRule: text("auto_rule"),
    /** open | reviewed | incorporated | dismissed */
    status: text("status").notNull().default("open"),
    userComment: text("user_comment"),
    adminNotes: text("admin_notes"),
    userPrompt: text("user_prompt").notNull().default(""),
    assistantReply: text("assistant_reply").notNull().default(""),
    userRole: text("user_role"),
    detailJson: jsonb("detail_json").$type<Record<string, unknown>>().default(sql`'{}'::jsonb`),
    reportedByUserId: integer("reported_by_user_id").references(() => usersTable.id, {
      onDelete: "set null",
    }),
    reviewedByUserId: integer("reviewed_by_user_id").references(() => usersTable.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    idxStatusCreated: index("assistant_review_items_status_created_idx").on(
      t.status,
      t.createdAt,
    ),
    idxConv: index("assistant_review_items_conv_idx").on(t.conversationId),
    // One user report per category per assistant message.
    uniqUserReport: uniqueIndex("assistant_review_items_user_report_uniq")
      .on(t.assistantMessageId, t.category, t.reportedByUserId)
      .where(sql`${t.source} = 'user_report'`),
    // One auto flag per rule per assistant message.
    uniqAuto: uniqueIndex("assistant_review_items_auto_uniq")
      .on(t.assistantMessageId, t.autoRule)
      .where(sql`${t.source} = 'auto_heuristic'`),
  }),
);

export type AssistantReviewItem = typeof assistantReviewItemsTable.$inferSelect;
export type AssistantReviewItemInsert = typeof assistantReviewItemsTable.$inferInsert;
