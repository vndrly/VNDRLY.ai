export type AskVToolResultStatus = "success" | "failure" | "requires_confirmation";

export function classifyToolResult(output: string, mutating: boolean): AskVToolResultStatus {
  try {
    const parsed = JSON.parse(output) as {
      error?: unknown;
      requiresConfirmation?: unknown;
      ok?: unknown;
      status?: unknown;
      success?: unknown;
      canonicalApplied?: unknown;
      outcomeUnknown?: unknown;
    };
    if (parsed === null || typeof parsed !== "object") return "failure";
    if (Array.isArray(parsed)) return mutating ? "failure" : "success";
    if (parsed.outcomeUnknown === true || (typeof parsed.status === "number" && parsed.status >= 400)) return "failure";
    if (mutating && parsed.requiresConfirmation === true) return "requires_confirmation";
    if (parsed.error || parsed.ok === false || parsed.success === false || parsed.canonicalApplied === false || ["error", "failed", "failure", "rejected", "blocked", "conflict", "unavailable", "unknown", "outcome_unknown"].includes(String(parsed.status))) return "failure";
    if (mutating) {
      const record = parsed as Record<string, unknown>;
      const identity = ["id", "operationId", "taskId", "ticketId", "visitId", "messageId", "resourceId", "shiftId", "eventId", "invoiceId"].some(key => typeof record[key] === "string" || typeof record[key] === "number");
      const resource = ["resource", "task", "ticket", "visit", "asset", "receipt"].some(key => {
        const value = record[key];
        return value && typeof value === "object" && !Array.isArray(value) && ("id" in value || "operationId" in value);
      });
      if (parsed.ok !== true && parsed.success !== true && !identity && !resource) return "failure";
    }
  } catch {
    // An unreadable receipt cannot establish a saved action.
    return "failure";
  }
  return "success";
}

/** Audit failure is not proof that a write did not happen. Keep recovery separate. */
export function mutationResultOutcome(output: string): "saved" | "prepared" | "rejected" | "unavailable" | "outcome_unknown" {
  let result: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(output);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return "outcome_unknown";
    result = parsed as Record<string, unknown>;
  } catch { return "outcome_unknown"; }
  if (result.outcomeUnknown === true || ["unknown", "outcome_unknown"].includes(String(result.status)) ||
      (typeof result.status === "number" && result.status >= 500)) return "outcome_unknown";
  const status = classifyToolResult(output, true);
  if (status === "success") return "saved";
  if (status === "requires_confirmation") return "prepared";
  if (result.status === "unavailable") return "unavailable";
  if (result.error || result.ok === false || result.success === false || result.canonicalApplied === false ||
      ["error", "failed", "failure", "rejected", "blocked", "conflict"].includes(String(result.status)) ||
      (typeof result.status === "number" && result.status >= 400 && result.status < 500)) return "rejected";
  return "outcome_unknown";
}
