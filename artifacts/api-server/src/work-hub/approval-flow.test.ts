import { expect, it } from "vitest";
import { approvalFlowStatus, approvalStepForActor } from "./approval-flow";
import { approvalRequestPayload } from "./assistant-payload-schemas";
const five = () => Array.from({ length: 5 }, (_, index) => ({ id: String(index), stepOrder: index + 1, approverUserId: index + 10, decision: null as string | null }));
it("requires all five internal sign-offs in order", () => {
  const steps = five(), request = { mode: "ordered", status: "pending" };
  expect(() => approvalStepForActor(request, steps, 14)).toThrow(/earlier/);
  for (const step of steps) {
    expect(approvalFlowStatus(steps)).toBe("pending");
    expect(approvalStepForActor(request, steps, step.approverUserId)).toBe(step);
    step.decision = "approved";
  }
  expect(approvalFlowStatus(steps)).toBe("approved");
});
it("permits parallel sign-offs but never treats one as completion", () => {
  const steps = five();
  expect(approvalStepForActor({ mode: "parallel", status: "pending" }, steps, 14).id).toBe("4");
  steps[4].decision = "approved";
  expect(approvalFlowStatus(steps)).toBe("pending");
});
it("stops a returned/rejected request and rejects unassigned or already-completed actors", () => {
  const steps = five(), request = { mode: "ordered", status: "pending" };
  expect(() => approvalStepForActor(request, steps, 99)).toThrow(/no pending/);
  steps[0].decision = "rejected";
  expect(approvalFlowStatus(steps)).toBe("rejected");
  expect(() => approvalStepForActor(request, steps, 11)).toThrow(/closed/);
  expect(approvalFlowStatus([])).toBe("pending");
});
it("retains five custom role and stamp labels and refuses ambiguous route definitions", () => {
  const stages = five().map(row => ({ key: `role-${row.id}`, label: `Internal role ${row.id}`, approverUserId: row.approverUserId, stampText: `Reviewed for role ${row.id}` }));
  const input = { subjectType: "ticket", subjectId: "42", subjectVersion: 2, mode: "ordered", stages };
  expect(approvalRequestPayload.parse(input).stages).toEqual(stages);
  expect(approvalRequestPayload.safeParse({ ...input, approverUserIds: [10] }).success).toBe(false);
  expect(approvalRequestPayload.safeParse({ ...input, stages: [stages[0], stages[0]] }).success).toBe(false);
});
it("requires an explicit role when the same person has two parallel sign-offs", () => {
  const steps = five(); steps[1].approverUserId = 10;
  expect(() => approvalStepForActor({ mode: "parallel", status: "pending" }, steps, 10)).toThrow(/Choose/);
  expect(approvalStepForActor({ mode: "parallel", status: "pending" }, steps, 10, "1").id).toBe("1");
  expect(() => approvalStepForActor({ mode: "parallel", status: "pending" }, steps, 11, "0")).toThrow(/no pending/);
});
