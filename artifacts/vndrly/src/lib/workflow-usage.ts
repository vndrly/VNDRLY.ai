export type WorkflowUsage = Record<string, number>;
const key = (scope: string) => `vndrly:workflow-usage:v1:${scope}`;
export const WORKFLOW_USAGE_CHANGED = "vndrly:workflow-usage-changed";
export function readWorkflowUsage(scope: string): WorkflowUsage {
  try {
    const raw = JSON.parse(localStorage.getItem(key(scope)) || "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw).filter(([, count]) => typeof count === "number" && Number.isSafeInteger(count) && count > 0)) as WorkflowUsage;
  } catch { return {}; }
}
export function recordWorkflowUse(scope: string, id: string) {
  if (!scope || !id) return;
  try {
    const usage = readWorkflowUsage(scope);
    usage[id] = Math.min((usage[id] ?? 0) + 1, Number.MAX_SAFE_INTEGER);
    localStorage.setItem(key(scope), JSON.stringify(usage));
    window.dispatchEvent(new CustomEvent(WORKFLOW_USAGE_CHANGED));
  } catch { /* Workflow execution remains available when browser storage is blocked. */ }
}
