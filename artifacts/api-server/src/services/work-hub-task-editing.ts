import {
  db,
  usersTable,
  userOrgMembershipsTable,
  workHubTasksTable,
  workHubClientOperationsTable,
} from "@workspace/db";
import { and, eq } from "drizzle-orm";
import { validateAssistantSession } from "../assistant/chatgpt-grant-store";
import type { SessionPayload } from "../lib/session";
import { sessionCanSeeOwner } from "../work-hub/owner-boundary";
import { WorkHubAccessError } from "../work-hub/context-access";
import type { WorkHubCommandEnvelope } from "@workspace/api-zod";
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export async function authorizedEditableTask(
  session: SessionPayload,
  taskId: string,
  tx: Transaction,
) {
  if (!session.userId) throw new WorkHubAccessError("forbidden");
  await tx
    .select({ id: usersTable.id })
    .from(usersTable)
    .where(eq(usersTable.id, session.userId))
    .for("no key update");
  if (session.activeMembershipId)
    await tx
      .select({ id: userOrgMembershipsTable.id })
      .from(userOrgMembershipsTable)
      .where(eq(userOrgMembershipsTable.id, session.activeMembershipId))
      .for("share");
  const current = await validateAssistantSession(session, tx);
  const [task] = await tx
    .select()
    .from(workHubTasksTable)
    .where(eq(workHubTasksTable.id, taskId))
    .for("update");
  if (!task || !sessionCanSeeOwner(current, task.ownerOrgType, task.ownerOrgId))
    throw new WorkHubAccessError("not_found");
  if (
    task.assigneeUserId !== current.userId &&
    task.createdById !== current.userId &&
    current.role !== "admin" &&
    current.membershipRole !== "admin"
  )
    throw new WorkHubAccessError("forbidden");
  return task;
}
export async function readEditableTask(
  session: SessionPayload,
  taskId: string,
  operationId?: string,
) {
  return db.transaction(async (tx) => {
    const task = await authorizedEditableTask(session, taskId, tx);
    if (!operationId) return { task, canEdit: true };
    const [op] = await tx
      .select()
      .from(workHubClientOperationsTable)
      .where(
        and(
          eq(workHubClientOperationsTable.userId, session.userId!),
          eq(workHubClientOperationsTable.commandKind, "task.update"),
          eq(workHubClientOperationsTable.operationId, operationId),
        ),
      )
      .limit(1);
    if (!op) return { receipt: null };
    if(op.userId !== session.userId || op.commandKind !== "task.update" || op.operationId !== operationId) throw new WorkHubAccessError("forbidden");
    const resource = op.resultJson as Record<string, unknown> | null;
    if (
      op.ownerOrgType !== task.ownerOrgType ||
      op.ownerOrgId !== task.ownerOrgId ||
      resource?.id !== taskId || resource.ownerOrgType !== task.ownerOrgType || resource.ownerOrgId !== task.ownerOrgId ||
      !op.appliedAt
    )
      throw new WorkHubAccessError("forbidden");
    return {
      receipt: {
        operationId,
        appliedAt: op.appliedAt.toISOString(),
        replayed: true,
        resource,
      },
    };
  });
}
export async function authorizeTaskEditCommand(
  session: SessionPayload,
  taskId: string,
  envelope: WorkHubCommandEnvelope<unknown>,
  tx: Transaction,
) {
  const task = await authorizedEditableTask(session, taskId, tx);
  if (
    task.ownerOrgType !== envelope.owner.type ||
    task.ownerOrgId !== envelope.owner.id
  )
    throw new WorkHubAccessError("forbidden");
  const [prior] = await tx
    .select()
    .from(workHubClientOperationsTable)
    .where(
      and(
        eq(workHubClientOperationsTable.userId, session.userId!),
        eq(workHubClientOperationsTable.commandKind, "task.update"),
        eq(workHubClientOperationsTable.operationId, envelope.operationId),
      ),
    )
    .limit(1);
  if (!prior) return;
  if(prior.userId !== session.userId || prior.commandKind !== "task.update" || prior.operationId !== envelope.operationId) throw new WorkHubAccessError("forbidden");
  const result = prior.resultJson as Record<string, unknown> | null,
    payload = envelope.payload as Record<string, unknown>;
  if (
    !result ||
    result.id !== taskId ||
    result.version !== Number(envelope.expectedVersion) + 1 ||
    prior.ownerOrgType !== envelope.owner.type ||
    prior.ownerOrgId !== envelope.owner.id
  )
    throw new WorkHubAccessError("forbidden");
  for (const key of [
    "title",
    "description",
    "assigneeUserId",
    "priority",
    "status",
    "dueAt",
  ] as const) {
    const value =
      key === "status" && payload.action === "cancel"
        ? "cancelled"
        : payload[key];
    if (value === undefined) continue;
    const saved =
      key === "dueAt" && result[key] != null
        ? new Date(String(result[key])).toISOString()
        : result[key];
    const requested =
      key === "dueAt" && value != null
        ? new Date(String(value)).toISOString()
        : value;
    if (saved !== requested) throw new WorkHubAccessError("forbidden");
  }
}
