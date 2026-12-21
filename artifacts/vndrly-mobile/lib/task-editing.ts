import { z } from "zod/v4";
export const editableTaskSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  description: z.string().nullable(),
  assigneeUserId: z.number().int().positive().nullable(),
  dueAt: z.iso.datetime().nullable(),
  priority: z.enum(["low", "normal", "high", "urgent"]),
  status: z.enum(["open", "in_progress", "completed", "cancelled"]),
  version: z.number().int().positive(),
  ownerOrgType: z.enum(["vendor", "partner"]),
  ownerOrgId: z.number().int().positive(),
});
const payload = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().max(20000).nullable(),
    assigneeUserId: z.number().int().positive().nullable(),
    dueAt: z.iso.datetime().nullable(),
    priority: z.enum(["low", "normal", "high", "urgent"]),
    status: z.enum(["open", "in_progress", "completed", "cancelled"]),
  })
  .strict();
export const taskEditAttemptSchema = z
  .object({
    actorUserId: z.number().int().positive(),
    taskId: z.uuid(),
    fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    body: z
      .object({
        operationId: z.uuid(),
        owner: z
          .object({
            type: z.enum(["vendor", "partner"]),
            id: z.number().int().positive(),
          })
          .strict(),
        context: z
          .object({
            kind: z.literal("organization"),
            id: z.number().int().positive(),
          })
          .strict(),
        expectedVersion: z.number().int().positive(),
        payload,
      })
      .strict(),
  })
  .strict();
export type TaskEditAttempt = z.infer<typeof taskEditAttemptSchema>;
export function taskEditFingerprintValues(
  attempt: Pick<TaskEditAttempt, "actorUserId" | "taskId" | "body">,
) {
  return JSON.stringify({
    actorUserId: attempt.actorUserId,
    taskId: attempt.taskId,
    body: attempt.body,
  });
}
export class TaskEditConflict extends Error {
  constructor() {
    super("version_conflict");
  }
}
export function verifyTaskEditReceipt(raw: unknown, attempt: TaskEditAttempt) {
  const receipt = z
    .object({
      operationId: z.uuid(),
      appliedAt: z.iso.datetime(),
      replayed: z.boolean(),
      resource: editableTaskSchema,
    })
    .parse(raw);
  const t = receipt.resource,
    p = attempt.body.payload;
  if (
    receipt.operationId !== attempt.body.operationId ||
    t.id !== attempt.taskId ||
    t.version !== attempt.body.expectedVersion + 1 ||
    t.ownerOrgType !== attempt.body.owner.type ||
    t.ownerOrgId !== attempt.body.owner.id ||
    Object.entries(p).some(
      ([k, v]) =>
        (k === "dueAt" && v !== null
          ? new Date(t.dueAt!).toISOString()
          : t[k as keyof typeof t]) !== v,
    )
  )
    throw Error("receipt_mismatch");
  return receipt;
}
export async function executeTaskEdit(
  attempt: TaskEditAttempt,
  request: (
    path: string,
    method: "GET" | "PATCH",
    body?: unknown,
  ) => Promise<unknown>,
  current: () => boolean,
  hash: (value: string) => Promise<string>,
) {
  taskEditAttemptSchema.parse(attempt);
  if ((await hash(taskEditFingerprintValues(attempt))) !== attempt.fingerprint)
    throw Error("invalid_attempt");
  if (!current()) throw Error("context_changed");
  const path = `/api/work-hub/tasks/${attempt.taskId}`;
  const readback = z
    .object({ receipt: z.unknown().nullable() })
    .parse(
      await request(`${path}/operations/${attempt.body.operationId}`, "GET"),
    );
  if (!current()) throw Error("context_changed");
  if (readback.receipt !== null)
    return verifyTaskEditReceipt(readback.receipt, attempt);
  const fresh = z
    .object({ task: editableTaskSchema, canEdit: z.literal(true) })
    .parse(await request(`${path}/edit`, "GET"));
  if (!current()) throw Error("context_changed");
  if (
    fresh.task.id !== attempt.taskId ||
    fresh.task.ownerOrgType !== attempt.body.owner.type ||
    fresh.task.ownerOrgId !== attempt.body.owner.id
  )
    throw Error("context_changed");
  if (fresh.task.version !== attempt.body.expectedVersion) {
    const latest = z
      .object({ receipt: z.unknown().nullable() })
      .parse(
        await request(`${path}/operations/${attempt.body.operationId}`, "GET"),
      );
    if (!current()) throw Error("context_changed");
    if (latest.receipt !== null)
      return verifyTaskEditReceipt(latest.receipt, attempt);
    throw new TaskEditConflict();
  }
  const saved = await request(path, "PATCH", attempt.body);
  if (!current()) throw Error("context_changed");
  return verifyTaskEditReceipt(saved, attempt);
}
