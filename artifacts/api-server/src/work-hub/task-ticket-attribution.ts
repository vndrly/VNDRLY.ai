import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { db, siteLocationsTable, ticketsTable, ticketStatusHistoryTable, workHubTaskEventsTable, workHubTasksTable } from "@workspace/db";
import { z } from "zod/v4";
import { canReadTicket } from "../lib/field-ticket-access";
import type { SessionPayload } from "../lib/session";
import type { WorkHubOwner } from "@workspace/api-zod";
import { ChangeOverError } from "../services/gate-change-over";
import { WorkHubAccessError } from "./context-access";
import { sessionCanSeeOwner } from "./owner-boundary";
import { canManageTaskAssignments } from "./task-assignment";

type Database = Omit<typeof db, "$client">;
type Task = typeof workHubTasksTable.$inferSelect;
export const taskTicketEventType = "ticket.linked";
export const taskTicketAttributionPayload = z.object({ ticketId: z.number().int().positive().max(2147483647), minutesWorked: z.number().int().nonnegative() });
const editableStatuses = new Set(["draft", "initiated", "in_progress", "pending_review", "kicked_back"]);
const submittedStatuses = ["submitted", "approved", "awaiting_payment", "funds_dispersed"];

export const taskTicketNumber = z.string().trim().regex(/^(?:V-|#)?\d+$/i).transform(value => Number(value.replace(/^(?:V-|#)/i, ""))).pipe(taskTicketAttributionPayload.shape.ticketId);

export function assertCanLinkTask(session: SessionPayload, task: Task | undefined): asserts task is Task {
  if (!task || !sessionCanSeeOwner(session, task.ownerOrgType, task.ownerOrgId)) throw new WorkHubAccessError("not_found");
  if (!session.userId || !canManageTaskAssignments(session) && task.assigneeUserId !== session.userId && task.createdById !== session.userId && task.gateHopper?.completedById !== session.userId) {
    throw new WorkHubAccessError("forbidden");
  }
}

export async function readTaskLinkTicket(database: Database, session: SessionPayload, task: Task, ticketId: number) {
  const [ticket] = await database.select({ id: ticketsTable.id, vendorId: ticketsTable.vendorId, partnerId: siteLocationsTable.partnerId, siteName: siteLocationsTable.name }).from(ticketsTable)
    .innerJoin(siteLocationsTable, eq(siteLocationsTable.id, ticketsTable.siteLocationId))
    .where(eq(ticketsTable.id, ticketId));
  if (!ticket || (task.ownerOrgType === "vendor" ? ticket.vendorId : ticket.partnerId) !== task.ownerOrgId || !(await canReadTicket(session, ticketId, database))) {
    throw new WorkHubAccessError("not_found");
  }
  return { id: ticket.id, siteName: ticket.siteName };
}

export async function assertTicketAcceptsTaskLink(database: Database, ticketId: number, lock = false) {
  const query = database.select({ status: ticketsTable.status, revision: ticketsTable.submissionRevision }).from(ticketsTable).where(eq(ticketsTable.id, ticketId));
  const [ticket] = await (lock ? query.for("update") : query);
  if (!ticket) throw new WorkHubAccessError("not_found");
  if (ticket.revision === 0 && editableStatuses.has(ticket.status)) {
    const [submitted] = await database.select({ id: ticketStatusHistoryTable.id }).from(ticketStatusHistoryTable)
      .where(and(eq(ticketStatusHistoryTable.ticketId, ticketId), or(inArray(ticketStatusHistoryTable.toStatus, submittedStatuses), inArray(ticketStatusHistoryTable.fromStatus, submittedStatuses))))
      .limit(1);
    if (!submitted) return;
  }
  throw new ChangeOverError(409, "work_hub.ticket_not_linkable", "Only tickets that are open and have never been submitted can accept tasks.");
}

export async function assertTaskHasNoTicket(database: Database, taskId: string) {
  const [existing] = await database.select({ id: workHubTaskEventsTable.id }).from(workHubTaskEventsTable).where(and(
    eq(workHubTaskEventsTable.taskId, taskId), eq(workHubTaskEventsTable.eventType, taskTicketEventType),
  )).limit(1);
  if (existing) throw new ChangeOverError(409, "work_hub.task_already_linked", "This task is already linked to a ticket.");
}

/** Run inside the command transaction. The ticket lock serializes with submission, and the task lock serializes competing links. */
export async function recordTaskTicketAttribution(database: Database, session: SessionPayload & { userId: number }, taskId: string,
  owner: WorkHubOwner, expectedVersion: number | null | undefined, payload: z.infer<typeof taskTicketAttributionPayload>) {
  await assertTicketAcceptsTaskLink(database, payload.ticketId, true);
  const [task] = await database.select().from(workHubTasksTable).where(eq(workHubTasksTable.id, taskId)).limit(1).for("update");
  assertCanLinkTask(session, task);
  if (task.ownerOrgType !== owner.type || task.ownerOrgId !== owner.id) throw new WorkHubAccessError("not_found");
  await readTaskLinkTicket(database, session, task, payload.ticketId);
  await assertTaskHasNoTicket(database, taskId);
  if (task.version !== expectedVersion) throw new Error("work_hub.version_conflict");
  await database.insert(workHubTaskEventsTable).values({ taskId, actorUserId: session.userId, eventType: taskTicketEventType, detail: payload });
  await database.update(workHubTasksTable).set({ version: task.version + 1, updatedAt: new Date() }).where(eq(workHubTasksTable.id, taskId));
  return { taskId, ...payload };
}

export async function readTicketTaskAttributions(database: Database, session: SessionPayload, ticketId: number) {
  if (!session.userId) throw new WorkHubAccessError("forbidden");
  const ownerScope = session.role === "admin" ? undefined : or(
    and(eq(workHubTasksTable.ownerOrgType, "vendor"), eq(workHubTasksTable.ownerOrgId, session.vendorId ?? -1)),
    and(eq(workHubTasksTable.ownerOrgType, "partner"), eq(workHubTasksTable.ownerOrgId, session.partnerId ?? -1)),
  );
  const taskScope = canManageTaskAssignments(session) ? undefined : or(
    eq(workHubTasksTable.assigneeUserId, session.userId), eq(workHubTasksTable.createdById, session.userId),
    sql`${workHubTasksTable.gateHopper}->>'completedById' = ${String(session.userId)}`,
  );
  const rows = await database.select({ id: workHubTasksTable.id, title: workHubTasksTable.title, description: workHubTasksTable.description,
    detail: workHubTaskEventsTable.detail }).from(workHubTaskEventsTable)
    .innerJoin(workHubTasksTable, eq(workHubTasksTable.id, workHubTaskEventsTable.taskId))
    .where(and(eq(workHubTaskEventsTable.eventType, taskTicketEventType), sql`${workHubTaskEventsTable.detail}->>'ticketId' = ${String(ticketId)}`, ownerScope, taskScope))
    .orderBy(desc(workHubTaskEventsTable.createdAt));
  return rows.flatMap(({ detail, ...task }) => {
    const saved = taskTicketAttributionPayload.safeParse(detail);
    return saved.success ? [{ ...task, minutesWorked: saved.data.minutesWorked }] : [];
  });
}
