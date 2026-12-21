import { EquipmentSelect } from "@/components/equipment/equipment-select";
import { CardHeading } from "@/components/ui/card-heading";
import "@/pages/office-report-pages.css";
import "@/pages/office-sot.css";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { isWorkHubAdmin, ownerForUser, workHubRequest } from "@/lib/work-hub-client";
import { WorkHubMiniCardButton } from "@/components/work-hub/chrome";
import { downloadCsv, parseCsv } from "./csv";
import { writePayrollImport, type PayrollImport } from "@/lib/payroll-import";
import { z } from "zod/v4";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const PAYMENT_METHODS = ["check", "ach", "wire", "cash", "credit_card", "other"] as const;
const implementationExportDescriptions = {
  payroll: { label: "Payroll hours", includes: "Worker, employer, sponsor, site, and hours", excludes: "Pay rates, wages, and tax data" },
  "quickbooks-time": { label: "QuickBooks time", includes: "Worker, employer, sponsor, site, and hours", excludes: "Pay rates, wages, and tax data" },
  assets: { label: "Inventory and custody", includes: "Asset identity, holder, status, and latest condition", excludes: "Hidden incident details" },
  staffing: { label: "Staffing", includes: "Assignments, employer and sponsor attribution, site, times, and status", excludes: "Compensation and private HR data" },
  safety: { label: "Safety response", includes: "Incident identifier, time, severity, response status, and acknowledgement", excludes: "Medical detail, evidence, and private notes" },
} as const;
type ImplementationExportDataset = keyof typeof implementationExportDescriptions;

async function api(path: string, init?: RequestInit) {
  const response = await fetch(`${BASE}${path}`, { credentials: "include", ...init, headers: { ...(init?.body ? { "content-type": "application/json" } : {}), ...init?.headers } });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error ?? "Request failed");
  }
  return response;
}

function column(header: string[], name: string) {
  return header.findIndex((cell) => cell.trim().toLowerCase() === name.toLowerCase());
}

function UtilityCard({ title, detail, children }: { title: string; detail: string; children: ReactNode }) {
  return (
    <section data-card-layout className="rounded-xl border bg-card p-5">
      <CardHeading as="h2" className="text-xl font-semibold">{title}</CardHeading>
      <p className="my-3 text-sm text-muted-foreground">{detail}</p>
      {children}
    </section>
  );
}

export function ImportExportTools() {
  const { user } = useAuth();
  const admin = isWorkHubAdmin(user);
  const [vendorChoice, setVendorChoice] = useState("");
  const vendorId = user?.role === "admin" ? Number(vendorChoice) : user?.vendorId;
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const vendors = useQuery({
    queryKey: ["payroll-vendors"],
    enabled: admin && user?.role === "admin",
    queryFn: async () => (await api("/api/vendors")).json() as Promise<Array<{ id: number; name: string }>>,
  });
  async function exportInvoices() {
    setError(""); setNotice("");
    const data = await api("/api/invoices?limit=500").then((response) => response.json()) as { items: Array<Record<string, string>> };
    downloadCsv("invoice-register.csv", ["Invoice number", "Status", "Period start", "Period end", "Subtotal", "Tax", "Total", "Paid", "Due"], (data.items ?? []).map((row) => [row.invoiceNumber, row.status, row.periodStart, row.periodEnd, row.subtotal, row.taxTotal, row.total, row.paidAmount, row.dueDate]));
    setNotice(`Exported ${data.items?.length ?? 0} invoices.`);
  }
  async function importPayments(file: File) {
    setError(""); setNotice("");
    const rows = parseCsv(await file.text());
    const header = rows[0];
    const numberCol = column(header, "invoiceNumber");
    const amountCol = column(header, "amount");
    const paidAtCol = column(header, "paidAt");
    const methodCol = column(header, "method");
    const referenceCol = column(header, "referenceNumber");
    if ([numberCol, amountCol, paidAtCol, methodCol].some((index) => index < 0)) throw new Error("Payment CSV needs invoiceNumber, amount, paidAt, and method.");
    const invoices = await api("/api/invoices?limit=500").then((response) => response.json()) as { items: Array<{ id: number; invoiceNumber: string }> };
    const byNumber = new Map((invoices.items ?? []).map((row) => [row.invoiceNumber, row.id]));
    // Validate the whole file before recording its first payment.
    const payments = rows.slice(1).map((row, index) => {
      const invoiceId = byNumber.get(row[numberCol]?.trim());
      const method = row[methodCol]?.trim();
      if (!invoiceId) throw new Error(`Invoice ${row[numberCol]} is not in this company ledger.`);
      if (!PAYMENT_METHODS.includes(method as (typeof PAYMENT_METHODS)[number])) throw new Error(`Method must be ${PAYMENT_METHODS.join(", ")}.`);
      const amount = row[amountCol].trim(), paidAt = row[paidAtCol].trim();
      if (!/^\d+(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) throw new Error(`Row ${index + 2} needs a positive payment amount with at most two decimal places.`);
      if (!z.union([z.iso.date(), z.iso.datetime({ offset: true })]).safeParse(paidAt).success) throw new Error(`Row ${index + 2} needs an ISO payment date.`);
      const referenceNumber = referenceCol < 0 ? undefined : row[referenceCol]?.trim();
      if (referenceNumber && referenceNumber.length > 120) throw new Error(`Row ${index + 2} has a reference longer than 120 characters.`);
      return { invoiceId, amount, paidAt, method, referenceNumber };
    });
    let applied = 0;
    for (const { invoiceId, ...payment } of payments) {
      try {
        await api(`/api/invoices/${invoiceId}/payments`, { method: "POST", body: JSON.stringify(payment) });
        applied += 1;
      } catch (cause) {
        throw new Error(`${applied} payments were recorded before row ${applied + 2} failed. Check the ledger before retrying this file. ${cause instanceof Error ? cause.message : "Request failed"}`);
      }
    }
    setNotice(`Recorded ${applied} payments on the invoice ledger.`);
  }
  async function exportWages() {
    if (!vendorId) throw new Error("Choose the payroll company first.");
    setError(""); setNotice("");
    const data = await api(`/api/payroll/vendors/${vendorId}/employees`).then((response) => response.json()) as { employees: Array<{ id: number; firstName: string; lastName: string }> };
    downloadCsv("payroll-wages.csv", ["employeeId", "firstName", "lastName", "hourlyWage", "deductions"], (data.employees ?? []).map((person) => [person.id, person.firstName, person.lastName, "", ""]));
    setNotice(`Exported ${data.employees?.length ?? 0} employees for wage and deduction import.`);
  }
  async function importWages(file: File) {
    if (!vendorId) throw new Error("Choose the payroll company first.");
    setError(""); setNotice("");
    const rows = parseCsv(await file.text());
    const header = rows[0];
    const idCol = column(header, "employeeId");
    const wageCol = column(header, "hourlyWage");
    const deductionCol = column(header, "deductions");
    if (idCol < 0 || wageCol < 0) throw new Error("Wage CSV needs employeeId and hourlyWage.");
    const imported: PayrollImport = {};
    for (const row of rows.slice(1)) {
      const id = row[idCol]?.trim();
      const hourlyWage = row[wageCol]?.trim();
      if (!/^[1-9]\d*$/.test(id) || !/^\d+(\.\d{1,2})?$/.test(hourlyWage)) throw new Error("Each row needs a numeric employeeId and an hourlyWage like 25.00.");
      imported[id] = { hourlyWage, deductions: deductionCol < 0 ? "" : row[deductionCol]?.trim() ?? "" };
    }
    writePayrollImport(vendorId, imported);
    setNotice(`Loaded ${Object.keys(imported).length} wage and deduction rows onto Payroll.`);
  }
  async function run(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true; setBusy(true);
    try { await action(); } catch (caught) { setError(caught instanceof Error ? caught.message : "Request failed"); }
    finally { running.current = false; setBusy(false); }
  }
  if (!admin) return null;
  return (
    <div className="import-export-tools mt-5 grid gap-5" aria-busy={busy}>
      {user?.role === "admin" && <label className="text-sm">Payroll company<EquipmentSelect disabled={busy} className="mt-1 block rounded border bg-background px-3 py-2" value={vendorChoice} onChange={(event) => { setVendorChoice(event.target.value); setError(""); setNotice(""); }}><option value="">Select company</option>{vendors.data?.map((vendor) => <option key={vendor.id} value={vendor.id}>{vendor.name}</option>)}</EquipmentSelect></label>}
      {vendors.isError && <p role="alert">Payroll companies could not be loaded. <WorkHubMiniCardButton onClick={() => void vendors.refetch()}>Retry companies</WorkHubMiniCardButton></p>}
      <UtilityCard title="Billing / Invoicing export" detail="Download the invoice register from this company's ledger: number, status, period, tax, total, paid, and due date.">
        <WorkHubMiniCardButton disabled={busy} data-tone="green" onClick={() => run(exportInvoices)}>Export invoice register</WorkHubMiniCardButton>
      </UtilityCard>
      <UtilityCard title="Billing / Invoicing import" detail="Record payments onto invoices already in the ledger. Columns: invoiceNumber, amount, paidAt, method, referenceNumber. Methods: check, ach, wire, cash, credit_card, other.">
        <input disabled={busy} aria-label="Invoice payment CSV" type="file" accept=".csv,text/csv" onChange={(event) => { const file = event.target.files?.[0]; if (file) void run(() => importPayments(file)); }} />
      </UtilityCard>
      <UtilityCard title="Payroll export" detail="Download the employee list. Fill hourlyWage and deductions, then import the file onto the Payroll page.">
        <WorkHubMiniCardButton disabled={busy || !vendorId} data-tone="green" onClick={() => run(exportWages)}>Export wage sheet</WorkHubMiniCardButton>
      </UtilityCard>
      <UtilityCard title="Payroll import" detail="Load hourly wages and deductions onto Payroll for this company. Columns: employeeId, hourlyWage, deductions.">
        <input disabled={busy || !vendorId} aria-label="Payroll wage CSV" type="file" accept=".csv,text/csv" onChange={(event) => { const file = event.target.files?.[0]; if (file) void run(() => importWages(file)); }} />
      </UtilityCard>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <p className="text-sm"><a className="underline" href="/admin/billing">Billing / Invoicing</a>{" · "}<a className="underline" href="/admin/payroll">Payroll</a>{" · "}<a className="underline" href="/reports">Reports</a></p>
    </div>
  );
}

export function WorkforceReports() {
  const { user } = useAuth();
  const owner = ownerForUser(user);
  const scopeKey = `${user?.userId}:${user?.activeMembershipId}:${owner?.type}:${owner?.id}`;
  const currentScope = useRef(scopeKey);
  currentScope.current = scopeKey;
  const exportController = useRef<AbortController | null>(null);
  useEffect(() => () => { exportController.current?.abort(); }, [scopeKey]);
  const [implementationDataset, setImplementationDataset] = useState<ImplementationExportDataset>("payroll");
  const exportAccess = useQuery<{ capabilities?: { canViewExports: boolean; allowedExportDatasets: string[] } }>({
    queryKey: ["work-hub", "export-capabilities", user?.userId, user?.activeMembershipId, owner?.type, owner?.id],
    queryFn: () => workHubRequest("/home"),
    enabled: Boolean(owner),
  });
  const grantNames: Record<ImplementationExportDataset, string> = { payroll: "payroll-hours", "quickbooks-time": "quickbooks-time", assets: "inventory-custody", staffing: "staffing", safety: "safety-response" };
  const allowedDatasets = exportAccess.data?.capabilities?.canViewExports ? (Object.keys(grantNames) as ImplementationExportDataset[]).filter((key) => exportAccess.data!.capabilities!.allowedExportDatasets.includes(grantNames[key])) : [];
  const selectedImplementationDataset = allowedDatasets.includes(implementationDataset) ? implementationDataset : allowedDatasets[0] ?? "staffing";
  const implementationExport = useMutation({
    mutationFn: async () => {
      if (!owner || !allowedDatasets.includes(selectedImplementationDataset)) throw new Error("An authorized export dataset is required");
      const controller = new AbortController();
      exportController.current?.abort();
      exportController.current = controller;
      const response = await fetch("/api/work-hub/exports/implementation-a", { method: "POST", credentials: "include", signal: controller.signal, headers: { "content-type": "application/json", "x-vndrly-client": "web" }, body: JSON.stringify({ dataset: selectedImplementationDataset, scope: { ownerOrgType: owner.type, ownerOrgId: owner.id } }) });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? "Export failed");
      const bytes = await response.blob();
      if (controller.signal.aborted || currentScope.current !== scopeKey) throw new Error("Your active company changed. Request the export again.");
      const url = URL.createObjectURL(bytes);
      const link = document.createElement("a");
      link.href = url;
      link.download = `vndrly-${selectedImplementationDataset}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    },
  });
  if (!owner || (exportAccess.isFetched && allowedDatasets.length === 0)) return null;
  return (
    <section data-card-layout className="rounded-xl border bg-card p-5">
      <CardHeading as="h2" className="text-xl font-semibold">Workforce, inventory, and safety</CardHeading>
      <p className="my-3 text-sm text-muted-foreground">Preview exactly what is included before creating an owner-scoped, audited CSV.</p>
      {allowedDatasets.length > 0 ? <>
      <EquipmentSelect aria-label="Implementation A export dataset" value={selectedImplementationDataset} onChange={(event) => setImplementationDataset(event.target.value as ImplementationExportDataset)}>{allowedDatasets.map((value) => <option key={value} value={value}>{implementationExportDescriptions[value].label}</option>)}</EquipmentSelect>
      <div className="my-4 rounded-lg border p-4 text-sm" aria-live="polite">
        <p><strong>Period:</strong> All retained authorized records</p>
        <p><strong>People and sites:</strong> Current company scope only</p>
        <p><strong>Included:</strong> {implementationExportDescriptions[selectedImplementationDataset].includes}</p>
        <p><strong>Excluded:</strong> {implementationExportDescriptions[selectedImplementationDataset].excludes}</p>
      </div>
      <WorkHubMiniCardButton data-tone="green" disabled={implementationExport.isPending} onClick={() => implementationExport.mutate()}>Create audited CSV</WorkHubMiniCardButton>
      </> : null}
      {implementationExport.error instanceof Error && <p role="alert" className="mt-3 text-sm">{implementationExport.error.message}</p>}
    </section>
  );
}
