import { useEffect, useState } from "react";
import { parseExactDecimal, multiplyExact, roundExact, formatExact } from "@workspace/db/format";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { BrandedInput, WorkHubMiniCardButton } from "@/components/work-hub/chrome";
import { SiteComSelect } from "@/components/work-hub/sitecom-select";
import { SingleDateTimeField } from "@/components/work-hub/meeting-date-time-field";
import { Label } from "@/components/ui/label";
import type { AccountingDetailRow } from "./accounting-export-hub";
export type AccountingEditValues = {
  invoiceNumber: string; invoiceDate: string; description: string; quantity: string; unitPrice: string;
  unit: string; lineType: string; taxable: boolean; taxState: string; taxRate: string;
  employeeKey: string; siteLocationId: number;
};
export function accountingAmounts(quantity: string, price: string, taxable: boolean, taxRate: string) {
  const amount = formatExact(roundExact(multiplyExact(parseExactDecimal(quantity), parseExactDecimal(price)), { scale: 2, rounding: "half_away_from_zero" }));
  const taxAmount = taxable ? formatExact(roundExact(multiplyExact(parseExactDecimal(amount), parseExactDecimal(taxRate || "0")), { scale: 2, rounding: "half_away_from_zero" })) : "0";
  return { amount: Number(amount).toFixed(2), taxAmount: Number(taxAmount).toFixed(2) };
}
type Option = { value: string; label: string };
type EditorData = { expected: string; canAmend: boolean; invoice: { invoiceNumber: string; generatedAt: string; status: string }; line: AccountingDetailRow & { fleetBillingMetadata?: unknown }; ticket: { siteLocationId: number; fieldEmployeeId: number | null; gateEmployeeUserId: number | null } | null; employees: Option[]; sites: { id: number; name: string }[] };
function formValues(data: EditorData): AccountingEditValues {
  return { invoiceNumber: data.invoice.invoiceNumber, invoiceDate: "",
    description: data.line.description, quantity: data.line.quantity, unitPrice: data.line.unitPrice,
    unit: data.line.unit ?? "", lineType: data.line.lineType, taxable: data.line.taxable, taxState: data.line.taxState ?? "", taxRate: data.line.taxRate ?? "0",
    employeeKey: data.ticket?.gateEmployeeUserId ? `managed:${data.ticket.gateEmployeeUserId}` : data.ticket?.fieldEmployeeId ? String(data.ticket.fieldEmployeeId) : "none",
    siteLocationId: data.ticket?.siteLocationId ?? 0 };
}
function localDateTime(value: string) {
  const date = new Date(value); if (Number.isNaN(date.valueOf())) return "";
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`;
}
export function AccountingRecordEditor({ row, base, sampleRows, onClose, onSaved }: {
  row: AccountingDetailRow | null; base: string; sampleRows?: AccountingDetailRow[];
  onClose: () => void; onSaved: (row: AccountingDetailRow, values: AccountingEditValues, labels: { employeeName: string; siteName: string }) => void;
}) {
  const [data, setData] = useState<EditorData | null>(null), [values, setValues] = useState<AccountingEditValues | null>(null);
  const [error, setError] = useState(""), [saving, setSaving] = useState(false);
  const url = row?.lineId ? `${base}/accounting-records/${row.invoiceId}/${row.lineId}` : "";
  useEffect(() => {
    setData(null); setValues(null); setError("");
    if (!row) return;
    const controller = new AbortController();
    if (sampleRows) {
      const source = sampleRows.find(line => line.lineId === row.lineId) ?? row;
      const sample: EditorData = { expected: "sample", canAmend: true,
        invoice: { invoiceNumber: source.invoiceNumber, generatedAt: source.invoiceDate ?? new Date().toISOString(), status: "sample" }, line: source,
        ticket: { siteLocationId: source.siteLocationId ?? 1, fieldEmployeeId: source.fieldEmployeeId ?? 1, gateEmployeeUserId: null },
        employees: Array.from(new Map(sampleRows.map(line => [line.fieldEmployeeId, { value: String(line.fieldEmployeeId), label: line.employeeName ?? "Sample worker" }])).values()),
        sites: Array.from(new Map(sampleRows.map(line => [line.siteLocationId, { id: line.siteLocationId ?? 1, name: line.siteName ?? "Sample site" }])).values()) };
      setData(sample); setValues(formValues(sample)); return;
    }
    if (!url) { setError("Reload Reports to load the record's source identifier."); return; }
    fetch(url, { credentials: "include", signal: controller.signal }).then(async response => {
      const body = await response.json(); if (!response.ok) throw Error(body.error ?? "Record could not be loaded");
      if (!controller.signal.aborted) { setData(body); setValues(formValues(body)); }
    }).catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [row, url, sampleRows]);
  const change = <K extends keyof AccountingEditValues>(key: K, value: AccountingEditValues[K]) => setValues(current => current ? { ...current, [key]: value } : current);
  async function changeSite(siteLocationId: number) {
    change("siteLocationId", siteLocationId);
    if (sampleRows || !url) return;
    try {
      const response = await fetch(`${url}?siteId=${siteLocationId}`, { credentials: "include" });
      const body = await response.json(); if (!response.ok) throw Error(body.error ?? "Site options could not be loaded");
      setData(current => current ? { ...current, employees: body.employees } : current);
    } catch (error) { setError(error instanceof Error ? error.message : "Site options could not be loaded"); }
  }
  let calculated = { amount: "", taxAmount: "" };
  try { if (values) calculated = accountingAmounts(values.quantity, values.unitPrice, values.taxable, values.taxRate); } catch {}
  async function save() {
    if (!row || !values || !data?.canAmend || saving) return;
    setError("");
    if (!values.invoiceNumber.trim() || !values.description.trim() || !/^-?\d{1,8}(\.\d{1,4})?$/.test(values.quantity) || !/^-?\d{1,10}(\.\d{1,4})?$/.test(values.unitPrice) || !calculated.amount || !/^\d(\.\d{1,4})?$/.test(values.taxRate) || Number(values.taxRate) > 1) { setError("Enter a description, valid quantity, rate, and tax rate before saving."); return; }
    setSaving(true);
    try {
      if (!sampleRows) {
        const original = formValues(data);
        const changes = Object.fromEntries(Object.entries(values).filter(([key, value]) => value !== original[key as keyof AccountingEditValues] && !(key === "invoiceDate" && !value)).map(([key, value]) => [key, (key === "unit" || key === "taxState") && value === "" ? null : value]));
        if (!Object.keys(changes).length) { onClose(); return; }
        const response = await fetch(url, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expected: data.expected, changes }) });
        const result = await response.json(); if (!response.ok) throw Error(result.error ?? "Record could not be saved");
      }
      onSaved(row, { ...values, invoiceDate: values.invoiceDate || data.invoice.generatedAt }, { employeeName: data.employees.find(person => person.value === values.employeeKey)?.label ?? "", siteName: data.sites.find(site => site.id === values.siteLocationId)?.name ?? "" });
      onClose();
    } catch (error) { setError(error instanceof Error ? error.message : "Record could not be saved"); }
    finally { setSaving(false); }
  }
  const readonly = saving || !data?.canAmend;
  const sourceFieldStyle = { boxSizing: "border-box", width: "100%", height: 36, minHeight: 36, padding: "4px 12px", border: "2px solid var(--brand-primary)", borderRadius: 999, background: "#303236", color: "#ececec", font: "400 14px/20px Inter, sans-serif", boxShadow: "none" } as const;
  const fields = values && data ? <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "12px" }}>
    <label>Invoice number<BrandedInput style={sourceFieldStyle} aria-label="Invoice number" value={values.invoiceNumber} disabled={readonly} onChange={event => change("invoiceNumber", event.target.value)} /></label>
    <SingleDateTimeField label="Invoice date" value={localDateTime(values.invoiceDate)} onChange={value => { if (!readonly && value) change("invoiceDate", new Date(value).toISOString()); }} />
    <label>Employee<SiteComSelect style={sourceFieldStyle} aria-label="Employee" value={values.employeeKey} disabled={readonly || !data.ticket} onChange={event => change("employeeKey", event.target.value)}><option value="none">Unassigned</option>{data.employees.map(person => <option key={person.value} value={person.value}>{person.label}</option>)}</SiteComSelect></label>
    <label>Site<SiteComSelect style={sourceFieldStyle} aria-label="Site" value={String(values.siteLocationId)} disabled={readonly || !data.ticket} onChange={event => void changeSite(Number(event.target.value))}>{data.sites.map(site => <option key={site.id} value={site.id}>{site.name}</option>)}</SiteComSelect></label>
    <label>Description<BrandedInput style={sourceFieldStyle} aria-label="Description" value={values.description} disabled={readonly || Boolean(data.line.fleetBillingMetadata)} onChange={event => change("description", event.target.value)} /></label>
    <label>Line type<SiteComSelect style={sourceFieldStyle} aria-label="Line type" value={values.lineType} disabled={readonly || Boolean(data.line.fleetBillingMetadata)} onChange={event => change("lineType", event.target.value)}>{["labor_regular", "labor_overtime", "materials", "equipment", "mileage", "per_diem", "markup", "discount", "other"].map(type => <option key={type} value={type}>{type.replaceAll("_", " ")}</option>)}</SiteComSelect></label>
    <label>Quantity<BrandedInput style={sourceFieldStyle} aria-label="Quantity" inputMode="decimal" value={values.quantity} disabled={readonly || Boolean(data.line.fleetBillingMetadata)} onChange={event => change("quantity", event.target.value)} /></label>
    <label>Unit rate<BrandedInput style={sourceFieldStyle} aria-label="Unit rate" inputMode="decimal" value={values.unitPrice} disabled={readonly || Boolean(data.line.fleetBillingMetadata)} onChange={event => change("unitPrice", event.target.value)} /></label>
    <label>Unit<BrandedInput style={sourceFieldStyle} aria-label="Unit" value={values.unit} disabled={readonly || Boolean(data.line.fleetBillingMetadata)} onChange={event => change("unit", event.target.value)} /></label>
    <div className="gate-entry-actions"><input type="checkbox" id="record-taxable" checked={values.taxable} disabled={readonly || Boolean(data.line.fleetBillingMetadata)} onChange={event => change("taxable", event.target.checked)} /><Label htmlFor="record-taxable">Taxable</Label></div>
    <label>Tax state<BrandedInput style={sourceFieldStyle} aria-label="Tax state" value={values.taxState} maxLength={2} disabled={readonly || Boolean(data.line.fleetBillingMetadata)} onChange={event => change("taxState", event.target.value.toUpperCase())} /></label>
    <label>Tax rate (0.08 = 8%)<BrandedInput style={sourceFieldStyle} aria-label="Tax rate" inputMode="decimal" value={values.taxRate} disabled={readonly || Boolean(data.line.fleetBillingMetadata)} onChange={event => change("taxRate", event.target.value)} /></label>
    <p>Amount: ${calculated.amount}</p><p>Tax: ${calculated.taxAmount}</p>
    <p style={{ gridColumn: "1 / -1" }}>Status: {data.invoice.status}. Amount and tax recalculate from the source fields; company ownership and payment records stay unchanged.</p>
    {data.line.fleetBillingMetadata ? <p role="status">Reviewed Fleet financial fields use their source-adjustment workflow.</p> : null}
    {!data.canAmend && <p role="status">Office permission is required to amend this record.</p>}
  </div> : null;
  return <Dialog open={Boolean(row)} onOpenChange={open => { if (!open && !saving) onClose(); }}><DialogContent hideClose className="reports-modal" dismissDisabled={saving} footerAction={<WorkHubMiniCardButton disabled={!values || readonly} onClick={() => void save()}>{saving ? "Saving…" : "Save"}</WorkHubMiniCardButton>}><DialogHeader><DialogTitle>Edit record</DialogTitle><DialogDescription>{sampleRows ? "Sample preview only. Saving does not change live records." : "Save amends this record and its linked source. Changes are audited."}</DialogDescription></DialogHeader>{!data && !error && <p role="status">Loading record…</p>}{error && <p role="alert">{error}</p>}{fields}</DialogContent></Dialog>;
}
