// Persist AskV quality review items (best-effort — never block chat).

import { and, eq } from "drizzle-orm";
import {
  db,
  assistantReviewItemsTable,
  assistantMessagesTable,
  assistantConversationsTable,
} from "@workspace/db";
import type { SessionPayload } from "../lib/session";
import {
  detectAutoQualityIssues,
  type AutoQualityContext,
  type ReviewCategory,
  type ReviewSource,
} from "./quality-rubric";

export interface RecordReviewArgs {
  assistantMessageId: number;
  conversationId: number;
  userMessageId: number | null;
  source: ReviewSource;
  category: ReviewCategory;
  autoRule?: string | null;
  userPrompt: string;
  assistantReply: string;
  userRole: string | null;
  reportedByUserId?: number | null;
  userComment?: string | null;
  detailJson?: Record<string, unknown>;
}

export async function insertReviewItem(args: RecordReviewArgs): Promise<number | null> {
  try {
    const [row] = await db
      .insert(assistantReviewItemsTable)
      .values({
        assistantMessageId: args.assistantMessageId,
        conversationId: args.conversationId,
        userMessageId: args.userMessageId,
        source: args.source,
        category: args.category,
        autoRule: args.autoRule ?? null,
        userPrompt: args.userPrompt.slice(0, 4000),
        assistantReply: args.assistantReply.slice(0, 8000),
        userRole: args.userRole,
        reportedByUserId: args.reportedByUserId ?? null,
        userComment: args.userComment?.slice(0, 2000) ?? null,
        detailJson: args.detailJson ?? {},
        status: "open",
      })
      .returning({ id: assistantReviewItemsTable.id });
    return row?.id ?? null;
  } catch (err: unknown) {
    const code =
      err && typeof err === "object" && "code" in err
        ? String((err as { code: unknown }).code)
        : "";
    if (code === "23505") return null;
    return null;
  }
}

export async function recordAutoQualitySignals(
  ctx: AutoQualityContext & {
    assistantMessageId: number;
    conversationId: number;
    userMessageId: number | null;
    userRole: string | null;
  },
): Promise<void> {
  const hits = detectAutoQualityIssues(ctx);
  for (const hit of hits) {
    await insertReviewItem({
      assistantMessageId: ctx.assistantMessageId,
      conversationId: ctx.conversationId,
      userMessageId: ctx.userMessageId,
      source: "auto_heuristic",
      category: hit.category,
      autoRule: hit.autoRule,
      userPrompt: ctx.userMessage,
      assistantReply: ctx.assistantReply,
      userRole: ctx.userRole,
      detailJson: {
        ...(hit.detail ?? {}),
        toolCalls: ctx.toolCalls.map((t) => ({
          name: t.name,
          input: t.input,
          outputPreview: t.output.slice(0, 400),
        })),
        refusal: ctx.refusal,
      },
    });
  }
}

export async function submitUserReviewReport(args: {
  session: SessionPayload;
  assistantMessageId: number;
  category: ReviewCategory;
  userComment?: string | null;
}): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  const [msg] = await db
    .select({
      id: assistantMessagesTable.id,
      role: assistantMessagesTable.role,
      content: assistantMessagesTable.content,
      conversationId: assistantMessagesTable.conversationId,
      createdAt: assistantMessagesTable.createdAt,
      toolCalls: assistantMessagesTable.toolCalls,
    })
    .from(assistantMessagesTable)
    .where(eq(assistantMessagesTable.id, args.assistantMessageId))
    .limit(1);

  if (!msg || msg.role !== "assistant") {
    return { ok: false, error: "Assistant message not found." };
  }

  const [conv] = await db
    .select({ userId: assistantConversationsTable.userId })
    .from(assistantConversationsTable)
    .where(eq(assistantConversationsTable.id, msg.conversationId))
    .limit(1);

  if (!conv || conv.userId !== args.session.userId) {
    return { ok: false, error: "Not allowed to review this message." };
  }

  const userRows = await db
    .select({ id: assistantMessagesTable.id, content: assistantMessagesTable.content })
    .from(assistantMessagesTable)
    .where(
      and(
        eq(assistantMessagesTable.conversationId, msg.conversationId),
        eq(assistantMessagesTable.role, "user"),
      ),
    )
    .orderBy(assistantMessagesTable.createdAt, assistantMessagesTable.id);

  let userMessageId: number | null = null;
  let userPrompt = "";
  for (const u of userRows) {
    if (u.id < msg.id) {
      userMessageId = u.id;
      userPrompt = u.content;
    }
  }

  const toolCalls = Array.isArray(msg.toolCalls)
    ? (msg.toolCalls as Array<{ name: string; input: unknown; output: string }>)
    : [];

  const id = await insertReviewItem({
    assistantMessageId: msg.id,
    conversationId: msg.conversationId,
    userMessageId,
    source: "user_report",
    category: args.category,
    userPrompt,
    assistantReply: msg.content,
    userRole: args.session.role ?? null,
    reportedByUserId: args.session.userId ?? null,
    userComment: args.userComment ?? null,
    detailJson: { toolCalls },
  });

  if (id == null) {
    return { ok: false, error: "Already reported this issue for this answer." };
  }
  return { ok: true, id };
}
