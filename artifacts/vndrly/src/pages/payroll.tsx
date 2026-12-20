import { CardHeading } from "@/components/ui/card-heading";
import "./payroll-page.css";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import i18n from "@/lib/i18n";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Download, Calculator } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { Input } from "@/components/ui/input";
import { PngPillButton } from "@/components/png-pill-rollover";
import { BrandedSelect } from "@/components/work-hub/chrome";
import { readPayrollImport } from "@/lib/payroll-import";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
type Employee = { id: number; firstName: string; lastName: string; hourlyWage?: string; withholding?: string };
function toCents(value: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}
function fromCents(cents: number): string {
  return `${Math.trunc(cents / 100)}.${String(Math.abs(cents % 100)).padStart(2, "0")}`;
}
type Draft = { fingerprint: string; exportable: boolean; grossPay: string; issues: string[]; rows: Array<{ sessionId: number; employeeId: number; employeeName: string; start: string; end: string; regularHours: string; overtimeHours: string; hourlyWage: string; grossPay: string }> };
function PayRun({ draft, deductions, stale, reviewed }: { draft: Draft; deductions: Record<string, string>; stale: boolean; reviewed: boolean }) {
  const { t } = useTranslation();
  const people = new Map<number, { name: string; gross: number }>();
  for (const row of draft.rows) {
    const gross = toCents(row.grossPay);
    if (gross === null) continue;
    const current = people.get(row.employeeId) ?? { name: row.employeeName, gross: 0 };
    current.gross += gross;
    people.set(row.employeeId, current);
  }
  const lines = [...people.entries()].map(([id, person]) => {
    const entered = deductions[`${id}`]?.trim() ?? "";
    const deduction = entered === "" ? 0 : toCents(entered);
    return { id, name: person.name, gross: person.gross, deduction, net: deduction === null ? null : person.gross - deduction };
  });
  if (!lines.length) return null;
  const invalid = lines.some((line) => line.deduction === null);
  const exceeded = lines.find((line) => line.net !== null && line.net < 0);
  const ready = !invalid && !exceeded && !stale && reviewed && draft.exportable;
  const net = lines.reduce((sum, line) => sum + (line.net ?? 0), 0);
  function download() {
    if (!ready) return;
    const cell = (value: string | number) => {
      const text = String(value);
      const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const header = ["Employee ID", "Employee", "Gross USD", "Deductions USD", "Net USD"];
    const body = lines.map((line) => [line.id, line.name, fromCents(line.gross), fromCents(line.deduction ?? 0), fromCents(line.net ?? 0)].map(cell).join(","));
    const url = URL.createObjectURL(new Blob([[header.join(","), ...body].join("\n")], { type: "text/csv" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "pay-run.csv";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <section className="space-y-3 border-t pt-4"><CardHeading as="h2" className="text-lg font-semibold">{t("payrollDraft.payRun")}</CardHeading><p>{t("payrollDraft.net", { amount: invalid || exceeded ? "—" : fromCents(net) })}</p>{invalid && <p role="alert">{t("payrollDraft.deductionInvalid")}</p>}{exceeded && <p role="alert">{t("payrollDraft.deductionExceeds", { name: exceeded.name })}</p>}<div className="app-scroll-table overflow-x-auto"><table className="w-full text-sm"><thead><tr>{[t("payrollDraft.employee"), t("payrollDraft.grossUsd"), t("payrollDraft.deductionUsd"), t("payrollDraft.netUsd")].map((heading) => <th className="text-left p-2" key={heading}>{heading}</th>)}</tr></thead><tbody>{lines.map((line) => <tr className="border-t" key={line.id}><td className="p-2">{line.name}</td><td>{fromCents(line.gross)}</td><td>{line.deduction === null ? "—" : fromCents(line.deduction)}</td><td>{line.net === null || line.net < 0 ? "—" : fromCents(line.net)}</td></tr>)}</tbody></table></div><button type="button" className="vendor-mini-card-button" disabled={!ready} onClick={download}><Download size={18} />{t("payrollDraft.payRunCsv")}</button></section>;
}
async function request(path: string, body?: unknown) {
  const response = await fetch(`${BASE}/api${path}`, { credentials: "include", ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  if (!response.ok) { const error = await response.json(); throw new Error(error.error ?? i18n.t("payrollDraft.requestFailed")); }
  return response;
}
export default function PayrollPage({ embedded = false }: { embedded?: boolean }) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const membership = user?.availableMemberships.find((m) => m.id === user.activeMembershipId);
  const allowed = user?.role === "admin" || (user?.role === "vendor" && (membership?.role === "admin" || user.vendorRole === "office" || user.vendorRole === "both"));
  const [selectedVendor, setSelectedVendor] = useState("");
  const vendorId = user?.role === "admin" ? Number(selectedVendor) : user?.vendorId;
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [timeZone, setTimeZone] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [weekStartsOn, setWeekStartsOn] = useState("1");
  const [daily, setDaily] = useState("");
  const [weekly, setWeekly] = useState("40");
  const [multiplier, setMultiplier] = useState("1.5");
  const [rates, setRates] = useState<Record<string, string>>({});
  const [deductions, setDeductions] = useState<Record<string, string>>({});
  const [confirmed, setConfirmed] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [previewInput, setPreviewInput] = useState("");
  const vendors = useQuery({ queryKey: ["payroll-vendors"], enabled: allowed && user?.role === "admin", queryFn: async () => (await request("/vendors")).json() as Promise<Array<{ id: number; name: string }>> });
  const employees = useQuery({ queryKey: ["payroll-employees", vendorId], enabled: Boolean(allowed && vendorId), queryFn: async () => (await request(`/payroll/vendors/${vendorId}/employees`)).json() as Promise<{ employees: Employee[] }> });
  useEffect(() => {
    if (!vendorId) return;
    const people = employees.data?.employees ?? [];
    setRates((current) => {
      const next = { ...current };
      for (const person of people) {
        const key = `${vendorId}:${person.id}`;
        if (!next[key] && person.hourlyWage) next[key] = person.hourlyWage;
      }
      return next;
    });
    setDeductions((current) => {
      const next = { ...current };
      for (const person of people) if (current[`${person.id}`] === undefined && person.withholding) next[`${person.id}`] = person.withholding;
      return next;
    });
    const saved = readPayrollImport(vendorId);
    const ids = Object.keys(saved);
    if (!ids.length) return;
    setRates((current) => {
      const next = { ...current };
      for (const id of ids) {
        const key = `${vendorId}:${id}`;
        if (!next[key] && saved[id]?.hourlyWage) next[key] = saved[id].hourlyWage;
      }
      return next;
    });
    setDeductions((current) => {
      const next = { ...current };
      for (const id of ids) if (next[id] === undefined && saved[id]?.deductions) next[id] = saved[id].deductions;
      return next;
    });
  }, [vendorId, employees.data]);
  const payload = { from, to, timeZone, weekStartsOn: Number(weekStartsOn), dailyOvertimeHours: daily === "" ? null : Number(daily), weeklyOvertimeHours: Number(weekly), overtimeMultiplier: multiplier, rates: (employees.data?.employees ?? []).filter((e) => rates[`${vendorId}:${e.id}`]?.trim()).map((e) => ({ employeeId: e.id, hourlyWage: rates[`${vendorId}:${e.id}`] })), confirmed };
  const currentInput = JSON.stringify({ vendorId, ...payload });
  const latestInput = useRef(currentInput);
  latestInput.current = currentInput;
  const stale = previewInput !== currentInput;
  async function preview() {
    if (busy || !employees.data || employees.isError) return;
    setBusy(true); setError(""); setReviewed(false); setDraft(null);
    try { const response = await request(`/payroll/vendors/${vendorId}/run`, { ...payload, deductions: (employees.data?.employees ?? []).map((person) => ({ employeeId: person.id, amount: deductions[`${person.id}`]?.trim() || "0" })) }); const result = await response.json(); if (latestInput.current !== currentInput) return; setDraft(result); setPreviewInput(currentInput); }
    catch (e) { if (latestInput.current === currentInput) setError(e instanceof Error ? e.message : t("payrollDraft.previewFailed")); }
    finally { setBusy(false); }
  }
  async function exportCsv() {
    if (!draft || stale || !reviewed) return;
    setBusy(true); setError("");
    try {
      const response = await request(`/payroll/vendors/${vendorId}/export`, { ...payload, fingerprint: draft.fingerprint });
      const bytes = await response.blob();
      if (latestInput.current !== currentInput) return;
      const url = URL.createObjectURL(bytes);
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = `gross-pay-${vendorId}-${from}.csv`; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setError(e instanceof Error ? e.message : t("payrollDraft.exportFailed")); setReviewed(false); }
    finally { setBusy(false); }
  }
  if (!allowed) return <div className="p-6">{t("payrollDraft.denied")}</div>;
  return <section aria-label={t("payrollDraft.title")} className={embedded ? "payroll-run" : "payroll-run p-6 max-w-6xl mx-auto"}>
    {!embedded && <div className="flex items-center justify-between"><h1 className="text-2xl font-semibold">{t("payrollDraft.title")}</h1><Link href="/reports" className="underline">{t("payrollDraft.reports")}</Link></div>}
    <p className="text-sm text-muted-foreground">{t("payrollDraft.description")}</p>
    <section className="space-y-3">
    <CardHeading as="h2" className="text-lg font-semibold">{t("payrollDraft.stepPeriod")}</CardHeading>
    {user?.role === "admin" && <label className="block">{t("payrollDraft.vendor")}<BrandedSelect value={selectedVendor} onChange={(e) => { setSelectedVendor(e.target.value); setDraft(null); setConfirmed(false); }}><option value="">{t("payrollDraft.selectVendor")}</option>{vendors.data?.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</BrandedSelect></label>}
    {vendors.isError && <p role="alert">{t("payrollDraft.loadFailed")} <button type="button" className="vendor-mini-card-button" onClick={() => void vendors.refetch()}>Retry companies</button></p>}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" onChange={() => setConfirmed(false)}>
      <label>{t("payrollDraft.from")}<Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
      <label>{t("payrollDraft.to")}<Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
      <label>{t("payrollDraft.timeZone")}<Input value={timeZone} onChange={(e) => setTimeZone(e.target.value)} /></label>
      <label>{t("payrollDraft.weekStarts")}<BrandedSelect aria-label={t("payrollDraft.weekStarts")} value={weekStartsOn} onChange={(e) => setWeekStartsOn(e.target.value)}>{[t("payrollDraft.sunday"), t("payrollDraft.monday"), t("payrollDraft.tuesday"), t("payrollDraft.wednesday"), t("payrollDraft.thursday"), t("payrollDraft.friday"), t("payrollDraft.saturday")].map((day, i) => <option key={day} value={i}>{day}</option>)}</BrandedSelect></label>
      <label>{t("payrollDraft.daily")}<Input type="number" min="1" max="24" step="1" value={daily} onChange={(e) => setDaily(e.target.value)} /></label>
      <label>{t("payrollDraft.weekly")}<Input type="number" min="1" max="168" step="1" value={weekly} onChange={(e) => setWeekly(e.target.value)} /></label>
      <label>{t("payrollDraft.multiplier")}<Input type="number" min="1" max="9.99" step="0.01" value={multiplier} onChange={(e) => setMultiplier(e.target.value)} /></label>
    </div>
    </section>
    <section className="space-y-3"><CardHeading as="h2" className="text-lg font-semibold">{t("payrollDraft.wages")}</CardHeading>
      {employees.isLoading && <p>{t("payrollDraft.loading")}</p>}{employees.isError && <p role="alert">{t("payrollDraft.loadFailed")}</p>}
      <div className="app-scroll-table overflow-x-auto"><table className="w-full text-sm"><thead><tr>{[t("payrollDraft.employee"), t("payrollDraft.wage"), t("payrollDraft.deductions")].map((heading) => <th className="text-left p-2" key={heading}>{heading}</th>)}</tr></thead><tbody>{employees.data?.employees.map((person) => <tr className="border-t" key={person.id}><td className="p-2">{person.firstName} {person.lastName}</td><td className="p-2"><Input aria-label={t("payrollDraft.wageFor", { name: `${person.firstName} ${person.lastName}` })} type="number" min="0" step="0.01" value={rates[`${vendorId}:${person.id}`] ?? ""} onChange={(e) => { setRates({ ...rates, [`${vendorId}:${person.id}`]: e.target.value }); setConfirmed(false); }} /></td><td className="p-2"><Input aria-label={t("payrollDraft.deductionFor", { name: `${person.firstName} ${person.lastName}` })} type="number" min="0" step="0.01" value={deductions[`${person.id}`] ?? ""} onChange={(e) => setDeductions({ ...deductions, [`${person.id}`]: e.target.value })} /></td></tr>)}</tbody></table></div>
      <label className="flex items-start gap-2"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />{t("payrollDraft.confirm")}</label>
      <button title={t("payrollDraft.calculateTitle")} className="vendor-mini-card-button" disabled={busy || !confirmed || !vendorId || !from || !to || employees.isLoading || employees.isError || !employees.data} onClick={preview}><Calculator size={18} />{t("payrollDraft.calculate")}</button>
    </section>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    {draft && <section className="space-y-3"><p>{t("payrollDraft.gross", { amount: draft.grossPay })}</p>{stale && <p role="alert">{t("payrollDraft.stale")}</p>}
      {draft.issues.length > 0 && <ul className="list-disc pl-5 text-red-700">{draft.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>}
      <PayRun draft={draft} deductions={deductions} stale={stale} reviewed={reviewed} />
      <CardHeading as="h2" className="text-lg font-semibold">{t("payrollDraft.stepDetail")}</CardHeading>
      <div className="app-scroll-table overflow-x-auto"><table className="w-full text-sm"><thead><tr>{[t("payrollDraft.employee"), t("payrollDraft.session"), t("payrollDraft.start"), t("payrollDraft.end"), t("payrollDraft.regular"), t("payrollDraft.ot"), t("payrollDraft.wage"), t("payrollDraft.grossUsd")].map((h) => <th className="text-left p-2 whitespace-nowrap" key={h}>{h}</th>)}</tr></thead><tbody>{draft.rows.map((row) => <tr className="border-t" key={`${row.sessionId}:${row.start}`}><td className="p-2">{row.employeeName}</td><td>#{row.sessionId}</td><td className="p-2 whitespace-nowrap">{row.start}</td><td className="p-2 whitespace-nowrap">{row.end}</td><td>{row.regularHours}</td><td>{row.overtimeHours}</td><td>{row.hourlyWage}</td><td>{row.grossPay}</td></tr>)}</tbody></table></div>
      <label className="flex items-start gap-2"><input type="checkbox" checked={reviewed && !stale} disabled={stale || !draft.exportable} onChange={(e) => setReviewed(e.target.checked)} />{t("payrollDraft.review")}</label>
      <PngPillButton color="green" title={t("payrollDraft.download")} onClick={exportCsv} disabled={busy || stale || !draft.exportable || !reviewed}><Download size={18} />{t("payrollDraft.csv")}</PngPillButton>
    </section>}
    {!embedded && <section className="border-t pt-4 text-sm space-y-2"><CardHeading as="h2" className="font-semibold">{t("payrollDraft.connections")}</CardHeading><p>{t("payrollDraft.qbo")}</p><p>{t("payrollDraft.oa")}</p><p>{t("payrollDraft.transient")}</p></section>}
  </section>;
}
