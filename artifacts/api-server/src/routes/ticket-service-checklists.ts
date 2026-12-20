import { Router, type IRouter, type Request, type Response } from "express";
import { and, eq, or, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db, ticketsTable, workHubChecklistInstancesTable, workHubChecklistTemplatesTable, workTypesTable } from "@workspace/db";
import { getSessionFromRequest } from "../lib/session";
import { canReadTicket } from "../lib/field-ticket-access";
import { sendApiError } from "../lib/apiError";

const router: IRouter = Router();
const ticketParams = z.object({ id: z.coerce.number().int().positive() });
const respondParams = ticketParams.extend({ templateId: z.string().uuid() });
const respondBody = z.object({ responses: z.record(z.string(), z.boolean()) });
type ChecklistItem = { id?: string; label?: string };

async function visibleTicket(req: Request, res: Response, ticketId: number) {
  const session = getSessionFromRequest(req);
  if (!session) {
    sendApiError(res, 401, "auth.required", "Authentication required");
    return null;
  }
  const [ticket] = await db.select({
    id: ticketsTable.id,
    workTypeId: ticketsTable.workTypeId,
    workTypeName: workTypesTable.name,
    vendorId: ticketsTable.vendorId,
  }).from(ticketsTable).leftJoin(workTypesTable, eq(workTypesTable.id, ticketsTable.workTypeId)).where(eq(ticketsTable.id, ticketId));
  if (!ticket) {
    sendApiError(res, 404, "ticket.not_found", "Ticket not found");
    return null;
  }
  if (!await canReadTicket(session, ticketId)) {
    sendApiError(res, 403, "ticket.no_access", "You do not have access to this ticket");
    return null;
  }
  return { session, ticket };
}

function itemsOf(definition: unknown): ChecklistItem[] {
  return Array.isArray(definition) ? definition.filter((item): item is ChecklistItem => !!item && typeof item === "object") : [];
}

function checklistStatus(items: ChecklistItem[], responses: Record<string, unknown>) {
  const ids = items.map(item => item.id).filter((id): id is string => typeof id === "string" && id.length > 0);
  return ids.length > 0 && ids.every(id => responses[id] === true) ? "completed" : "open";
}

router.get("/tickets/:id/service-checklists", async (req, res) => {
  const params = ticketParams.safeParse(req.params);
  if (!params.success) return sendApiError(res, 400, "validation.failed", "Ticket id is required");
  const visible = await visibleTicket(req, res, params.data.id);
  if (!visible) return;
  const { ticket } = visible;
  if (!ticket.workTypeId) return res.json({ workTypeId: null, workTypeName: ticket.workTypeName, vendorId: ticket.vendorId, checklists: [] });
  const templates = await db.select().from(workHubChecklistTemplatesTable).where(and(
    eq(workHubChecklistTemplatesTable.ownerOrgType, "vendor"),
    eq(workHubChecklistTemplatesTable.ownerOrgId, ticket.vendorId),
    or(eq(workHubChecklistTemplatesTable.workTypeId, ticket.workTypeId), sql`${workHubChecklistTemplatesTable.workTypeIds} @> ${JSON.stringify([ticket.workTypeId])}::jsonb`),
  ));
  const instances = templates.length
    ? await db.select().from(workHubChecklistInstancesTable).where(and(eq(workHubChecklistInstancesTable.ticketId, ticket.id), sql`${workHubChecklistInstancesTable.templateId} in (${sql.join(templates.map(template => sql`${template.id}`), sql`, `)})`))
    : [];
  const byTemplate = new Map(instances.map(instance => [instance.templateId, instance]));
  return res.json({
    workTypeId: ticket.workTypeId,
    workTypeName: ticket.workTypeName,
    vendorId: ticket.vendorId,
    checklists: templates.map(template => {
      const instance = byTemplate.get(template.id);
      const items = itemsOf(template.definition);
      const responses = instance?.responses ?? {};
      return { id: template.id, name: template.name, currentVersion: template.currentVersion, items, responses, status: checklistStatus(items, responses) };
    }),
  });
});

router.post("/tickets/:id/service-checklists/:templateId/respond", async (req, res) => {
  const params = respondParams.safeParse(req.params);
  const body = respondBody.safeParse(req.body);
  if (!params.success || !body.success) return sendApiError(res, 400, "validation.failed", "Checklist response is invalid");
  const visible = await visibleTicket(req, res, params.data.id);
  if (!visible) return;
  const { session, ticket } = visible;
  const [template] = await db.select().from(workHubChecklistTemplatesTable).where(and(
    eq(workHubChecklistTemplatesTable.id, params.data.templateId),
    eq(workHubChecklistTemplatesTable.ownerOrgType, "vendor"),
    eq(workHubChecklistTemplatesTable.ownerOrgId, ticket.vendorId),
  ));
  if (!template || !ticket.workTypeId || (template.workTypeId !== ticket.workTypeId && !(template.workTypeIds ?? []).includes(ticket.workTypeId))) {
    return sendApiError(res, 404, "checklist.not_found", "Checklist not found for this service");
  }
  const items = itemsOf(template.definition);
  const allowed = new Set(items.map(item => item.id).filter((id): id is string => typeof id === "string"));
  const responses = Object.fromEntries(Object.entries(body.data.responses).filter(([id]) => allowed.has(id)));
  const status = checklistStatus(items, responses);
  const [existing] = await db.select().from(workHubChecklistInstancesTable).where(and(eq(workHubChecklistInstancesTable.templateId, template.id), eq(workHubChecklistInstancesTable.ticketId, ticket.id)));
  const saved = existing
    ? (await db.update(workHubChecklistInstancesTable).set({ responses, status, templateVersion: template.currentVersion, snapshot: template.definition }).where(eq(workHubChecklistInstancesTable.id, existing.id)).returning())[0]
    : (await db.insert(workHubChecklistInstancesTable).values({ templateId: template.id, templateVersion: template.currentVersion, ticketId: ticket.id, assigneeUserId: session.userId, snapshot: template.definition, responses, status }).returning())[0];
  return res.json({ id: saved.id, responses: saved.responses, status: saved.status });
});

export default router;
