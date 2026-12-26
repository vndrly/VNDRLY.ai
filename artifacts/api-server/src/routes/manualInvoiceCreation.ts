import { resolveOfficialInvoiceTax } from "../lib/official-invoice-tax";
import { Router } from "express";
import { and, eq, sql, desc } from "drizzle-orm";
import { z } from "zod/v4";
import { db, invoicesTable, invoiceLinesTable, partnersTable, vendorsTable, ticketsTable, siteLocationsTable, workHubAuditLogTable, workHubFinanceRecordsTable, INVOICE_LINE_TYPES } from "@workspace/db";
import { parseExactDecimal, multiplyExact, roundExact, formatExact, formatTicketTrackingNumber } from "@workspace/db/format";
import { getSessionFromRequest } from "../lib/session";
import { totalLines, toFixedUnits } from "../lib/invoice-engine";
const router = Router();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => { const d = new Date(value + "T00:00:00Z"); return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === value; });
const decimal = z.string().regex(/^-?\d{1,8}(?:\.\d{1,4})?$/);
export const manualInvoiceBody = z.object({
  operationId: z.string().uuid(), vendorId: z.number().int().positive().optional(), partnerId: z.number().int().positive(), invoiceNumber: z.string().trim().max(100).optional(), ticketNumber: z.string().trim().max(100).optional(), ticketId: z.number().int().positive().optional(), invoiceDate: date, dueDate: date.optional(),
  lines: z.array(z.object({ description: z.string().trim().min(1).max(2000), quantity: decimal, unit: z.string().trim().max(40).optional(), unitPrice: decimal, lineType: z.enum(INVOICE_LINE_TYPES).default("other"), taxable: z.boolean().default(false), taxState: z.string().regex(/^[A-Z]{2}$/).optional(), taxRate: z.string().regex(/^0(?:\.\d{1,9})?$|^1(?:\.0{1,9})?$/).default("0") }).strict()).min(1).max(100),
}).strict();
export function manualInvoiceAmounts(line: { quantity: string; unitPrice: string; taxable: boolean; taxRate: string }) {
  const money = (value: ReturnType<typeof parseExactDecimal>) => { const text = formatExact(roundExact(value, { scale: 2, rounding: "half_away_from_zero" })); return text.includes(".") ? text.padEnd(text.indexOf(".") + 3, "0") : text + ".00"; };
  const amount = money(multiplyExact(parseExactDecimal(line.quantity), parseExactDecimal(line.unitPrice)));
  const taxAmount = line.taxable ? money(multiplyExact(parseExactDecimal(amount), parseExactDecimal(line.taxRate))) : "0.00";
  return { amount, taxAmount };
}

export async function loadManualSiteTax(siteId: number, asOfDate?: string) {
  const [site] = await db.select({ id: siteLocationsTable.id, name: siteLocationsTable.name, latitude: siteLocationsTable.latitude, longitude: siteLocationsTable.longitude, state: siteLocationsTable.state, label: siteLocationsTable.taxJurisdictionLabel, county: siteLocationsTable.taxJurisdictionCounty, city: siteLocationsTable.taxJurisdictionCity, rate: siteLocationsTable.combinedTaxRate, provider: siteLocationsTable.taxProvider }).from(siteLocationsTable).where(eq(siteLocationsTable.id, siteId));
  if (!site) return { available: false as const, label: "Tax jurisdiction unavailable", siteId };
  if (["TX", "OK"].includes(site.state?.trim().toUpperCase() || "")) {
    const official = await resolveOfficialInvoiceTax({ latitude: site.latitude, longitude: site.longitude, state: site.state }, asOfDate);
    if (official.available && official.rate) return { ...official, available: true as const, rate: official.rate, siteId };
    return { ...official, available: false as const, siteId };
  }
  const label = site.label || [site.city, site.county, site.state].filter(Boolean).join(", ") || site.name;
  if (site.rate === null || site.rate === undefined || !/^0(?:\.\d{1,9})?$|^1(?:\.0{1,9})?$/.test(site.rate)) return { available: false as const, label, siteId };
  return { available: true as const, label, siteId, state: site.state || "", rate: site.rate, provider: site.provider };
}

router.post("/invoices/manual", async (req, res, next) => {
  const session = getSessionFromRequest(req);
  if (!session?.userId) { res.status(401).json({ error: "Not authenticated" }); return; }
  if (session.publicDemo || session.managedSubcontractor || !["vendor", "admin"].includes(session.role ?? "")) { res.status(403).json({ error: "Cannot create an invoice in this account" }); return; }
  const parsed = manualInvoiceBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Enter a customer, invoice date, and valid invoice line details" }); return; }
  const body = parsed.data;
  const vendorId = session.role === "admin" ? body.vendorId ?? session.vendorId : session.vendorId;
  if (!vendorId || session.role !== "admin" && body.vendorId && body.vendorId !== vendorId) { res.status(403).json({ error: "Choose your current invoice company" }); return; }
  try {
    const [vendor] = await db.select({ id: vendorsTable.id }).from(vendorsTable).where(eq(vendorsTable.id, vendorId));
    const [partner] = await db.select({ id: partnersTable.id }).from(partnersTable).where(eq(partnersTable.id, body.partnerId));
    if (!vendor || !partner) { res.status(400).json({ error: "Choose an existing company and customer" }); return; }
    let ticketTax: Awaited<ReturnType<typeof loadManualSiteTax>> | null = null;
    if (body.ticketId) {
      const [ticket] = await db.select({ id: ticketsTable.id, siteLocationId: ticketsTable.siteLocationId }).from(ticketsTable).where(and(eq(ticketsTable.id, body.ticketId), eq(ticketsTable.vendorId, vendorId)));
      if (!ticket) { res.status(400).json({ error: "Choose a ticket belonging to your company" }); return; }
      if (body.lines.some(line => line.taxable)) ticketTax = await loadManualSiteTax(ticket.siteLocationId, body.invoiceDate);
    }
    const lines = body.lines.map((line, index) => {
      const resolved = line.taxable && ticketTax?.available ? { ...line, taxRate: ticketTax.rate, taxState: ticketTax.state } : line;
      return { ...resolved, preciseTaxRate: resolved.taxRate, ...manualInvoiceAmounts(resolved), unit: line.unit || null, taxState: resolved.taxState || null, sortOrder: index };
    });
    const totals = totalLines(lines);
    if (toFixedUnits(totals.total) > toFixedUnits("999999999999.99") || toFixedUnits(totals.total) < -toFixedUnits("999999999999.99")) { res.status(400).json({ error: "Invoice total exceeds the supported amount" }); return; }
    const invoice = await db.transaction(async tx => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${body.operationId}), ${vendorId})`);
      const [prior] = await tx.select({ metadata: workHubAuditLogTable.metadata }).from(workHubAuditLogTable).where(and(eq(workHubAuditLogTable.actorUserId, session.userId!), eq(workHubAuditLogTable.ownerOrgType, "vendor"), eq(workHubAuditLogTable.ownerOrgId, vendorId), eq(workHubAuditLogTable.action, "invoice.create.manual"), eq(workHubAuditLogTable.operationId, body.operationId)));
      const priorId = (prior?.metadata as { invoiceId?: number } | undefined)?.invoiceId;
      if (priorId) {
        const [existing] = await tx.select().from(invoicesTable).where(and(eq(invoicesTable.id, priorId), eq(invoicesTable.vendorId, vendorId)));
        if (existing) return existing;
      }
      const start = new Date(body.invoiceDate + "T00:00:00Z"), end = new Date(start); end.setUTCDate(end.getUTCDate() + 1);
      const [created] = await tx.insert(invoicesTable).values({ vendorId, partnerId: body.partnerId, invoiceNumber: body.invoiceNumber || `INV-${vendorId}-${body.partnerId}-MAN-${body.invoiceDate.replaceAll("-", "")}-${body.operationId.slice(0, 8).toUpperCase()}`, notes: body.ticketNumber ? `Ticket number: ${body.ticketNumber}` : null, cadence: "per_ticket", status: "draft", periodStart: start, periodEnd: end, dueDate: body.dueDate ? new Date(body.dueDate + "T00:00:00Z") : null, ...totals }).returning();
      await tx.insert(invoiceLinesTable).values(lines.map(line => ({ ...line, invoiceId: created.id, ticketId: body.ticketId ?? null, sourceType: "manual", isManualOverride: true })));
      await tx.insert(workHubAuditLogTable).values({ actorUserId: session.userId!, ownerOrgType: "vendor", ownerOrgId: vendorId, action: "invoice.create.manual", subjectType: "invoice", subjectId: String(created.id), operationId: body.operationId, source: "billing", metadata: { invoiceId: created.id, ...(body.ticketNumber ? { ticketNumber: body.ticketNumber } : {}), ...(body.ticketId ? { ticketId: body.ticketId } : {}), ...(ticketTax?.available ? { taxJurisdiction: ticketTax } : {}) } });
      return created;
    });
    res.status(201).json({ id: invoice.id, invoiceNumber: invoice.invoiceNumber });
  } catch (error) { if ((error as { code?: string }).code === "23505") res.status(409).json({ error: "That invoice number is already in use" }); else next(error); }
});

const templateData = z.object({ partnerId: z.number().int().positive().optional(), lines: manualInvoiceBody.shape.lines }).strict();
const templateBody = z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(100), vendorId: z.number().int().positive().optional(), data: templateData }).strict();
function templateOwner(req: Parameters<typeof getSessionFromRequest>[0]): { error: string; status: number } | { vendorId: number; userId: number } {
  const session = getSessionFromRequest(req);
  if (!session?.userId) return { error: "Not authenticated", status: 401 } as const;
  if (session.publicDemo || session.managedSubcontractor || !["vendor", "admin"].includes(session.role ?? "")) return { error: "Cannot use invoice templates in this account", status: 403 } as const;
  const requested = Number(req.method === "GET" ? req.query.vendorId : req.body.vendorId) || undefined;
  const vendorId = session.role === "admin" ? requested ?? session.vendorId : session.vendorId;
  if (!vendorId || session.role !== "admin" && requested && requested !== vendorId) return { error: "Choose your current invoice company", status: 403 } as const;
  return { vendorId, userId: session.userId };
}
router.get("/invoice-ticket-tax/:ticketId", async (req, res, next) => {
  const owner = templateOwner(req);
  if ("error" in owner) { res.status(owner.status).json({ error: owner.error }); return; }
  const ticketId = Number(req.params.ticketId);
  if (!Number.isSafeInteger(ticketId) || ticketId < 1) { res.status(400).json({ error: "Choose a ticket" }); return; }
  try {
    const [ticket] = await db.select({ id: ticketsTable.id, siteLocationId: ticketsTable.siteLocationId }).from(ticketsTable).where(and(eq(ticketsTable.id, ticketId), eq(ticketsTable.vendorId, owner.vendorId)));
    if (!ticket) { res.status(404).json({ error: "Ticket not found" }); return; }
    const asOfDate = typeof req.query.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(req.query.date) ? req.query.date : undefined;
    res.json(await loadManualSiteTax(ticket.siteLocationId, asOfDate));
  } catch (error) { next(error); }
});
router.get("/invoice-ticket-options", async (req, res, next) => {
  const owner = templateOwner(req);
  if ("error" in owner) { res.status(owner.status).json({ error: owner.error }); return; }
  try {
    const tickets = await db.select({ id: ticketsTable.id }).from(ticketsTable).where(eq(ticketsTable.vendorId, owner.vendorId)).orderBy(desc(ticketsTable.id));
    res.json({ items: tickets.map(ticket => ({ id: ticket.id, number: formatTicketTrackingNumber(ticket.id) })) });
  } catch (error) { next(error); }
});
router.get("/invoice-templates", async (req, res, next) => {
  const owner = templateOwner(req);
  if ("error" in owner) { res.status(owner.status).json({ error: owner.error }); return; }
  try {
    const records = await db.select().from(workHubFinanceRecordsTable).where(and(eq(workHubFinanceRecordsTable.orgType, "vendor"), eq(workHubFinanceRecordsTable.orgId, owner.vendorId), eq(workHubFinanceRecordsTable.kind, "invoice_template")));
    res.json({ items: records.flatMap(record => {
      const value = z.object({ name: z.string(), values: templateData }).safeParse(record.data);
      return value.success ? [{ id: record.recordKey, name: value.data.name, data: value.data.values }] : [];
    }).sort((a, b) => a.name.localeCompare(b.name)) });
  } catch (error) { next(error); }
});
router.post("/invoice-templates", async (req, res, next) => {
  const owner = templateOwner(req);
  if ("error" in owner) { res.status(owner.status).json({ error: owner.error }); return; }
  const parsed = templateBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Enter a template name and valid line items" }); return; }
  const body = parsed.data;
  try {
    const data = { name: body.name, values: body.data };
    await db.insert(workHubFinanceRecordsTable).values({ orgType: "vendor", orgId: owner.vendorId, kind: "invoice_template", recordKey: body.id, data, createdBy: owner.userId }).onConflictDoUpdate({ target: [workHubFinanceRecordsTable.orgType, workHubFinanceRecordsTable.orgId, workHubFinanceRecordsTable.kind, workHubFinanceRecordsTable.recordKey], set: { data, updatedAt: new Date() } });
    res.status(201).json({ id: body.id, name: body.name, data: body.data });
  } catch (error) { next(error); }
});

export default router;
