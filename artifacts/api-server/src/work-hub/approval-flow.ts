export class ApprovalFlowError extends Error {
  readonly status = 409;
  readonly code = "work_hub.invalid_operation";
}
export type ApprovalFlowStep = { id: string; stepOrder: number; approverUserId: number; decision: string | null };

/** Applies to human and assistant commands alike; status is derived from every required sign-off. */
export function approvalStepForActor(request: { mode: string; status: string }, steps: ApprovalFlowStep[], actorId: number, stepId?: string): ApprovalFlowStep {
  if (request.status !== "pending" || steps.some(step => step.decision === "rejected"))
    throw new ApprovalFlowError("This approval request is closed. Request review of the corrected revision.");
  if (!["ordered", "parallel"].includes(request.mode) || !steps.length || steps.some(step => step.decision !== null && !["approved", "rejected"].includes(step.decision)))
    throw new ApprovalFlowError("The approval route is incomplete. Ask its owner to review the route.");
  const pending = steps.filter(step => step.decision === null).sort((a, b) => a.stepOrder - b.stepOrder);
  const actorSteps = pending.filter(row => row.approverUserId === actorId);
  if (!stepId && actorSteps.length > 1) throw new ApprovalFlowError("Choose the approval role you are signing off.");
  const step = actorSteps.find(row => !stepId || row.id === stepId);
  if (!step) throw new ApprovalFlowError("You have no pending sign-off on this request.");
  if (request.mode === "ordered" && steps.some(row => row.stepOrder < step.stepOrder && row.decision !== "approved"))
    throw new ApprovalFlowError("An earlier approval stage must finish before your sign-off.");
  return step;
}
export function approvalFlowStatus(steps: Pick<ApprovalFlowStep, "decision">[]): "pending" | "approved" | "rejected" {
  if (steps.some(step => step.decision === "rejected")) return "rejected";
  return steps.length > 0 && steps.every(step => step.decision === "approved") ? "approved" : "pending";
}
