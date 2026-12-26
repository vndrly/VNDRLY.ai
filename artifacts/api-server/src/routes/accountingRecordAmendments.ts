import { Router, type Request } from "express";
import { createHash } from "node:crypto";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db, invoicesTable, invoiceLinesTable, ticketsTable, vendorPeopleTable, siteLocationsTable, siteWorkAssignmentsTable, workHubAuditLogTable, INVOICE_LINE_TYPES } from "@workspace/db";
import { getSessionFromRequest as getSession, type SessionPayload } from "../lib/session";
import { totalLines, toFixedUnits, mulUnits, unitsToString2 } from "../lib/invoice-engine";
import { ticketStaffContext, eligibleGateEmployeeCondition, eligibleManagedGateEmployees } from "../lib/ticket-staff-eligibility";
const router = Router();
const paths = ["/reports/vendor/:orgId/accounting-records/:invoiceId/:lineId", "/reports/partner/:orgId/accounting-records/:invoiceId/:lineId"];
class AmendmentError extends Error { constructor(public status: number, message: string) { super(message); } }
export function mayAmendAccountingRecord(session: SessionPayload, vendorId: number) {
  return !session.publicDemo && !session.managedSubcontractor && (session.role === "admin" || session.role === "vendor" && session.vendorId === vendorId && (session.membershipRole === "admin" || ["office", "both"].includes(session.vendorRole ?? "")));
}
const decimal = (digits: number) => z.string().regex(new RegExp(`^-?\\d{1,${digits}}(?:\\.\\d{1,4})?$`));
export const accountingAmendmentBody = z.object({
  expected: z.string().length(64),
  changes: z.object({
    invoiceNumber: z.string().trim().min(1).max(100).optional(),
    invoiceDate: z.string().datetime({ offset: true }).optional(),
    description: z.string().trim().min(1).max(2000).optional(),
    quantity: decimal(8).optional(), unitPrice: decimal(10).optional(),
    unit: z.string().trim().max(40).nullable().optional(), lineType: z.enum(INVOICE_LINE_TYPES).optional(),
    taxable: z.boolean().optional(), taxState: z.string().regex(/^[A-Z]{2}$/).nullable().optional(),
    taxRate: z.string().regex(/^\d(?:\.\d{1,4})?$/).refine(value => Number(value) >= 0 && Number(value) <= 1).nullable().optional(),
    employeeKey: z.string().regex(/^(none|\d+|managed:\d+)$/).optional(), siteLocationId: z.number().int().positive().optional(),
  }).strict().refine(value => Object.keys(value).length > 0, "No changes to save"),
}).strict();
function params(req: Request) {
  const ids = [req.params.orgId, req.params.invoiceId, req.params.lineId].map(Number);
  if (ids.some(id => !Number.isSafeInteger(id) || id <= 0)) throw new AmendmentError(400, "Invalid record identifier");
  const session = getSession(req);
  if (!session?.userId) throw new AmendmentError(401, "Sign in to edit records");
  const scope = req.path.includes("/vendor/") ? "vendor" : "partner";
  if (session.role !== "admin" && !(session.role === scope && (scope === "vendor" ? session.vendorId : session.partnerId) === ids[0])) throw new AmendmentError(403, "This company is outside your access");
  return { orgId: ids[0], invoiceId: ids[1], lineId: ids[2], session, scope };
}
async function readRecord(connection: Pick<typeof db, "select">, p: ReturnType<typeof params>, lock = false) {
  const iq = connection.select().from(invoicesTable).where(and(eq(invoicesTable.id, p.invoiceId), eq(p.scope === "vendor" ? invoicesTable.vendorId : invoicesTable.partnerId, p.orgId)));
  const [invoice] = await (lock ? iq.for("update") : iq);
  if (!invoice) throw new AmendmentError(404, "Invoice not found in this company");
  const lq = connection.select().from(invoiceLinesTable).where(and(eq(invoiceLinesTable.id, p.lineId), eq(invoiceLinesTable.invoiceId, invoice.id)));
  const [line] = await (lock ? lq.for("update") : lq);
  if (!line) throw new AmendmentError(404, "Invoice line not found");
  const tq = line.ticketId ? connection.select().from(ticketsTable).where(eq(ticketsTable.id, line.ticketId)) : null;
  const ticket = tq ? (await (lock ? tq.for("update") : tq))[0] : null;
  if (ticket && ticket.vendorId !== invoice.vendorId) throw new AmendmentError(409, "Invoice and source ticket no longer share a vendor");
  const expected = createHash("sha256").update(JSON.stringify({ invoiceUpdatedAt: invoice.updatedAt, invoiceNumber: invoice.invoiceNumber, invoiceDate: invoice.generatedAt, line, ticket })).digest("hex");
  return { invoice, line, ticket, expected };
}
async function options(record: Awaited<ReturnType<typeof readRecord>>, siteId?: number) {
  if (!record.ticket) return { employees: [], sites: [] };
  const site = siteId ?? record.ticket.siteLocationId;
  const context = await ticketStaffContext(record.ticket.id);
  const people = await db.select({ id: vendorPeopleTable.id, firstName: vendorPeopleTable.firstName, lastName: vendorPeopleTable.lastName }).from(vendorPeopleTable).where(context?.isGate ? eligibleGateEmployeeCondition(record.invoice.vendorId, site) : and(eq(vendorPeopleTable.vendorId, record.invoice.vendorId), eq(vendorPeopleTable.isActive, true), isNull(vendorPeopleTable.deletedAt), sql`${vendorPeopleTable.vendorRole} in ('field','foreman','both')`));
  const employees = people.map(person => ({ value: String(person.id), label: `${person.firstName} ${person.lastName}`.trim() }));
  if (context?.isGate) for (const person of await eligibleManagedGateEmployees(record.invoice.vendorId, site)) employees.push({ value: `managed:${person.userId}`, label: person.name });
  const sites = await db.select({ id: siteLocationsTable.id, name: siteLocationsTable.name }).from(siteLocationsTable).where(and(eq(siteLocationsTable.partnerId, record.invoice.partnerId), eq(siteLocationsTable.isActive, true), or(eq(siteLocationsTable.id, record.ticket.siteLocationId), sql`EXISTS (SELECT 1 FROM ${siteWorkAssignmentsTable} a WHERE a.site_location_id=${siteLocationsTable.id} AND a.vendor_id=${record.invoice.vendorId} AND a.work_type_id=${record.ticket.workTypeId})`)));
  return { employees, sites };
}
router.get(paths, async (req, res, next) => {
  try {
    const p = params(req), record = await readRecord(db, p);
    const canAmend = mayAmendAccountingRecord(p.session, record.invoice.vendorId) && record.invoice.status !== "cancelled";
    res.json({ ...record, canAmend, ...(canAmend ? await options(record, req.query.siteId ? Number(req.query.siteId) : undefined) : { employees: [], sites: [] }) });
  } catch (error) { if (error instanceof AmendmentError) res.status(error.status).json({ error: error.message }); else next(error); }
});
router.patch(paths, async (req, res, next) => {
  try {
    const p = params(req);
    const parsed = accountingAmendmentBody.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: parsed.error.issues.map(issue => issue.message).join("; ") }); return; }
    const result = await db.transaction(async tx => {
      const before = await readRecord(tx, p, true), { invoice, line, ticket } = before, change = parsed.data.changes;
      if (!mayAmendAccountingRecord(p.session, invoice.vendorId)) throw new AmendmentError(403, "Office permission is required to amend this record");
      if (invoice.status === "cancelled") throw new AmendmentError(409, "Cancelled invoices cannot be amended");
      if (before.expected !== parsed.data.expected) throw new AmendmentError(409, "This record changed. Reload it before saving your correction.");
      const financialChange = ["description", "quantity", "unitPrice", "unit", "lineType", "taxable", "taxState", "taxRate"].some(key => key in change);
      if (financialChange && line.fleetBillingMetadata) throw new AmendmentError(409, "Reviewed Fleet charges require their existing source-adjustment workflow.");
      const source: Partial<typeof ticketsTable.$inferInsert> = {};
      if (change.employeeKey !== undefined || change.siteLocationId !== undefined) {
        if (!ticket) throw new AmendmentError(409, "This line has no source ticket to reassign");
        const targetSite = change.siteLocationId ?? ticket.siteLocationId;
        const choices = await options(before, targetSite);
        if (!choices.sites.some(site => site.id === targetSite)) throw new AmendmentError(400, "Choose an assigned site belonging to this invoice's customer");
        if (change.siteLocationId !== undefined) source.siteLocationId = targetSite;
        const employeeKey = change.employeeKey ?? (ticket.gateEmployeeUserId ? `managed:${ticket.gateEmployeeUserId}` : ticket.fieldEmployeeId ? String(ticket.fieldEmployeeId) : "none");
        if (employeeKey !== "none" && !choices.employees.some(employee => employee.value === employeeKey)) throw new AmendmentError(400, "Choose an active employee with access to the selected site");
        source.fieldEmployeeId = employeeKey === "none" || employeeKey.startsWith("managed:") ? null : Number(employeeKey);
        source.gateEmployeeUserId = employeeKey.startsWith("managed:") ? Number(employeeKey.slice(8)) : null;
      }
      const values = Object.fromEntries(Object.entries(change).filter(([key]) => ["description", "quantity", "unitPrice", "unit", "lineType", "taxable", "taxState", "taxRate"].includes(key))) as Partial<typeof invoiceLinesTable.$inferInsert>;
      if (financialChange) {
        const quantity = change.quantity ?? line.quantity, price = change.unitPrice ?? line.unitPrice;
        values.amount = unitsToString2(mulUnits(toFixedUnits(quantity), toFixedUnits(price)));
        values.taxAmount = (change.taxable ?? line.taxable) ? unitsToString2(mulUnits(toFixedUnits(values.amount), toFixedUnits(change.taxRate === undefined ? line.taxRate : change.taxRate))) : "0.00";
        if (values.amount.replace(/[-.]/g, "").length > 14 || values.taxAmount.replace(/[-.]/g, "").length > 14) throw new AmendmentError(400, "The calculated amount exceeds the supported invoice amount");
        values.isManualOverride = true;
        values.preciseQuantity = null; values.preciseUnitPrice = null;
        await tx.update(invoiceLinesTable).set(values).where(eq(invoiceLinesTable.id, line.id));
      }
      if (ticket && Object.keys(source).length) await tx.update(ticketsTable).set(source).where(eq(ticketsTable.id, ticket.id));
      const allLines = await tx.select({ amount: invoiceLinesTable.amount, taxAmount: invoiceLinesTable.taxAmount }).from(invoiceLinesTable).where(eq(invoiceLinesTable.invoiceId, invoice.id));
      const totals = totalLines(allLines);
      const settled = toFixedUnits(invoice.paidAmount) + toFixedUnits(invoice.creditedAmount);
      if (toFixedUnits(totals.total) < settled) throw new AmendmentError(409, "The amended total cannot be below recorded payments and credits. Correct those records first.");
      const invoicePatch: Partial<typeof invoicesTable.$inferInsert> = { ...totals, lastRecomputedAt: new Date(), ...(change.invoiceNumber ? { invoiceNumber: change.invoiceNumber } : {}), ...(change.invoiceDate ? { generatedAt: new Date(change.invoiceDate) } : {}) };
      if (invoice.status === "paid" && toFixedUnits(totals.total) > settled) { invoicePatch.status = invoice.dueDate && invoice.dueDate < new Date() ? "overdue" : "open"; invoicePatch.paidAt = null; }
      await tx.update(invoicesTable).set(invoicePatch).where(eq(invoicesTable.id, invoice.id));
      const after = await readRecord(tx, p);
      await tx.insert(workHubAuditLogTable).values({ actorUserId: p.session.userId!, ownerOrgType: "vendor", ownerOrgId: invoice.vendorId, action: "accounting.record.amend", subjectType: "invoice_line", subjectId: String(line.id), source: "financial-reports", metadata: { before, after, changedFields: Object.keys(change), externalAccountingResyncRequired: true } });
      return after;
    });
    res.json({ saved: true, ...result });
  } catch (error) { if (error instanceof AmendmentError) res.status(error.status).json({ error: error.message }); else if ((error as { code?: string }).code === "23505") res.status(409).json({ error: "That invoice number is already in use" }); else next(error); }
});
export default router;
