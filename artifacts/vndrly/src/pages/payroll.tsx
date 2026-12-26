import { SiteComSelect } from "@/components/work-hub/sitecom-select";
import { SingleDateTimeField } from "@/components/work-hub/meeting-date-time-field";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldError } from "@/components/ui/field";
import { WorkHubFullscreenProvider } from "@/components/work-hub/sitecom-fullscreen";
import { SiteSecurityCardHeader } from "@/components/site-security-card-header";
import { Label } from "@/components/ui/label";
import { Table as SharedTable, TableHeader, TableBody, TableRow, TableHead as SharedTableHead, TableCell as SharedTableCell } from "@/components/ui/table";
import { CardHeadingIcon } from "@/components/ui/card-heading";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import i18n from "@/lib/i18n";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Download, Calculator } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useBrand } from "@/hooks/use-brand";
import { Card, CardContent as SharedCardContent, CardDescription } from "@/components/ui/card";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { WorkHubMiniCardButton, WorkHubSurface, WorkHubPageHeading, BrandedInput } from "@/components/work-hub/chrome";
import { readPayrollImport } from "@/lib/payroll-import";


function Table(props: React.ComponentProps<typeof SharedTable>) {
  return <SharedTable {...props} style={{ width: "100%", borderCollapse: "collapse", ...props.style }} />;
}
function TableHead(props: React.ComponentProps<typeof SharedTableHead>) {
  return <SharedTableHead {...props} style={{ height: "40px", padding: "0px 8px", textAlign: "left", verticalAlign: "middle", ...props.style }} />;
}
function TableCell(props: React.ComponentProps<typeof SharedTableCell>) {
  return <SharedTableCell {...props} style={{ padding: "8px", verticalAlign: "middle", ...props.style }} />;
}

// Payroll uses the existing SiteCom measurements directly; no page stylesheet.
function CardHeader(props: React.ComponentProps<typeof SiteSecurityCardHeader>) {
  return <SiteSecurityCardHeader {...props} ref={node => {
    if (!node) return;
    node.style.setProperty("padding", "10px 10px 2px", "important");
    node.style.setProperty("margin", "0", "important");
    const row = node.querySelector<HTMLElement>(".site-security-card-header-row");
    if (row) Object.assign(row.style, { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "8px", width: "100%" });
    node.querySelectorAll<HTMLElement>("h2").forEach(title => {
      title.style.setProperty("margin", "0", "important");
      Object.assign(title.style, { display: "flex", alignItems: "flex-start", gap: "8px", minHeight: "22px", font: "700 17px/22px Inter, sans-serif", textAlign: "left" });
      title.querySelectorAll<SVGElement>("svg").forEach(icon => Object.assign(icon.style, { width: "20px", height: "20px", flexShrink: "0" }));
    });
  }} />;
}
function CardContent(props: React.ComponentProps<typeof SharedCardContent>) {
  return <SharedCardContent {...props} style={{ display: "grid", gap: "12px", padding: "10px", minWidth: 0, ...props.style }} />;
}

function PayrollConnections({ vendorId }: { vendorId: number }) {
  const { t } = useTranslation();
  const connections = useQuery({
    queryKey: ["accounting-connections", vendorId],
    queryFn: async () => {
      const response = await fetch(`${BASE}/api/accounting/connections?vendorId=${vendorId}`, { credentials: "include" });
      if (!response.ok) throw new Error("Accounting connections could not be loaded.");
      return response.json() as Promise<{ connections: { provider: string; companyName?: string | null; displayName?: string | null }[] }>;
    },
  });
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.data && typeof event.data === "object" && event.data.type === "vndrly.accounting.connected") void connections.refetch();
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [connections.refetch]);
  return <Card><CardHeader leading={<h2 className="hub-administration-sitecom-title"><CardHeadingIcon title={t("payrollDraft.connections")} />{t("payrollDraft.connections")}</h2>} /><CardContent>
    {connections.error && <FieldError>{connections.error.message}</FieldError>}
    {([ ["qbo", "QuickBooks"], ["oa", "OpenAccountant"] ] as const).map(([provider, name]) => {
      const connection = connections.data?.connections.find(row => row.provider === provider);
      return <div key={provider} style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
        <CardDescription>{connections.isLoading ? "Loading connections…" : connection ? `${name} connected${connection.companyName || connection.displayName ? `: ${connection.companyName || connection.displayName}` : ""}` : `${name} not connected`}</CardDescription>
        <WorkHubMiniCardButton onClick={() => window.open(`${BASE}/api/accounting/${provider}/connect?vendorId=${vendorId}`, `${provider}-connect`, "width=720,height=820")}>Connect to {name}</WorkHubMiniCardButton>
      </div>;
    })}
    <CardDescription>{t("payrollDraft.transient")}</CardDescription>
  </CardContent></Card>;
}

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
function PayRun({ draft, deductions, stale, reviewed }: { draft: Draft | null; deductions: Record<string, string>; stale: boolean; reviewed: boolean }) {
  const { t } = useTranslation();
  const people = new Map<number, { name: string; gross: number }>();
  for (const row of draft?.rows ?? []) {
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
  const invalid = lines.some((line) => line.deduction === null);
  const exceeded = lines.find((line) => line.net !== null && line.net < 0);
  const ready = !invalid && !exceeded && !stale && reviewed && !!draft?.exportable && lines.length > 0;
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
  return <Card><CardHeader leading={<h2 className="hub-administration-sitecom-title"><CardHeadingIcon title={t("payrollDraft.payRun")} />{t("payrollDraft.payRun")}</h2>} /><CardContent className="hub-settings-cards"><CardDescription>{t("payrollDraft.net", { amount: !draft ? "" : invalid || exceeded ? "—" : fromCents(net) })}</CardDescription>{invalid && <FieldError>{t("payrollDraft.deductionInvalid")}</FieldError>}{exceeded && <FieldError>{t("payrollDraft.deductionExceeds", { name: exceeded.name })}</FieldError>}<ScrollArea><Table><TableHeader><TableRow>{[t("payrollDraft.employee"), t("payrollDraft.grossUsd"), t("payrollDraft.deductionUsd"), t("payrollDraft.netUsd")].map((heading) => <TableHead key={heading}>{heading}</TableHead>)}</TableRow></TableHeader><TableBody>{lines.map((line) => <TableRow key={line.id}><TableCell>{line.name}</TableCell><TableCell>{fromCents(line.gross)}</TableCell><TableCell>{line.deduction === null ? "—" : fromCents(line.deduction)}</TableCell><TableCell>{line.net === null || line.net < 0 ? "—" : fromCents(line.net)}</TableCell></TableRow>)}</TableBody></Table><ScrollBar orientation="horizontal" /></ScrollArea><div className="gate-entry-actions"><WorkHubMiniCardButton type="button" disabled={!ready} onClick={download}><Download size={18} />{t("payrollDraft.payRunCsv")}</WorkHubMiniCardButton></div></CardContent></Card>;
}
async function request(path: string, body?: unknown) {
  const response = await fetch(`${BASE}/api${path}`, { credentials: "include", ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
  if (!response.ok) { const error = await response.json(); throw new Error(error.error ?? i18n.t("payrollDraft.requestFailed")); }
  return response;
}
export default function PayrollPage({ embedded = false }: { embedded?: boolean }) {
  const { user } = useAuth();
  const brand = useBrand();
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
  const [periodSaveMessage, setPeriodSaveMessage] = useState("");
  const periodStorageKey = user && vendorId ? `vndrly.payroll.period:${user.userId}:${vendorId}` : null;
  useEffect(() => {
    if (!periodStorageKey) return;
    try {
      const raw = localStorage.getItem(periodStorageKey);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (!["from", "to", "timeZone", "weekStartsOn", "daily", "weekly", "multiplier"].every(key => typeof saved[key] === "string")) return;
      setFrom(saved.from); setTo(saved.to); setTimeZone(saved.timeZone);
      setWeekStartsOn(saved.weekStartsOn); setDaily(saved.daily); setWeekly(saved.weekly); setMultiplier(saved.multiplier);
      setConfirmed(false);
    } catch { setPeriodSaveMessage("Saved pay period could not be loaded."); }
  }, [periodStorageKey]);
  function savePayPeriod() {
    if (!periodStorageKey) return;
    try {
      localStorage.setItem(periodStorageKey, JSON.stringify({ from, to, timeZone, weekStartsOn, daily, weekly, multiplier }));
      setPeriodSaveMessage("Pay period saved on this device.");
    } catch { setPeriodSaveMessage("Pay period could not be saved on this device."); }
  }
  const [rates, setRates] = useState<Record<string, string>>({});
  const [deductions, setDeductions] = useState<Record<string, string>>({});
  const [confirmed, setConfirmed] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [previewInput, setPreviewInput] = useState("");
  const vendors = useQuery({ queryKey: ["payroll-vendors"], enabled: allowed && user?.role === "admin", queryFn: async () => (await request("/vendors")).json() as Promise<Array<{ id: number; name: string }>> });
  const vendorChoices = user?.role === "admin" ? vendors.data ?? [] : user?.vendorId ? [{ id: user.vendorId, name: membership?.orgName ?? brand.name }] : [];
  const vendorChoice = user?.role === "admin" ? selectedVendor : String(user?.vendorId ?? "");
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
  if (user && !allowed) return <WorkHubFullscreenProvider><WorkHubSurface><FieldError>{t("payrollDraft.denied")}</FieldError></WorkHubSurface></WorkHubFullscreenProvider>;
  const content = <section aria-label={t("payrollDraft.title")} className="current-theme-page sitecom-workspace-card hub-settings-cards" style={{ display: "grid", gap: "12px", minWidth: 0 }}>
    {!embedded && <WorkHubPageHeading module="finance" title={t("payrollDraft.title")} actions={<Link href="/reports" className="vendor-mini-card-button">{t("payrollDraft.reports")}</Link>} />}
    <CardDescription>{t("payrollDraft.description")}</CardDescription>
    <Card><CardHeader leading={<h2 className="hub-administration-sitecom-title"><CardHeadingIcon title={t("payrollDraft.stepPeriod")} />{t("payrollDraft.stepPeriod")}</h2>} actions={<WorkHubMiniCardButton type="button" disabled={!periodStorageKey} onClick={savePayPeriod}>Save pay period</WorkHubMiniCardButton>} /><CardContent className="hub-compact-forms" style={{ paddingTop: 0 }}><div className="hub-finance-fields" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "12px", alignItems: "end" }} onChange={() => setConfirmed(false)}>
    {vendors.isError && <FieldError>{t("payrollDraft.loadFailed")} <WorkHubMiniCardButton type="button" onClick={() => void vendors.refetch()}>Retry companies</WorkHubMiniCardButton></FieldError>}
    
      <div className="hub-meeting-datetime-pair" style={{ gridColumn: "1 / -1", display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "12px" }}><SingleDateTimeField label={t("payrollDraft.from")} value={from ? `${from}T12:00` : ""} onChange={(value) => { setFrom(value.split("T")[0]); setConfirmed(false); }} />
      <SingleDateTimeField label={t("payrollDraft.to")} value={to ? `${to}T12:00` : ""} onChange={(value) => { setTo(value.split("T")[0]); setConfirmed(false); }} /></div>
      <div style={{ gridColumn: "1 / -1", display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "12px" }}>
      <div style={{ display: "grid", gap: "4px", minWidth: 0 }}><Label htmlFor="payroll-timeZone">{t("payrollDraft.timeZone")}</Label><BrandedInput id="payroll-timeZone" value={timeZone} onChange={(e) => setTimeZone(e.target.value)} /></div>
      <div style={{ display: "grid", gap: "4px", minWidth: 0 }}><Label htmlFor="payroll-weekStarts">{t("payrollDraft.weekStarts")}</Label><SiteComSelect id="payroll-weekStarts" aria-label={t("payrollDraft.weekStarts")} value={weekStartsOn} onChange={(event) => { setWeekStartsOn(event.target.value); setConfirmed(false); }}>{[t("payrollDraft.sunday"), t("payrollDraft.monday"), t("payrollDraft.tuesday"), t("payrollDraft.wednesday"), t("payrollDraft.thursday"), t("payrollDraft.friday"), t("payrollDraft.saturday")].map((day, index) => <option key={day} value={index}>{day}</option>)}</SiteComSelect></div>
      </div>
      <div style={{ gridColumn: "1 / -1", display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "12px" }}>
      <div style={{ display: "grid", gap: "4px", minWidth: 0 }}><Label htmlFor="payroll-daily">{t("payrollDraft.daily")}</Label><BrandedInput id="payroll-daily" type="number" min="1" max="24" step="1" value={daily} onChange={(e) => setDaily(e.target.value)} /></div>
      <div style={{ display: "grid", gap: "4px", minWidth: 0 }}><Label htmlFor="payroll-weekly">{t("payrollDraft.weekly")}</Label><BrandedInput id="payroll-weekly" type="number" min="1" max="168" step="1" value={weekly} onChange={(e) => setWeekly(e.target.value)} /></div>
      </div>
      <div style={{ gridColumn: "1 / -1", display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "12px" }}>
      <div style={{ display: "grid", gap: "4px", minWidth: 0 }}><Label htmlFor="payroll-multiplier">{t("payrollDraft.multiplier")}</Label><BrandedInput id="payroll-multiplier" type="number" min="1" max="9.99" step="0.01" value={multiplier} onChange={(e) => setMultiplier(e.target.value)} /></div>
      </div>
    </div>
    
    {periodSaveMessage && <CardDescription role="status">{periodSaveMessage}</CardDescription>}
    </CardContent></Card>
    <Card><CardHeader leading={<h2 className="hub-administration-sitecom-title"><CardHeadingIcon title={t("payrollDraft.wages")} />{t("payrollDraft.wages")}</h2>} /><CardContent className="hub-settings-cards" style={{ paddingTop: 0 }}>
      {employees.isLoading && <CardDescription>{t("payrollDraft.loading")}</CardDescription>}{employees.isError && <FieldError>{t("payrollDraft.loadFailed")}</FieldError>}
      <div><ScrollArea><Table><TableHeader><TableRow>{[t("payrollDraft.employee"), t("payrollDraft.wage"), t("payrollDraft.deductions")].map((heading) => <TableHead key={heading}>{heading}</TableHead>)}</TableRow></TableHeader><TableBody>{employees.data?.employees.map((person) => <TableRow key={person.id}><TableCell>{person.firstName} {person.lastName}</TableCell><TableCell><BrandedInput aria-label={t("payrollDraft.wageFor", { name: `${person.firstName} ${person.lastName}` })} type="number" min="0" step="0.01" value={rates[`${vendorId}:${person.id}`] ?? ""} onChange={(e) => { setRates({ ...rates, [`${vendorId}:${person.id}`]: e.target.value }); setConfirmed(false); }} /></TableCell><TableCell><BrandedInput aria-label={t("payrollDraft.deductionFor", { name: `${person.firstName} ${person.lastName}` })} type="number" min="0" step="0.01" value={deductions[`${person.id}`] ?? ""} onChange={(e) => setDeductions({ ...deductions, [`${person.id}`]: e.target.value })} /></TableCell></TableRow>)}</TableBody></Table><ScrollBar orientation="horizontal" /></ScrollArea></div>
      <div className="gate-entry-actions"><Checkbox id="payroll-confirm" aria-label={t("payrollDraft.confirm")} checked={confirmed} onCheckedChange={(checked) => setConfirmed(checked === true)}  /><Label htmlFor="payroll-confirm">{t("payrollDraft.confirm")}</Label></div>
      <div className="gate-entry-actions"><WorkHubMiniCardButton title={t("payrollDraft.calculateTitle")} disabled={busy || !confirmed || !vendorId || !from || !to || employees.isLoading || employees.isError || !employees.data} onClick={preview}><Calculator size={18} />{t("payrollDraft.calculate")}</WorkHubMiniCardButton></div>
    </CardContent></Card>
    {error && <FieldError>{error}</FieldError>}
    {<Card><CardHeader leading={<h2 className="hub-administration-sitecom-title"><CardHeadingIcon title={t("payrollDraft.results")} />{t("payrollDraft.results")}</h2>} actions={<CardDescription>{t("payrollDraft.gross", { amount: draft?.grossPay ?? "" })}</CardDescription>} /><CardContent className="hub-settings-cards">{draft && stale && <FieldError>{t("payrollDraft.stale")}</FieldError>}
      {draft && draft.issues.length > 0 && <FieldError errors={draft.issues.map((message) => ({ message }))} />}
      <PayRun draft={draft} deductions={deductions} stale={stale} reviewed={reviewed} />
      <Card><CardHeader leading={<h2 className="hub-administration-sitecom-title"><CardHeadingIcon title={t("payrollDraft.stepDetail")} />{t("payrollDraft.stepDetail")}</h2>} /><CardContent className="hub-settings-cards" style={{ paddingTop: 0 }}>
      <ScrollArea><Table><TableHeader><TableRow>{[t("payrollDraft.employee"), t("payrollDraft.session"), t("payrollDraft.start"), t("payrollDraft.end"), t("payrollDraft.regular"), t("payrollDraft.ot"), t("payrollDraft.wage"), t("payrollDraft.grossUsd")].map((h) => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader><TableBody>{draft?.rows.map((row) => <TableRow key={`${row.sessionId}:${row.start}`}><TableCell>{row.employeeName}</TableCell><TableCell>#{row.sessionId}</TableCell><TableCell>{row.start}</TableCell><TableCell>{row.end}</TableCell><TableCell>{row.regularHours}</TableCell><TableCell>{row.overtimeHours}</TableCell><TableCell>{row.hourlyWage}</TableCell><TableCell>{row.grossPay}</TableCell></TableRow>)}</TableBody></Table><ScrollBar orientation="horizontal" /></ScrollArea>
      <div className="gate-entry-actions"><Checkbox id="payroll-review" aria-label={t("payrollDraft.review")} checked={reviewed && !stale} disabled={!draft || stale || !draft.exportable} onCheckedChange={(checked) => setReviewed(checked === true)}  /><Label htmlFor="payroll-review">{t("payrollDraft.review")}</Label></div>
      <div className="gate-entry-actions"><WorkHubMiniCardButton title={t("payrollDraft.download")} onClick={exportCsv} disabled={!draft || busy || stale || !draft.exportable || !reviewed}><Download size={18} />{t("payrollDraft.csv")}</WorkHubMiniCardButton></div>
      </CardContent></Card>
    </CardContent></Card>}
    {!embedded && vendorId && <PayrollConnections vendorId={vendorId} />}
  </section>;
  return embedded ? <WorkHubSurface>{content}</WorkHubSurface> : <WorkHubFullscreenProvider><WorkHubSurface>{content}</WorkHubSurface></WorkHubFullscreenProvider>;
}
