// AskV answer-quality rubric — shared taxonomy for user reports and
// auto-detected review queue items. Admins triage from the dashboard
// card and /admin/assistant-reviews.

import { isDataTool } from "./data-tools";
import { looksLikeDataQuestion } from "./knowledge";

export const REVIEW_SOURCES = ["user_report", "auto_heuristic"] as const;
export type ReviewSource = (typeof REVIEW_SOURCES)[number];

export const REVIEW_STATUSES = ["open", "reviewed", "incorporated", "dismissed"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const REVIEW_CATEGORIES = [
  "wrong_fact_or_number",
  "navigation_not_data",
  "no_tool_when_needed",
  "tool_error_or_empty",
  "unhelpful_vague",
  "wrong_scope_or_refusal",
  "language_or_tone",
  "stream_or_truncated",
  "other",
] as const;
export type ReviewCategory = (typeof REVIEW_CATEGORIES)[number];

export const REVIEW_CATEGORY_META: Record<
  ReviewCategory,
  { label: string; hint: string }
> = {
  wrong_fact_or_number: {
    label: "Wrong fact or number",
    hint: "Answer stated incorrect data, counts, IDs, or made up numbers.",
  },
  navigation_not_data: {
    label: "Navigation instead of data",
    hint: "Told me where to click instead of looking up the answer.",
  },
  no_tool_when_needed: {
    label: "Missing tool lookup",
    hint: "Should have queried the database but didn't (or said it can't).",
  },
  tool_error_or_empty: {
    label: "Data lookup failed / empty",
    hint: "Tool returned an error, zero rows, or couldn't find the ticket.",
  },
  unhelpful_vague: {
    label: "Unhelpful or vague",
    hint: "Didn't really answer the question or was too generic.",
  },
  wrong_scope_or_refusal: {
    hint: "Incorrectly refused, wrong org scope, or blocked something I can access.",
    label: "Wrong scope or refusal",
  },
  language_or_tone: {
    label: "Language or tone",
    hint: "Wrong language, rude tone, or confusing phrasing.",
  },
  stream_or_truncated: {
    label: "Cut off or error",
    hint: "Reply was truncated, errored, or stopped mid-answer.",
  },
  other: {
    label: "Other",
    hint: "Something else — describe in the comment box.",
  },
};

const DATA_TOOL_SET = new Set([
  "query_tickets",
  "query_ticket_summary",
  "query_ticket_audit_trail",
  "query_ticket_line_items",
  "query_ticket_comments",
  "query_gps_trail",
  "query_field_metrics",
  "query_vendor_performance",
  "query_visits",
  "query_invoice_summary",
  "lookup_open_tickets",
  "lookup_open_invoices",
]);

const NAVIGATION_RE =
  /\b(click|navigate|go to|open the|take you to|sidebar|filter by|deep.?link|\/tickets|\/invoices|\/dashboard)\b/i;

const NO_TOOL_RE =
  /\b(don'?t have a tool|no tool to|can'?t retrieve|cannot fetch|not able to (?:pull|fetch|retrieve)|unable to (?:pull|fetch|get))\b/i;

export interface AutoQualityHit {
  category: ReviewCategory;
  autoRule: string;
  detail?: Record<string, unknown>;
}

export interface AutoQualityContext {
  userMessage: string;
  assistantReply: string;
  toolCalls: Array<{ name: string; input: unknown; output: string }>;
  refusal: boolean;
}

/** Detect automatic review-queue candidates for one assistant turn. */
export function detectAutoQualityIssues(ctx: AutoQualityContext): AutoQualityHit[] {
  const hits: AutoQualityHit[] = [];
  const seen = new Set<string>();
  const add = (hit: AutoQualityHit) => {
    const key = `${hit.category}:${hit.autoRule}`;
    if (seen.has(key)) return;
    seen.add(key);
    hits.push(hit);
  };

  const dataQuestion = looksLikeDataQuestion(ctx.userMessage);
  const usedDataTool = ctx.toolCalls.some((t) => DATA_TOOL_SET.has(t.name) || isDataTool(t.name));
  const toolErrors = ctx.toolCalls.filter((t) => {
    try {
      const parsed = JSON.parse(t.output) as { error?: unknown };
      return parsed?.error != null;
    } catch {
      return /"error"\s*:/.test(t.output);
    }
  });

  if (ctx.refusal) {
    add({
      category: "wrong_scope_or_refusal",
      autoRule: "classify_refusal",
      detail: { refusalHeuristic: true },
    });
  }

  if (NO_TOOL_RE.test(ctx.assistantReply)) {
    add({
      category: "no_tool_when_needed",
      autoRule: "reply_claims_no_tool",
    });
  }

  if (dataQuestion && !usedDataTool && NAVIGATION_RE.test(ctx.assistantReply)) {
    add({
      category: "navigation_not_data",
      autoRule: "data_question_navigation_only",
      detail: { dataQuestion: true },
    });
  }

  if (dataQuestion && ctx.toolCalls.length === 0 && !ctx.refusal) {
    add({
      category: "no_tool_when_needed",
      autoRule: "data_question_no_tools_called",
    });
  }

  if (toolErrors.length > 0) {
    add({
      category: "tool_error_or_empty",
      autoRule: "tool_result_error",
      detail: {
        tools: toolErrors.map((t) => ({ name: t.name, output: t.output.slice(0, 500) })),
      },
    });
  }

  if (
    dataQuestion &&
    usedDataTool &&
    toolErrors.length === ctx.toolCalls.filter((t) => isDataTool(t.name) || DATA_TOOL_SET.has(t.name)).length &&
    toolErrors.length > 0
  ) {
    add({
      category: "tool_error_or_empty",
      autoRule: "all_data_tools_errored",
    });
  }

  return hits;
}

export function isReviewCategory(raw: unknown): raw is ReviewCategory {
  return typeof raw === "string" && (REVIEW_CATEGORIES as readonly string[]).includes(raw);
}

export function isReviewStatus(raw: unknown): raw is ReviewStatus {
  return typeof raw === "string" && (REVIEW_STATUSES as readonly string[]).includes(raw);
}
