import { describe, expect, it } from "vitest";
import { detectAutoQualityIssues } from "./quality-rubric";

describe("detectAutoQualityIssues", () => {
  it("flags navigation-only replies to data questions", () => {
    const hits = detectAutoQualityIssues({
      userMessage: "How many open tickets do we have?",
      assistantReply: "Open the Tracking page in the sidebar and filter by open status.",
      toolCalls: [],
      refusal: false,
    });
    expect(hits.some((h) => h.autoRule === "data_question_navigation_only")).toBe(true);
  });

  it("flags when reply claims no tool exists", () => {
    const hits = detectAutoQualityIssues({
      userMessage: "Summarize ticket 242",
      assistantReply:
        "I don't have a tool to fetch full ticket detail by ID yet — I can count tickets.",
      toolCalls: [],
      refusal: false,
    });
    expect(hits.some((h) => h.autoRule === "reply_claims_no_tool")).toBe(true);
  });

  it("flags tool errors in trace", () => {
    const hits = detectAutoQualityIssues({
      userMessage: "Summarize ticket 999",
      assistantReply: "That ticket isn't visible.",
      toolCalls: [
        {
          name: "query_ticket_summary",
          input: { ticketId: 999 },
          output: JSON.stringify({ error: "Ticket 999 not visible to your account." }),
        },
      ],
      refusal: false,
    });
    expect(hits.some((h) => h.autoRule === "tool_result_error")).toBe(true);
  });

  it("flags classify_refusal heuristic", () => {
    const hits = detectAutoQualityIssues({
      userMessage: "Show me vendor 2 invoices",
      assistantReply: "I can't access other vendors' billing data from here.",
      toolCalls: [],
      refusal: true,
    });
    expect(hits.some((h) => h.autoRule === "classify_refusal")).toBe(true);
  });
});
