import { beforeEach, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
const state = vi.hoisted(() => ({ invoice: {} as any, line: {} as any, ticket: {} as any, audit: [] as any[], writes: 0 }));
vi.mock("@workspace/db", async () => {
 const schema = await import("@workspace/db/schema");
 const clone = (value: unknown) => structuredClone(value);
 const rows = (table: unknown): any[] => table === schema.invoicesTable ? [clone(state.invoice)] : table === schema.invoiceLinesTable ? [clone(state.line)] : table === schema.ticketsTable ? [clone(state.ticket)] : table === schema.vendorPeopleTable ? [{ id: 1, firstName: "Old", lastName: "Worker" }, { id: 2, firstName: "Correct", lastName: "Worker" }] : table === schema.siteLocationsTable ? [{ id: 10, name: "Original site" }, { id: 12, name: "Correct site" }] : [];
 const connection: any = {
  select: () => ({ from: (table: unknown) => { const query: any = { where: () => query, for: () => query, then: (resolve: any, reject: any) => Promise.resolve(rows(table)).then(resolve, reject) }; return query; } }),
  update: (table: unknown) => ({ set: (values: any) => ({ where: async () => { state.writes++; Object.assign(table === schema.invoicesTable ? state.invoice : table === schema.invoiceLinesTable ? state.line : state.ticket, values); } }) }),
  insert: () => ({ values: async (entry: any) => { state.audit.push(clone(entry)); } }),
  transaction: async (callback: any) => { const before = clone(state); try { return await callback(connection); } catch (error) { Object.assign(state, before); throw error; } },
 };
 return { ...schema, db: connection };
});
vi.mock("../lib/session", () => ({ getSessionFromRequest: (req: any) => req.headers["x-role"] === "anonymous" ? null : ({ userId: 42, role: req.headers["x-role"] ?? "vendor", vendorId: Number(req.headers["x-vendor"] ?? 7), vendorRole: req.headers["x-vendor-role"] ?? "office", membershipRole: req.headers["x-membership"] ?? "member", publicDemo: req.headers["x-demo"] === "true" }) }));
vi.mock("../lib/ticket-staff-eligibility", () => ({ ticketStaffContext: async () => ({ vendorId: 7, siteId: 10, isGate: false }), eligibleGateEmployeeCondition: vi.fn(), eligibleManagedGateEmployees: async () => [] }));
import router from "./accountingRecordAmendments";
const app = express(); app.use(express.json()); app.use("/api", router); app.use((error: Error, _req: any, res: any, _next: any) => res.status(500).json({ error: error.message }));
const path = "/api/reports/vendor/7/accounting-records/11/51";
beforeEach(() => {
 state.invoice = { id: 11, vendorId: 7, partnerId: 8, invoiceNumber: "INV-11", status: "sent", generatedAt: new Date("2026-12-01T12:00:00Z"), updatedAt: new Date("2026-12-01T12:00:00Z"), subtotal: "100.00", taxTotal: "0.00", total: "100.00", paidAmount: "0.00", creditedAmount: "0.00", dueDate: new Date("2099-01-01T00:00:00Z") };
 state.line = { id: 51, invoiceId: 11, ticketId: 91, description: "Labor", lineType: "labor_regular", quantity: "2.0000", unit: "hours", unitPrice: "50.0000", amount: "100.00", taxable: false, taxRate: "0.0000", taxAmount: "0.00", fleetBillingMetadata: null, updatedAt: new Date("2026-12-01T12:00:00Z") };
 state.ticket = { id: 91, vendorId: 7, workTypeId: 3, siteLocationId: 10, fieldEmployeeId: 1, gateEmployeeUserId: null };
 state.audit = []; state.writes = 0;
});
async function version() { const response = await request(app).get(path); expect(response.status, JSON.stringify(response.body)).toBe(200); return response.body.expected; }
it("amends a sent invoice from quantity two to four, recalculates to 200, and atomically audits it", async () => {
 const response = await request(app).patch(path).send({ expected: await version(), changes: { quantity: "4" } });
 expect(response.status, JSON.stringify(response.body)).toBe(200);
 expect(state.line.quantity).toBe("4"); expect(state.line.amount).toBe("200.00"); expect(state.invoice.total).toBe("200.00"); expect(state.invoice.id).toBe(11);
 expect(state.audit).toHaveLength(1); expect(state.audit[0].metadata.before.line.quantity).toBe("2.0000"); expect(state.audit[0].metadata.after.line.quantity).toBe("4");
});
it("corrects the source employee and site", async () => {
 const response = await request(app).patch(path).send({ expected: await version(), changes: { employeeKey: "2", siteLocationId: 12 } });
 expect(response.status, JSON.stringify(response.body)).toBe(200); expect(state.ticket.fieldEmployeeId).toBe(2); expect(state.ticket.siteLocationId).toBe(12); expect(state.audit).toHaveLength(1);
});
it("recalculates tax and the invoice total", async () => {
 const response = await request(app).patch(path).send({ expected: await version(), changes: { taxable: true, taxState: "TX", taxRate: "0.08" } });
 expect(response.status).toBe(200); expect(state.line.taxAmount).toBe("8.00"); expect(state.invoice.total).toBe("108.00");
});
it("rejects stale edits without writes", async () => {
 const response = await request(app).patch(path).send({ expected: "0".repeat(64), changes: { quantity: "4" } });
 expect(response.status).toBe(409); expect(state.writes).toBe(0); expect(state.audit).toHaveLength(0);
});
it.each(["anonymous", "partner", "field_employee"])("rejects unauthorized actor %s", async role => {
 const response = await request(app).patch(path).set("x-role", role).send({ expected: "0".repeat(64), changes: { quantity: "4" } });
 expect([401, 403]).toContain(response.status); expect(state.writes).toBe(0);
});
it("rejects another vendor", async () => { expect((await request(app).get(path).set("x-vendor", "99")).status).toBe(403); expect(state.writes).toBe(0); });
it("rejects a field-only vendor member", async () => { const expected = await version(); const response = await request(app).patch(path).set("x-vendor-role", "field").send({ expected, changes: { quantity: "4" } }); expect(response.status).toBe(403); expect(state.writes).toBe(0); });
it("preserves the read-only demo restriction", async () => { const response = await request(app).patch(path).set("x-demo", "true").send({ expected: await version(), changes: { quantity: "4" } }); expect(response.status).toBe(403); expect(state.writes).toBe(0); });
it("rejects employee and site choices outside the permitted roster", async () => { const response = await request(app).patch(path).send({ expected: await version(), changes: { employeeKey: "999", siteLocationId: 99 } }); expect(response.status).toBe(400); expect(state.writes).toBe(0); });
it("preserves reviewed Fleet financial protection", async () => { state.line.fleetBillingMetadata = { reviewed: true }; const response = await request(app).patch(path).send({ expected: await version(), changes: { quantity: "4" } }); expect(response.status).toBe(409); expect(state.writes).toBe(0); });
it("rolls back a correction below settled payments and credits", async () => { state.invoice.paidAmount = "100.00"; const response = await request(app).patch(path).send({ expected: await version(), changes: { quantity: "1" } }); expect(response.status).toBe(409); expect(state.line.quantity).toBe("2.0000"); expect(state.writes).toBe(0); expect(state.audit).toHaveLength(0); });
it("reopens the remaining balance without changing recorded payments", async () => { state.invoice.status = "paid"; state.invoice.paidAmount = "100.00"; const response = await request(app).patch(path).send({ expected: await version(), changes: { quantity: "4" } }); expect(response.status).toBe(200); expect(state.invoice.status).toBe("open"); expect(state.invoice.paidAmount).toBe("100.00"); expect(state.invoice.total).toBe("200.00"); });
it("rejects arbitrary owner and computed-total updates", async () => { const response = await request(app).patch(path).send({ expected: await version(), changes: { vendorId: 99, amount: "1.00" } }); expect(response.status).toBe(400); expect(state.writes).toBe(0); });
