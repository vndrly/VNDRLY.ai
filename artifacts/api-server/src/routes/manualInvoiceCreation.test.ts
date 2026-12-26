import { beforeEach, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
const state = vi.hoisted(() => ({ invoice: null as any, lines: [] as any[], audit: [] as any[], officialTax: null as any, sites: [] as any[], tickets: [] as any[], templates: [] as any[], reads: [] as unknown[] }));
vi.mock("@workspace/db", async () => {
  const schema = await import("@workspace/db/schema");
  const rows = (table: unknown) => { state.reads.push(table); return table === schema.siteLocationsTable ? state.sites : table === schema.ticketsTable ? state.tickets : table === schema.workHubFinanceRecordsTable ? state.templates : table === schema.vendorsTable ? [{ id: 7 }] : table === schema.partnersTable ? [{ id: 9 }] : table === schema.workHubAuditLogTable ? state.audit : table === schema.invoicesTable && state.invoice ? [state.invoice] : []; };
  const connection: any = {
    select: () => ({ from: (table: unknown) => { const query: any = { where: () => query, orderBy: () => query, then: (yes: any, no: any) => Promise.resolve(rows(table)).then(yes, no) }; return query; } }),
    execute: async () => [],
    insert: (table: unknown) => ({ values: (value: any) => {
      if (table === schema.workHubFinanceRecordsTable) return { onConflictDoUpdate: async () => { state.templates = [...state.templates.filter(row => row.recordKey !== value.recordKey), value]; } };
      if (table === schema.invoicesTable) { state.invoice = { ...value, id: 501 }; return { returning: async () => [state.invoice] }; }
      if (table === schema.invoiceLinesTable) state.lines.push(...value); else state.audit.push(value);
      return Promise.resolve();
    } }),
    transaction: async (callback: any) => callback(connection),
  };
  return { ...schema, db: connection };
});
vi.mock("../lib/official-invoice-tax", () => ({ resolveOfficialInvoiceTax: async () => state.officialTax ?? { available: false, state: "TX", label: "Tax jurisdiction unavailable", provider: "official_jurisdiction", period: "2026-Q4" } }));
vi.mock("../lib/session", () => ({ getSessionFromRequest: () => ({ userId: 42, role: "vendor", vendorId: 7 }) }));
import router from "./manualInvoiceCreation";
import { ticketsTable } from "@workspace/db";
const app = express().use(express.json()).use(router);
const body = { operationId: "12345678-1234-4234-8234-123456789abc", partnerId: 9, invoiceDate: "2026-12-26", lines: [{ description: "Any manually entered service", quantity: "4", unitPrice: "50", taxable: true, taxRate: "0.0825" }] };
beforeEach(() => { state.invoice = null; state.lines = []; state.audit = []; state.templates = []; state.tickets = []; state.sites = []; state.officialTax = null; state.reads = []; });
it("creates an invoice and line without reading or requiring any tickets", async () => {
  const response = await request(app).post("/invoices/manual").send(body);
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  expect(state.invoice).toMatchObject({ vendorId: 7, partnerId: 9, status: "draft", subtotal: "200.00", taxTotal: "16.50", total: "216.50" });
  expect(state.lines[0]).toMatchObject({ ticketId: null, sourceType: "manual", amount: "200.00", taxAmount: "16.50" });
  expect(state.reads).not.toContain(ticketsTable);
});
it("saves multiple lines including a negative adjustment", async () => {
  const response = await request(app).post("/invoices/manual").send({ ...body, lines: [...body.lines, { description: "Adjustment", quantity: "1", unitPrice: "-10", taxable: false }] });
  expect(response.status, JSON.stringify(response.body)).toBe(201); expect(state.lines).toHaveLength(2); expect(state.invoice.total).toBe("206.50");
});
it("returns the same invoice for a retried creation instead of duplicating it", async () => {
  const first = await request(app).post("/invoices/manual").send(body);
  const second = await request(app).post("/invoices/manual").send(body);
  expect(second.status).toBe(201); expect(second.body.id).toBe(first.body.id); expect(state.lines).toHaveLength(1); expect(state.audit).toHaveLength(1);
});

it("keeps an optional ticket number without requiring a ticket record", async () => {
  const response = await request(app).post("/invoices/manual").send({ ...body, ticketNumber: "T-12345" });
  expect(response.status).toBe(201);
  expect(state.invoice.notes).toBe("Ticket number: T-12345");
  expect(state.audit[0].metadata.ticketNumber).toBe("T-12345");
  expect(state.reads).not.toContain(ticketsTable);
});

it("saves and lists reusable line items without creating an invoice", async () => {
  const template = { id: "92345678-1234-4234-8234-123456789abc", name: "Weekly work", data: { partnerId: 9, lines: body.lines } };
  const saved = await request(app).post("/invoice-templates").send(template);
  expect(saved.status, JSON.stringify(saved.body)).toBe(201);
  const listed = await request(app).get("/invoice-templates");
  expect(listed.status).toBe(200);
  expect(listed.body.items[0]).toMatchObject(template);
  expect(state.invoice).toBeNull();
  expect(state.lines).toHaveLength(0);
});
it("updates the chosen template without duplicating it", async () => {
  const template = { id: "92345678-1234-4234-8234-123456789abc", name: "Weekly work", data: { lines: body.lines } };
  await request(app).post("/invoice-templates").send(template);
  await request(app).post("/invoice-templates").send({ ...template, name: "Updated work" });
  const listed = await request(app).get("/invoice-templates");
  expect(listed.body.items).toHaveLength(1);
  expect(listed.body.items[0].name).toBe("Updated work");
});

it("lists ticket numbers across all ticket statuses", async () => {
  state.tickets = [{ id: 11, status: "in_progress" }, { id: 12, status: "approved" }, { id: 13, status: "funds_dispersed" }];
  const response = await request(app).get("/invoice-ticket-options");
  expect(response.status).toBe(200);
  expect(response.body.items).toEqual([{ id: 11, number: "V-00000011" }, { id: 12, number: "V-00000012" }, { id: 13, number: "V-00000013" }]);
});
it("applies the optional selected ticket to the manual invoice lines", async () => {
  state.tickets = [{ id: 11 }];
  const response = await request(app).post("/invoices/manual").send({ ...body, ticketId: 11, ticketNumber: "V-00000011" });
  expect(response.status).toBe(201);
  expect(state.lines[0].ticketId).toBe(11);
  expect(state.audit[0].metadata.ticketId).toBe(11);
});

it("looks up the tax jurisdiction from the selected ticket work location", async () => {
  state.officialTax = { available: true, label: "Local tax jurisdiction", state: "TX", rate: "0.0825", provider: "official_jurisdiction", period: "2026-Q4" };
  state.tickets = [{ id: 11, siteLocationId: 3 }];
  state.sites = [{ id: 3, name: "Work location", label: "Local tax jurisdiction", state: "TX", rate: "0.0825", provider: "recorded" }];
  const response = await request(app).get("/invoice-ticket-tax/11");
  expect(response.status).toBe(200);
  expect(response.body).toMatchObject({ available: true, label: "Local tax jurisdiction", state: "TX", rate: "0.0825", siteId: 3 });
});
it("uses the work-location rate for the tax-inclusive invoice total", async () => {
  state.officialTax = { available: true, label: "Local tax jurisdiction", state: "TX", rate: "0.0825", provider: "official_jurisdiction", period: "2026-Q4" };
  state.tickets = [{ id: 11, siteLocationId: 3 }];
  state.sites = [{ id: 3, name: "Work location", label: "Local tax jurisdiction", state: "TX", rate: "0.0825" }];
  const response = await request(app).post("/invoices/manual").send({ ...body, ticketId: 11, lines: [{ ...body.lines[0], taxRate: "0.01" }] });
  expect(response.status).toBe(201);
  expect(state.invoice).toMatchObject({ subtotal: "200.00", taxTotal: "16.50", total: "216.50" });
  expect(state.lines[0]).toMatchObject({ taxState: "TX", taxRate: "0.0825", taxAmount: "16.50" });
});
it("reports unavailable tax data rather than inventing a location rate", async () => {
  state.tickets = [{ id: 11, siteLocationId: 3 }];
  state.sites = [{ id: 3, name: "Work location", state: "TX", rate: null }];
  const response = await request(app).get("/invoice-ticket-tax/11");
  expect(response.status).toBe(200);
  expect(response.body.available).toBe(false);
  expect(response.body.rate).toBeUndefined();
});

it("preserves fractional local rates without rounding them to four decimals", async () => {
  state.tickets = [{ id: 11, siteLocationId: 3 }];
  state.sites = [{ id: 3, name: "Work location", state: "OK" }];
  state.officialTax = { available: true, label: "Oklahoma County / Oklahoma City", state: "OK", rate: "0.08625", provider: "official_jurisdiction", period: "2026-Q4" };
  const response = await request(app).post("/invoices/manual").send({ ...body, ticketId: 11, lines: [{ ...body.lines[0], taxRate: "0.08625" }] });
  expect(response.status).toBe(201);
  expect(state.lines[0]).toMatchObject({ preciseTaxRate: "0.08625", taxAmount: "17.25" });
  expect(state.invoice.total).toBe("217.25");
});
