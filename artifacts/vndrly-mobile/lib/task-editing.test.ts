import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  executeTaskEdit,
  verifyTaskEditReceipt,
  taskEditFingerprintValues,
  type TaskEditAttempt,
} from "./task-editing";
const id = "11111111-1111-4111-8111-111111111111";
const attempt: TaskEditAttempt = {
  fingerprint: "0".repeat(64),
  actorUserId: 4,
  taskId: id,
  body: {
    operationId: "22222222-2222-4222-8222-222222222222",
    owner: { type: "vendor", id: 8 },
    context: { kind: "organization", id: 8 },
    expectedVersion: 2,
    payload: {
      title: "Reviewed",
      description: "Details",
      assigneeUserId: 4,
      dueAt: null,
      priority: "high",
      status: "in_progress",
    },
  },
};
const digest = async (s: string) =>
  createHash("sha256").update(s).digest("hex");
attempt.fingerprint = createHash("sha256")
  .update(taskEditFingerprintValues(attempt))
  .digest("hex");
const task = {
  id,
  ...attempt.body.payload,
  version: 2,
  ownerOrgType: "vendor",
  ownerOrgId: 8,
};
const receipt = {
  operationId: attempt.body.operationId,
  appliedAt: "2026-10-07T10:00:00Z",
  replayed: false,
  resource: { ...task, version: 3 },
};
describe("ordinary task editing", () => {
  it("rejects changed persisted command before any request", async () => {
    const request = vi.fn();
    await expect(
      executeTaskEdit(
        {
          ...attempt,
          body: {
            ...attempt.body,
            payload: { ...attempt.body.payload, title: "Not reviewed" },
          },
        },
        request,
        () => true,
        digest,
      ),
    ).rejects.toThrow("invalid_attempt");
    expect(request).not.toHaveBeenCalled();
  });
  it("reads exact receipt and current version before writing unchanged reviewed command", async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce({ receipt: null })
      .mockResolvedValueOnce({ task, canEdit: true })
      .mockResolvedValueOnce(receipt);
    expect(await executeTaskEdit(attempt, request, () => true, digest)).toEqual(
      receipt,
    );
    expect(request.mock.calls.map((c) => c[1])).toEqual([
      "GET",
      "GET",
      "PATCH",
    ]);
    expect(request.mock.calls[2][2]).toEqual(attempt.body);
  });
  it("recovers a saved receipt without another write and refuses substituted fields", async () => {
    const request = vi.fn().mockResolvedValue({ receipt });
    await executeTaskEdit(attempt, request, () => true, digest);
    expect(request).toHaveBeenCalledTimes(1);
    expect(() =>
      verifyTaskEditReceipt(
        { ...receipt, resource: { ...receipt.resource, assigneeUserId: 9 } },
        attempt,
      ),
    ).toThrow();
  });
  it("retains uncertainty on denied readback and does not write changed version or account", async () => {
    const denied = vi.fn().mockRejectedValue(Error("403"));
    await expect(
      executeTaskEdit(attempt, denied, () => true, digest),
    ).rejects.toThrow();
    expect(denied).toHaveBeenCalledTimes(1);
    const changed = vi
      .fn()
      .mockResolvedValueOnce({ receipt: null })
      .mockResolvedValueOnce({ task: { ...task, version: 4 }, canEdit: true })
      .mockResolvedValueOnce({ receipt: null });
    await expect(
      executeTaskEdit(attempt, changed, () => true, digest),
    ).rejects.toThrow("version_conflict");
    expect(changed).toHaveBeenCalledTimes(3);
    const account = vi.fn();
    await expect(
      executeTaskEdit(attempt, account, () => false, digest),
    ).rejects.toThrow();
    expect(account).not.toHaveBeenCalled();
  });
});
