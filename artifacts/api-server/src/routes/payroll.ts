import { Router, type IRouter } from "express";
import { and, desc, eq, isNull, lt, or, gt, gte, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db, ticketsTable, ticketCheckInsTable, vendorPeopleTable, vendorsTable, workHubFinanceRecordsTable } from "@workspace/db";
import { getSessionFromRequest, requireSession } from "../lib/session";
import { buildPayrollDraft, payrollBounds, payrollCsv, payrollDraftInput } from "../lib/payroll-draft";
import { buildPrenoteFile, routingNumberValid, type AchAccountType } from "../lib/ach-prenote";
import { ObjectNotFoundError, ObjectStorageService } from "../lib/objectStorage";

const router: IRouter = Router();
export function mayReviewPayroll(session: { role?: string; vendorId?: number | null; vendorRole?: string | null; membershipRole?: string | null } | null, vendorId: number): boolean {
  if (!session || !Number.isSafeInteger(vendorId) || vendorId < 1) return false;
  return session.role === "admin" || (session.role === "vendor" && session.vendorId === vendorId && (session.membershipRole === "admin" || session.vendorRole === "office" || session.vendorRole === "both"));
}
router.get("/payroll/vendors/:vendorId/employees", requireSession, async (req, res) => {
  const vendorId = Number(req.params.vendorId);
  if (!mayReviewPayroll(getSessionFromRequest(req), vendorId)) { res.status(403).json({ error: "Payroll office access required" }); return; }
  const employees = await db.select({ id: vendorPeopleTable.id, firstName: vendorPeopleTable.firstName, lastName: vendorPeopleTable.lastName }).from(vendorPeopleTable).where(eq(vendorPeopleTable.vendorId, vendorId));
  const profiles = await db.select({ recordKey: workHubFinanceRecordsTable.recordKey, data: workHubFinanceRecordsTable.data }).from(workHubFinanceRecordsTable).where(and(eq(workHubFinanceRecordsTable.orgType, "vendor"), eq(workHubFinanceRecordsTable.orgId, vendorId), eq(workHubFinanceRecordsTable.kind, "payroll_profile")));
  const saved = new Map(profiles.map((row) => [row.recordKey, profileView(row.data)]));
  res.json({ employees: employees.map((person) => { const { documents: _documents, directDeposit: _deposit, ...pay } = saved.get(String(person.id)) ?? profileView(null); return { ...person, ...pay }; }) });
});
router.get("/payroll/vendors/:vendorId/employees/:employeeId/profile", requireSession, async (req, res) => {
  const vendorId = Number(req.params.vendorId), employeeId = Number(req.params.employeeId);
  if (!mayReviewPayroll(getSessionFromRequest(req), vendorId)) { res.status(403).json({ error: "Payroll office access required" }); return; }
  const [person] = await db.select({ id: vendorPeopleTable.id }).from(vendorPeopleTable).where(and(eq(vendorPeopleTable.id, employeeId), eq(vendorPeopleTable.vendorId, vendorId), isNull(vendorPeopleTable.deletedAt)));
  if (!person) { res.status(404).json({ error: "Employee not found" }); return; }
  const [profile] = await db.select({ data: workHubFinanceRecordsTable.data }).from(workHubFinanceRecordsTable).where(and(eq(workHubFinanceRecordsTable.orgType, "vendor"), eq(workHubFinanceRecordsTable.orgId, vendorId), eq(workHubFinanceRecordsTable.kind, "payroll_profile"), eq(workHubFinanceRecordsTable.recordKey, String(employeeId))));
  const view = profileView(profile?.data);
  res.json({ ...view, history: await payrollHistory(vendorId, employeeId) });
});
router.put("/payroll/vendors/:vendorId/employees/:employeeId/profile", requireSession, async (req, res) => {
  const vendorId = Number(req.params.vendorId), employeeId = Number(req.params.employeeId);
  const session = getSessionFromRequest(req);
  if (!mayReviewPayroll(session, vendorId)) { res.status(403).json({ error: "Payroll office access required" }); return; }
  const [person] = await db.select({ id: vendorPeopleTable.id }).from(vendorPeopleTable).where(and(eq(vendorPeopleTable.id, employeeId), eq(vendorPeopleTable.vendorId, vendorId), isNull(vendorPeopleTable.deletedAt)));
  if (!person) { res.status(404).json({ error: "Employee not found" }); return; }
  const payBasis = PAY_BASES.includes(req.body?.payBasis) ? req.body.payBasis : null;
  const payRate = moneyOrBlank(req.body?.payRate ?? req.body?.hourlyWage);
  const withholding = moneyOrBlank(req.body?.withholding);
  const documents = z.array(employmentDocument).max(EMPLOYMENT_DOCUMENTS.length).safeParse(req.body?.documents ?? []);
  const [existing] = await db.select({ data: workHubFinanceRecordsTable.data }).from(workHubFinanceRecordsTable).where(and(eq(workHubFinanceRecordsTable.orgType, "vendor"), eq(workHubFinanceRecordsTable.orgId, vendorId), eq(workHubFinanceRecordsTable.kind, "payroll_profile"), eq(workHubFinanceRecordsTable.recordKey, String(employeeId))));
  const directDeposit = resolveDirectDeposit(req.body?.directDeposit, storedDeposit(existing?.data));
  if (!payBasis || payRate === null || withholding === null || !documents.success || new Set(documents.data.map((file) => file.kind)).size !== documents.data.length || directDeposit === "invalid") { res.status(400).json({ error: directDeposit === "invalid" ? "Enter the account holder, a valid routing number, and the account number" : "Pay rate and withholding must be dollar amounts" }); return; }
  const createdBy = session?.userId;
  if (createdBy == null) { res.status(401).json({ error: "Sign in required" }); return; }
  const data = { payBasis, payRate, hourlyWage: payRate, withholding, documents: documents.data, directDeposit };
  await db.insert(workHubFinanceRecordsTable).values({ orgType: "vendor", orgId: vendorId, kind: "payroll_profile", recordKey: String(employeeId), data, createdBy }).onConflictDoUpdate({ target: [workHubFinanceRecordsTable.orgType, workHubFinanceRecordsTable.orgId, workHubFinanceRecordsTable.kind, workHubFinanceRecordsTable.recordKey], set: { data, updatedAt: new Date() } });
  res.json({ ...profileView(data), history: await payrollHistory(vendorId, employeeId) });
});
router.get("/payroll/vendors/:vendorId/employees/:employeeId/documents/:kind", requireSession, async (req, res) => {
  const vendorId = Number(req.params.vendorId), employeeId = Number(req.params.employeeId);
  if (!mayReviewPayroll(getSessionFromRequest(req), vendorId)) { res.status(403).json({ error: "Payroll office access required" }); return; }
  const [person] = await db.select({ id: vendorPeopleTable.id }).from(vendorPeopleTable).where(and(eq(vendorPeopleTable.id, employeeId), eq(vendorPeopleTable.vendorId, vendorId), isNull(vendorPeopleTable.deletedAt)));
  if (!person) { res.status(404).json({ error: "Employee not found" }); return; }
  const [profile] = await db.select({ data: workHubFinanceRecordsTable.data }).from(workHubFinanceRecordsTable).where(and(eq(workHubFinanceRecordsTable.orgType, "vendor"), eq(workHubFinanceRecordsTable.orgId, vendorId), eq(workHubFinanceRecordsTable.kind, "payroll_profile"), eq(workHubFinanceRecordsTable.recordKey, String(employeeId))));
  const file = profileView(profile?.data).documents.find((item) => item.kind === req.params.kind);
  if (!file) { res.status(404).json({ error: "Document not found" }); return; }
  try {
    const object = await new ObjectStorageService().getStoredObject(file.objectPath);
    const name = file.fileName.replace(/[^\w.\- ]+/g, "") || "document";
    res.setHeader("Content-Type", object.contentType || file.contentType);
    res.setHeader("Content-Disposition", `inline; filename="${name}"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.send(object.body);
  } catch (error) {
    if (error instanceof ObjectNotFoundError) { res.status(404).json({ error: "Document not found" }); return; }
    throw error;
  }
});
router.get("/payroll/vendors/:vendorId/direct-deposit", requireSession, async (req, res) => {
  const vendorId = Number(req.params.vendorId);
  if (!mayReviewPayroll(getSessionFromRequest(req), vendorId)) { res.status(403).json({ error: "Payroll office access required" }); return; }
  const [row] = await db.select({ data: workHubFinanceRecordsTable.data }).from(workHubFinanceRecordsTable).where(and(eq(workHubFinanceRecordsTable.orgType, "vendor"), eq(workHubFinanceRecordsTable.orgId, vendorId), eq(workHubFinanceRecordsTable.kind, "payroll_ach_company"), eq(workHubFinanceRecordsTable.recordKey, "originator")));
  res.json(publicCompany(row?.data));
});
router.put("/payroll/vendors/:vendorId/direct-deposit", requireSession, async (req, res) => {
  const vendorId = Number(req.params.vendorId);
  const session = getSessionFromRequest(req);
  if (!mayReviewPayroll(session, vendorId)) { res.status(403).json({ error: "Payroll office access required" }); return; }
  const [existing] = await db.select({ data: workHubFinanceRecordsTable.data }).from(workHubFinanceRecordsTable).where(and(eq(workHubFinanceRecordsTable.orgType, "vendor"), eq(workHubFinanceRecordsTable.orgId, vendorId), eq(workHubFinanceRecordsTable.kind, "payroll_ach_company"), eq(workHubFinanceRecordsTable.recordKey, "originator")));
  const company = resolveCompany(req.body, storedDeposit(existing?.data));
  if (!company) { res.status(400).json({ error: "Enter the company name, EIN, bank name, a valid routing number, and the funding account" }); return; }
  const createdBy = session?.userId;
  if (createdBy == null) { res.status(401).json({ error: "Sign in required" }); return; }
  const prior = (existing?.data ?? {}) as { status?: string; lastTestAt?: string };
  const data = { ...company, status: prior.status === "tested" ? "tested" : "saved", lastTestAt: prior.lastTestAt ?? null };
  await db.insert(workHubFinanceRecordsTable).values({ orgType: "vendor", orgId: vendorId, kind: "payroll_ach_company", recordKey: "originator", data, createdBy }).onConflictDoUpdate({ target: [workHubFinanceRecordsTable.orgType, workHubFinanceRecordsTable.orgId, workHubFinanceRecordsTable.kind, workHubFinanceRecordsTable.recordKey], set: { data, updatedAt: new Date() } });
  res.json(publicCompany(data));
});
router.post("/payroll/vendors/:vendorId/direct-deposit/test", requireSession, async (req, res) => {
  const vendorId = Number(req.params.vendorId);
  const session = getSessionFromRequest(req);
  if (!mayReviewPayroll(session, vendorId)) { res.status(403).json({ error: "Payroll office access required" }); return; }
  const [companyRow] = await db.select({ data: workHubFinanceRecordsTable.data }).from(workHubFinanceRecordsTable).where(and(eq(workHubFinanceRecordsTable.orgType, "vendor"), eq(workHubFinanceRecordsTable.orgId, vendorId), eq(workHubFinanceRecordsTable.kind, "payroll_ach_company"), eq(workHubFinanceRecordsTable.recordKey, "originator")));
  const company = storedDeposit(companyRow?.data);
  const companyFields = (companyRow?.data ?? {}) as { companyName?: string; ein?: string; bankName?: string };
  if (!company || !companyFields.companyName || !/^\d{9}$/.test(companyFields.ein ?? "") || !companyFields.bankName) { res.status(400).json({ error: "Save the company bank setup before creating a test file" }); return; }
  const profiles = await db.select({ recordKey: workHubFinanceRecordsTable.recordKey, data: workHubFinanceRecordsTable.data }).from(workHubFinanceRecordsTable).where(and(eq(workHubFinanceRecordsTable.orgType, "vendor"), eq(workHubFinanceRecordsTable.orgId, vendorId), eq(workHubFinanceRecordsTable.kind, "payroll_profile")));
  const employees = profiles.flatMap((row) => {
    const deposit = storedDeposit(row.data);
    return deposit ? [{ name: deposit.accountHolder, routingNumber: deposit.routingNumber, accountNumber: deposit.accountNumber, accountType: deposit.accountType, identification: row.recordKey }] : [];
  });
  const file = buildPrenoteFile({ name: companyFields.companyName, ein: companyFields.ein!, bankName: companyFields.bankName, routingNumber: company.routingNumber, accountNumber: company.accountNumber, accountType: company.accountType, identification: "COMPANY" }, employees, new Date());
  const testedAt = new Date().toISOString();
  const data = { ...companyRow!.data as object, status: "tested", lastTestAt: testedAt };
  await db.update(workHubFinanceRecordsTable).set({ data, updatedAt: new Date() }).where(and(eq(workHubFinanceRecordsTable.orgType, "vendor"), eq(workHubFinanceRecordsTable.orgId, vendorId), eq(workHubFinanceRecordsTable.kind, "payroll_ach_company"), eq(workHubFinanceRecordsTable.recordKey, "originator")));
  res.json({ status: "file_created", submittedToBank: false, fileName: `ach-prenote-${vendorId}.txt`, employeeCount: employees.length, file, message: "This prenote file has zero amounts. Give it to the company's bank to test. VNDRLY did not submit it or move money." });
});
router.post("/payroll/vendors/:vendorId/:action", requireSession, async (req, res) => {
  const vendorId = Number(req.params.vendorId);
  if (!mayReviewPayroll(getSessionFromRequest(req), vendorId)) { res.status(403).json({ error: "Payroll office access required" }); return; }
  if (!["preview", "export", "run"].includes(String(req.params.action))) { res.status(404).end(); return; }
  const parsed = payrollDraftInput.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Confirm wages and enter a valid period and overtime policy" }); return; }
  let bounds;
  try { bounds = payrollBounds(parsed.data); } catch (error) { res.status(400).json({ error: error instanceof Error ? error.message : "Invalid period" }); return; }
  const [vendor] = await db.select({ id: vendorsTable.id }).from(vendorsTable).where(eq(vendorsTable.id, vendorId));
  if (!vendor) { res.status(404).json({ error: "Vendor not found" }); return; }
  const sessions = await db.select({ id: ticketCheckInsTable.id, ticketId: ticketCheckInsTable.ticketId, employeeId: ticketCheckInsTable.employeeId, employeeName: sql<string>`${vendorPeopleTable.firstName} || ' ' || ${vendorPeopleTable.lastName}`, checkInAt: ticketCheckInsTable.checkInAt, checkOutAt: ticketCheckInsTable.checkOutAt })
    .from(ticketCheckInsTable).innerJoin(ticketsTable, eq(ticketsTable.id, ticketCheckInsTable.ticketId)).innerJoin(vendorPeopleTable, eq(vendorPeopleTable.id, ticketCheckInsTable.employeeId))
    .where(and(eq(ticketsTable.vendorId, vendorId), eq(vendorPeopleTable.vendorId, vendorId), lt(ticketCheckInsTable.checkInAt, new Date(bounds.end)), or(gte(ticketCheckInsTable.checkInAt, new Date(bounds.contextStart)), isNull(ticketCheckInsTable.checkOutAt), gt(ticketCheckInsTable.checkOutAt, new Date(bounds.contextStart)))))
    .orderBy(ticketCheckInsTable.checkInAt, ticketCheckInsTable.id).limit(20001);
  if (sessions.length > 20000) { res.status(422).json({ error: "Too many sessions; choose a shorter period" }); return; }
  const draft = buildPayrollDraft(parsed.data, sessions.map((row) => ({ ...row, checkInAt: row.checkInAt.toISOString(), checkOutAt: row.checkOutAt?.toISOString() ?? null })));
  res.setHeader("Cache-Control", "no-store");
  if (req.params.action === "run") {
    const deductions = z.array(z.object({ employeeId: z.number().int().positive(), amount: z.string() }).strict()).max(1000).safeParse(req.body.deductions ?? []);
    if (!deductions.success) { res.status(400).json({ error: "Enter each deduction as a dollar amount" }); return; }
    if (!draft.exportable) { res.status(409).json({ error: draft.issues[0] ?? "Payroll could not be run", issues: draft.issues }); return; }
    const grossByEmployee = new Map<number, { name: string; grossCents: number }>();
    for (const row of draft.rows) {
      const grossCents = dollarsToCents(row.grossPay);
      if (grossCents === null) { res.status(422).json({ error: "Gross pay could not be read" }); return; }
      const current = grossByEmployee.get(row.employeeId) ?? { name: row.employeeName, grossCents: 0 };
      current.grossCents += grossCents;
      grossByEmployee.set(row.employeeId, current);
    }
    if (!grossByEmployee.size) { res.status(422).json({ error: "No closed time in this pay period" }); return; }
    const deductionByEmployee = new Map(deductions.data.map((row) => [row.employeeId, row.amount.trim() === "" ? 0 : dollarsToCents(row.amount)]));
    const employees = [...grossByEmployee.entries()].map(([employeeId, person]) => {
      const deductionCents = deductionByEmployee.get(employeeId) ?? 0;
      return { employeeId, name: person.name, grossCents: person.grossCents, deductionCents, netCents: deductionCents === null ? null : person.grossCents - deductionCents };
    });
    if (employees.some((employee) => employee.deductionCents === null || employee.netCents === null || employee.netCents < 0)) { res.status(400).json({ error: "Deductions must be a dollar amount no higher than gross pay" }); return; }
    const grossCents = employees.reduce((sum, employee) => sum + employee.grossCents, 0);
    const deductionCents = employees.reduce((sum, employee) => sum + (employee.deductionCents ?? 0), 0);
    const data = { status: "submitted", periodStart: parsed.data.from, periodEnd: parsed.data.to, currency: "USD", grossCents, deductionCents, netCents: grossCents - deductionCents, employees, fingerprint: draft.fingerprint, submittedAt: new Date().toISOString() };
    const session = getSessionFromRequest(req);
    const createdBy = session?.userId;
    if (createdBy == null) { res.status(401).json({ error: "Sign in required" }); return; }
    await db.insert(workHubFinanceRecordsTable).values({ orgType: "vendor", orgId: vendorId, kind: "payroll_run", recordKey: `${parsed.data.from}:${parsed.data.to}`, data, createdBy }).onConflictDoUpdate({ target: [workHubFinanceRecordsTable.orgType, workHubFinanceRecordsTable.orgId, workHubFinanceRecordsTable.kind, workHubFinanceRecordsTable.recordKey], set: { data, updatedAt: new Date() } });
    res.json({ ...draft, payrollRun: data });
    return;
  }
  if (req.params.action === "export") {
    if (!draft.exportable || req.body.fingerprint !== draft.fingerprint) { res.status(409).json({ error: "Preview changed or has unresolved issues. Review again before exporting." }); return; }
    res.setHeader("Content-Disposition", `attachment; filename="gross-pay-${vendorId}-${parsed.data.from}.csv"`);
    res.type("text/csv").send(payrollCsv(parsed.data, draft));
    return;
  }
  res.json(draft);
});
const PAY_BASES = ["hourly", "daily", "monthly", "yearly"] as const;
const EMPLOYMENT_DOCUMENTS = ["social_security_card", "drivers_license", "passport", "form_i9", "form_w4", "state_withholding", "direct_deposit"] as const;
const employmentDocument = z.object({
  kind: z.enum(EMPLOYMENT_DOCUMENTS),
  fileName: z.string().trim().min(1).max(200),
  objectPath: z.string().regex(/^\/objects\/uploads\/[0-9a-f-]{36}$/i),
  contentType: z.string().regex(/^image\/(jpeg|png|webp|gif|heic|heif)$|^application\/pdf$/),
}).strict();
type EmploymentDocument = z.infer<typeof employmentDocument>;
type StoredDeposit = { accountHolder: string; routingNumber: string; accountNumber: string; accountType: AchAccountType };
function storedDeposit(value: unknown): StoredDeposit | null {
  if (!value || typeof value !== "object") return null;
  const record = value as { directDeposit?: unknown };
  const deposit = ("directDeposit" in record ? record.directDeposit : record) as Partial<StoredDeposit> | null;
  const accountType = deposit?.accountType;
  if (!deposit || typeof deposit.routingNumber !== "string" || typeof deposit.accountNumber !== "string" || !routingNumberValid(deposit.routingNumber) || !/^\d{4,17}$/.test(deposit.accountNumber) || (accountType !== "checking" && accountType !== "savings")) return null;
  return { accountHolder: String(deposit.accountHolder ?? "").slice(0, 22), routingNumber: deposit.routingNumber, accountNumber: deposit.accountNumber, accountType };
}
function maskedDeposit(deposit: StoredDeposit | null) {
  return deposit ? { accountHolder: deposit.accountHolder, routingNumber: deposit.routingNumber, accountLast4: deposit.accountNumber.slice(-4), accountType: deposit.accountType } : null;
}
function resolveDirectDeposit(value: unknown, existing: StoredDeposit | null): StoredDeposit | null | "invalid" {
  if (value == null) return null;
  const holder = String((value as { accountHolder?: string }).accountHolder ?? "").trim();
  const routingNumber = String((value as { routingNumber?: string }).routingNumber ?? "").trim();
  const accountType = (value as { accountType?: string }).accountType;
  const entered = String((value as { accountNumber?: string }).accountNumber ?? "").trim();
  if (!holder && !routingNumber && !entered && !existing) return null;
  const accountNumber = entered || (existing && existing.routingNumber === routingNumber && existing.accountType === accountType ? existing.accountNumber : "");
  if (holder.length < 1 || holder.length > 22 || !routingNumberValid(routingNumber) || !/^\d{4,17}$/.test(accountNumber) || (accountType !== "checking" && accountType !== "savings")) return "invalid";
  return { accountHolder: holder, routingNumber, accountNumber, accountType };
}
function publicCompany(value: unknown) {
  const data = (value ?? {}) as { companyName?: string; ein?: string; bankName?: string; status?: string; lastTestAt?: string | null };
  const deposit = storedDeposit(value);
  return { companyName: data.companyName ?? "", ein: data.ein ?? "", bankName: data.bankName ?? "", routingNumber: deposit?.routingNumber ?? "", accountLast4: deposit?.accountNumber.slice(-4) ?? "", accountType: deposit?.accountType ?? "checking", status: data.status ?? "", lastTestAt: data.lastTestAt ?? null };
}
function resolveCompany(value: unknown, existing: StoredDeposit | null): (StoredDeposit & { companyName: string; ein: string; bankName: string }) | null {
  const body = (value ?? {}) as { companyName?: string; ein?: string; bankName?: string; routingNumber?: string; accountNumber?: string; accountType?: string };
  const companyName = String(body.companyName ?? "").trim();
  const ein = String(body.ein ?? "").replace(/\D/g, "");
  const bankName = String(body.bankName ?? "").trim();
  const deposit = resolveDirectDeposit({ accountHolder: companyName, routingNumber: body.routingNumber, accountNumber: body.accountNumber, accountType: body.accountType }, existing);
  if (deposit === "invalid" || !deposit || companyName.length < 1 || companyName.length > 16 || !/^\d{9}$/.test(ein) || bankName.length < 1 || bankName.length > 23) return null;
  return { ...deposit, accountHolder: companyName, companyName, ein, bankName };
}
function profileView(value: unknown) {
  const data = (value ?? {}) as { payBasis?: string; payRate?: string; hourlyWage?: string; withholding?: string; documents?: EmploymentDocument[] };
  const payBasis = PAY_BASES.includes(data.payBasis as typeof PAY_BASES[number]) ? data.payBasis as typeof PAY_BASES[number] : "hourly";
  const payRate = typeof data.payRate === "string" ? data.payRate : typeof data.hourlyWage === "string" ? data.hourlyWage : "";
  const documents = (data.documents ?? []).filter((file) => employmentDocument.safeParse(file).success);
  return { payBasis, payRate, hourlyWage: payRate, withholding: typeof data.withholding === "string" ? data.withholding : "", documents, directDeposit: maskedDeposit(storedDeposit(data)) };
}
function moneyOrBlank(value: unknown): string | null {
  const text = String(value ?? "").trim();
  if (!text) return "";
  return /^(\d+)(?:\.\d{1,2})?$/.test(text) ? text : null;
}
async function payrollHistory(vendorId: number, employeeId: number) {
  const runs = await db.select({ data: workHubFinanceRecordsTable.data, updatedAt: workHubFinanceRecordsTable.updatedAt }).from(workHubFinanceRecordsTable).where(and(eq(workHubFinanceRecordsTable.orgType, "vendor"), eq(workHubFinanceRecordsTable.orgId, vendorId), eq(workHubFinanceRecordsTable.kind, "payroll_run"))).orderBy(desc(workHubFinanceRecordsTable.updatedAt)).limit(50);
  return runs.flatMap((run) => {
    const data = run.data as { periodStart?: string; periodEnd?: string; status?: string; employees?: Array<{ employeeId: number; grossCents: number; deductionCents: number; netCents: number }> };
    const line = data.employees?.find((employee) => employee.employeeId === employeeId);
    if (!line) return [];
    const money = (cents: number) => `${Math.trunc(cents / 100)}.${String(Math.abs(cents % 100)).padStart(2, "0")}`;
    return [{ periodStart: data.periodStart ?? "", periodEnd: data.periodEnd ?? "", status: data.status ?? "", gross: money(line.grossCents), withholding: money(line.deductionCents), net: money(line.netCents) }];
  });
}
function dollarsToCents(value: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}
export default router;
