import { taskTicketPlanPayload, taskWorkContributionPayload } from "./task-ticket-payload";
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { db, siteLocationsTable, ticketsTable, ticketStatusHistoryTable, workHubTaskEventsTable, workHubTasksTable, partnersTable, workTypesTable, vendorWorkTypesTable, usersTable } from "@workspace/db";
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
export const taskTicketAttributionPayload = z.object({ ticketId: z.number().int().positive().max(2147483647), minutesWorked: z.number().int().nonnegative(), serviceIds: taskTicketPlanPayload.shape.serviceIds.optional() }).refine(value => !value.serviceIds || value.minutesWorked === 0, "Attach services first, then record dated work separately");
const editableStatuses = new Set(["draft", "initiated", "in_progress", "pending_review", "kicked_back"]);
const submittedStatuses = ["submitted", "approved", "awaiting_payment", "funds_dispersed"];

export const taskTicketNumber = z.string().trim().regex(/^(?:V-|#)?\d+$/i).transform(value => Number(value.replace(/^(?:V-|#)/i, ""))).pipe(taskTicketAttributionPayload.shape.ticketId);

export function assertCanLinkTask(session: SessionPayload, task: Task | undefined): asserts task is Task {
  if (!task || !sessionCanSeeOwner(session, task.ownerOrgType, task.ownerOrgId)) throw new WorkHubAccessError("not_found");
  if (!session.userId || !canManageTaskAssignments(session) && task.assigneeUserId !== session.userId && task.createdById !== session.userId && task.gateHopper?.completedById !== session.userId) {
    throw new WorkHubAccessError("forbidden");
  }
}

export async function readTaskLinkTicket(database: Database, session: SessionPayload, task: Pick<Task, "ownerOrgType" | "ownerOrgId">, ticketId: number) {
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
  if (payload.serviceIds) await attachTaskTicketPlan(database, session, task, { ticketId: payload.ticketId, serviceIds: payload.serviceIds });
  else await database.insert(workHubTaskEventsTable).values({ taskId, actorUserId: session.userId, eventType: taskTicketEventType, detail: payload });
  await database.update(workHubTasksTable).set({ version: task.version + 1, updatedAt: new Date() }).where(eq(workHubTasksTable.id, taskId));
  return { taskId, ...payload };
}

export async function readTicketTaskAttributions(database: Database, session: SessionPayload, ticketId: number) {
  if (!session.userId) throw new WorkHubAccessError("forbidden");
  const ownerScope = session.role === "admin" ? undefined : or(
    and(eq(workHubTasksTable.ownerOrgType, "vendor"), eq(workHubTasksTable.ownerOrgId, session.vendorId ?? -1)),
    and(eq(workHubTasksTable.ownerOrgType, "partner"), eq(workHubTasksTable.ownerOrgId, session.partnerId ?? -1)),
  );
  const rows = await database.select({ id: workHubTasksTable.id, title: workHubTasksTable.title, description: workHubTasksTable.description,
    ownerOrgType: workHubTasksTable.ownerOrgType, ownerOrgId: workHubTasksTable.ownerOrgId,
    version: workHubTasksTable.version, assigneeUserId: workHubTasksTable.assigneeUserId, createdById: workHubTasksTable.createdById,
    detail: workHubTaskEventsTable.detail }).from(workHubTaskEventsTable)
    .innerJoin(workHubTasksTable, eq(workHubTasksTable.id, workHubTaskEventsTable.taskId))
    .where(and(eq(workHubTaskEventsTable.eventType, taskTicketEventType), sql`${workHubTaskEventsTable.detail}->>'ticketId' = ${String(ticketId)}`, ownerScope))
    .orderBy(desc(workHubTaskEventsTable.createdAt));
  const planned = rows.filter(row => Array.isArray((row.detail as { services?: unknown })?.services));
  const work = planned.length ? await database.select({ taskId: workHubTaskEventsTable.taskId, actorUserId: workHubTaskEventsTable.actorUserId, actorName: usersTable.displayName, createdAt: workHubTaskEventsTable.createdAt, detail: workHubTaskEventsTable.detail })
    .from(workHubTaskEventsTable).innerJoin(usersTable, eq(usersTable.id, workHubTaskEventsTable.actorUserId))
    .where(and(inArray(workHubTaskEventsTable.taskId, planned.map(row => row.id)), eq(workHubTaskEventsTable.eventType, "ticket.work-recorded"))).orderBy(workHubTaskEventsTable.createdAt) : [];
  return rows.flatMap(({ detail, version, assigneeUserId, createdById, ownerOrgType, ownerOrgId, ...task }) => {
    const saved = taskTicketAttributionPayload.safeParse(detail);
    if (!saved.success) return [];
    const services = (detail as { services?: { id: number; code: string | null; name: string; description: string | null }[] }).services;
    if (!services) return [{ ...task, minutesWorked: saved.data.minutesWorked }];
    const contributions = work.filter(row => row.taskId === task.id).flatMap(row => {
      const entry = taskWorkContributionPayload.safeParse(row.detail);
      return entry.success ? [{ ...entry.data, actorUserId: row.actorUserId, actorName: row.actorName, recordedAt: row.createdAt }] : [];
    });
    return [{ ...task, minutesWorked: saved.data.minutesWorked + contributions.reduce((sum, entry) => sum + entry.minutesWorked, 0), services, contributions, version,
      owner: { type: ownerOrgType, id: ownerOrgId },
      canContribute: canManageTaskAssignments(session) || assigneeUserId === session.userId || createdById === session.userId }];
  });
}


/** Resolve only within the ticket's existing access boundary; never expose an arbitrary partner catalog. */
export async function readTaskTicketCatalog(database: Database, session: SessionPayload, owner: WorkHubOwner, ticketId: number) {
  const ticket = await readTaskLinkTicket(database, session, { ownerOrgType: owner.type, ownerOrgId: owner.id }, ticketId);
  await assertTicketAcceptsTaskLink(database, ticketId);
  const [record] = await database.select({ partnerId: siteLocationsTable.partnerId, partnerName: partnersTable.name, vendorId: ticketsTable.vendorId, status: ticketsTable.status })
    .from(ticketsTable).innerJoin(siteLocationsTable, eq(siteLocationsTable.id, ticketsTable.siteLocationId))
    .innerJoin(partnersTable, eq(partnersTable.id, siteLocationsTable.partnerId)).where(eq(ticketsTable.id, ticketId));
  if (!record) throw new WorkHubAccessError("not_found");
  const offered = await database.select({ id: vendorWorkTypesTable.workTypeId }).from(vendorWorkTypesTable).where(eq(vendorWorkTypesTable.vendorId, record.vendorId));
  const services = offered.length ? await database.select({ id: workTypesTable.id, code: workTypesTable.partnerCatalogCode, name: workTypesTable.name, description: workTypesTable.description })
    .from(workTypesTable).where(and(eq(workTypesTable.partnerId, record.partnerId), or(inArray(workTypesTable.id, offered.map(row => row.id)), inArray(workTypesTable.sourceWorkTypeId, offered.map(row => row.id))))).orderBy(workTypesTable.name) : [];
  return { ...ticket, ...record, owner, services };
}

export async function attachTaskTicketPlan(database: Database, session: SessionPayload & { userId: number }, task: Task, payload: z.infer<typeof taskTicketPlanPayload>) {
  await assertTicketAcceptsTaskLink(database, payload.ticketId, true);
  const catalog = await readTaskTicketCatalog(database, session, { type: task.ownerOrgType as WorkHubOwner["type"], id: task.ownerOrgId }, payload.ticketId);
  const services = payload.serviceIds.map(id => catalog.services.find(service => service.id === id));
  if (services.some(service => !service)) throw new ChangeOverError(409, "work_hub.service_not_available", "Select services offered by this vendor from this ticket's partner catalog.");
  await assertTaskHasNoTicket(database, task.id);
  await database.insert(workHubTaskEventsTable).values({ taskId: task.id, actorUserId: session.userId, eventType: taskTicketEventType,
    detail: { ticketId: payload.ticketId, minutesWorked: 0, services, partnerId: catalog.partnerId, partnerName: catalog.partnerName } });
}

export async function recordTaskWorkContribution(database: Database, session: SessionPayload & { userId: number }, taskId: string, owner: WorkHubOwner, expectedVersion: number | null | undefined, payload: z.infer<typeof taskWorkContributionPayload>) {
  const [link] = await database.select({ detail: workHubTaskEventsTable.detail }).from(workHubTaskEventsTable)
    .where(and(eq(workHubTaskEventsTable.taskId, taskId), eq(workHubTaskEventsTable.eventType, taskTicketEventType))).limit(1);
  const saved = link?.detail as { ticketId?: number; services?: { id: number }[] } | undefined;
  if (!saved?.ticketId || !saved.services?.some(service => service.id === payload.serviceId)) throw new WorkHubAccessError("not_found");
  await assertTicketAcceptsTaskLink(database, saved.ticketId, true);
  const [task] = await database.select().from(workHubTasksTable).where(eq(workHubTasksTable.id, taskId)).limit(1).for("update");
  assertCanLinkTask(session, task);
  if (task.ownerOrgType !== owner.type || task.ownerOrgId !== owner.id) throw new WorkHubAccessError("not_found");
  await readTaskLinkTicket(database, session, task, saved.ticketId);
  if (task.version !== expectedVersion) throw new Error("work_hub.version_conflict");
  await database.insert(workHubTaskEventsTable).values({ taskId, actorUserId: session.userId, eventType: "ticket.work-recorded", detail: { ...payload, ticketId: saved.ticketId } });
  await database.update(workHubTasksTable).set({ version: task.version + 1, updatedAt: new Date() }).where(eq(workHubTasksTable.id, taskId));
  return { taskId, ticketId: saved.ticketId, ...payload };
}
