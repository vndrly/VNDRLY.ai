import { AccountingRecordEditor, accountingAmounts, type AccountingEditValues } from "./accounting-record-editor";
import { Link } from "wouter";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { GateDropdown } from "@/components/gate-dropdown";
import { useEffect, useMemo, useRef, useState, type ReactNode, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CARD_ICON_CLASS,
  CARD_INNER_TILE_CLASS,
  CARD_INNER_TILE_CLICKABLE_CLASS,
  CARD_ICON_ROW_CLASS,
  CARD_TITLE_ICON_CLASS,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { WorkHubMiniCardButton } from "@/components/work-hub/chrome";
import {
  Archive,
  Clock,
  Download,
  FileSpreadsheet,
  Package,
  Receipt,
  Wrench,
} from "lucide-react";
import { useBrand } from "@/hooks/use-brand";

const API_BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

const PERIOD_PRESETS = [
  "this_month",
  "last_month",
  "this_quarter",
  "last_quarter",
  "this_year",
  "last_year",
  "ytd",
  "custom",
] as const;
type PeriodPreset = (typeof PERIOD_PRESETS)[number];

interface PeriodSelection {
  preset: PeriodPreset;
  customStart: string;
  customEnd: string;
}

function defaultPeriod(): PeriodSelection {
  return { preset: "ytd", customStart: "", customEnd: "" };
}

function periodFromDeepLink(
  periodStart: string,
  periodEnd: string,
): PeriodSelection {
  return {
    preset: "custom",
    customStart: periodStart,
    customEnd: periodEnd,
  };
}

function periodParams(p: PeriodSelection): Record<string, string> {
  if (p.preset === "custom") {
    if (!p.customStart || !p.customEnd) return {};
    return { periodStart: p.customStart, periodEnd: p.customEnd };
  }
  return { preset: p.preset };
}

function buildUrl(path: string, params: Record<string, string>): string {
  const qs = new URLSearchParams(params);
  const sep = path.includes("?") ? "&" : "?";
  return `${API_BASE}${path}${qs.toString() ? sep + qs.toString() : ""}`;
}

function triggerDownload(href: string): void {
  const a = document.createElement("a");
  a.href = href;
  a.download = "";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function formatMoney(s: string | number | undefined): string {
  if (s == null) return "";
  const n = Number(s);
  if (Number.isNaN(n)) return String(s);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(n);
}

function formatHours(s: string | undefined): string {
  if (s == null) return "";
  const n = Number(s);
  if (Number.isNaN(n)) return s;
  return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

export interface AccountingExportDeepLink {
  cardId: string;
  periodStart: string;
  periodEnd: string;
}

interface AccountingExportSummary {
  invoiceCount: number;
  lineCount: number;
  totalAmount: string;
  laborHours: string;
  laborAmount: string;
  partsAmount: string;
  taxTotal: string;
}

export interface AccountingExportHubProps {
  hideModalClose?: boolean;
  showRecordDetails?: boolean;
  samplePreview?: boolean;
  role: "vendor" | "partner";
  orgId: number;
  deepLink?: AccountingExportDeepLink | null;
}

export function AccountingExportHub({
  role,
  orgId,
  deepLink,
  hideModalClose = false,
  showRecordDetails = false,
  samplePreview = false,
}: AccountingExportHubProps): ReactElement {
  const [sampleOverrides, setSampleOverrides] = useState<Record<number, Partial<AccountingDetailRow>>>({});
  const [editingRow, setEditingRow] = useState<AccountingDetailRow | null>(null);
  const [editingKind, setEditingKind] = useState<DetailKind | null>(null);
  const [recordRevision, setRecordRevision] = useState(0);
  const sampleData = useMemo(() => samplePreview && ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname) ? createAccountingSamplePreview(sampleOverrides) : null, [samplePreview, sampleOverrides]);
  const { t } = useTranslation();
  const brand = useBrand();
  const iconStyle = { color: brand.isOrgBranded ? brand.primary : "#f59e0b" };
  const cardRef = useRef<HTMLDivElement>(null);

  const initialPeriod = useMemo(() => {
    if (
      deepLink?.cardId === "accountingExport" &&
      deepLink.periodStart &&
      deepLink.periodEnd
    ) {
      return periodFromDeepLink(deepLink.periodStart, deepLink.periodEnd);
    }
    return defaultPeriod();
  }, [deepLink]);

  const [period, setPeriod] = useState<PeriodSelection>(initialPeriod);
  const base =
    role === "vendor"
      ? `/api/reports/vendor/${orgId}`
      : `/api/reports/partner/${orgId}`;

  const canDownload = Boolean(orgId) && (
    period.preset !== "custom" ||
    Boolean(period.customStart && period.customEnd));
  const params = useMemo(() => periodParams(period), [period]);
  const paramsKey = useMemo(() => JSON.stringify(params), [params]);

  const [summary, setSummary] = useState<AccountingExportSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  useEffect(() => {
    if (deepLink?.cardId === "accountingExport") {
      cardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [deepLink]);

  useEffect(() => {
    if (sampleData) { setSummary(sampleData.summary); setSummaryError(null); setSummaryLoading(false); return; }
    if (!canDownload) {
      setSummary(null);
      setSummaryError(null);
      setSummaryLoading(false);
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    setSummaryLoading(true);
    const handle = window.setTimeout(() => {
      const url = buildUrl(`${base}/accounting-export-summary`, params);
      fetch(url, { credentials: "include", signal: controller.signal })
        .then(async (r) => {
          if (!r.ok) {
            const j = (await r.json().catch(() => ({}))) as { error?: string };
            throw new Error(j.error ?? `HTTP ${r.status}`);
          }
          return (await r.json()) as AccountingExportSummary;
        })
        .then((j) => {
          if (cancelled) return;
          setSummary(j);
          setSummaryError(null);
        })
        .catch((e: Error) => {
          if (cancelled || e.name === "AbortError") return;
          setSummaryError(e.message);
          setSummary(null);
        })
        .finally(() => {
          if (!cancelled) setSummaryLoading(false);
        });
    }, 350);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(handle);
    };
  }, [base, canDownload, params, paramsKey, sampleData, recordRevision]);

  function recordSaved(row: AccountingDetailRow, values: AccountingEditValues, labels: { employeeName: string; siteName: string }) {
    if (sampleData && row.lineId) {
      setSampleOverrides(current => {
        const next = { ...current };
        for (const source of sampleData.lines.filter(item => item.invoiceId === row.invoiceId)) {
          next[source.lineId!] = { ...next[source.lineId!], invoiceNumber: values.invoiceNumber, invoiceDate: values.invoiceDate,
            employeeName: labels.employeeName || null, fieldEmployeeId: values.employeeKey === "none" ? null : Number(values.employeeKey),
            siteName: labels.siteName || null, siteLocationId: values.siteLocationId };
        }
        next[row.lineId!] = { ...next[row.lineId!], description: values.description, quantity: values.quantity, unitPrice: values.unitPrice,
          unit: values.unit || null, lineType: values.lineType, taxable: values.taxable, taxState: values.taxState || null, taxRate: values.taxRate,
          ...accountingAmounts(values.quantity, values.unitPrice, values.taxable, values.taxRate) };
        return next;
      });
    }
    setRecordRevision(value => value + 1);
  }

  const recordEditor = <AccountingRecordEditor row={editingRow} base={`${API_BASE}${base}`} sampleRows={sampleData?.lines} onClose={() => setEditingRow(null)} onSaved={recordSaved} />;

  const download = (path: string): void => {
    if (!canDownload) return;
    triggerDownload(buildUrl(path, params));
  };

  return (
    <Card ref={cardRef} data-testid="card-accounting-export-hub">
      <CardHeader>
        <CardTitle>
          <Archive className={CARD_TITLE_ICON_CLASS} style={iconStyle} />
          {t("reports.accountingExport.title")}
        </CardTitle>
        <CardDescription>
          {role === "vendor"
            ? t("reports.accountingExport.descriptionVendor")
            : t("reports.accountingExport.descriptionPartner")}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {sampleData && <div role="status"><strong>TEMPORARY SAMPLE PREVIEW</strong><p>Five sample entries per tile. These are examples, not live financial records. No records are created or changed.</p></div>}
        <div className="flex items-center gap-2 flex-wrap">
          <GateDropdown exactWidth aria-label="Accounting export period" data-testid="select-accounting-export-period" className="w-44" value={period.preset} onValueChange={(v) => setPeriod({ ...period, preset:v as PeriodPreset })} options={PERIOD_PRESETS.map((p) => ({ value:p, label:t(`reports.preset.${p}`) }))} />       {period.preset === "custom" && (
            <div className="flex items-center gap-2">
              <Input
                type="date"
                value={period.customStart}
                onChange={(e) =>
                  setPeriod({ ...period, customStart: e.target.value })
                }
                className="w-40 rounded-full border-2 border-[color:var(--brand-primary)] bg-white"
                data-testid="input-accounting-export-start"
                aria-label={t("reports.preset.from")}
              />
              <span className="text-muted-foreground">–</span>
              <Input
                type="date"
                value={period.customEnd}
                onChange={(e) =>
                  setPeriod({ ...period, customEnd: e.target.value })
                }
                className="w-40 rounded-full border-2 border-[color:var(--brand-primary)] bg-white"
                data-testid="input-accounting-export-end"
                aria-label={t("reports.preset.to")}
              />
            </div>
          )}
        </div>

        {summaryError && (
          <p
            className="text-sm text-destructive"
            data-testid="text-accounting-summary-error"
          >
            {t("reports.accountingExport.summaryError")}
          </p>
        )}
          <div
            className="grid grid-cols-2 gap-3 text-sm md:grid-cols-3 xl:grid-cols-6"
            data-testid="accounting-export-summary-chips"
          >
            <SummaryChip editor={editingKind === "invoices" ? recordEditor : null} onEditRow={row => { setEditingKind("invoices"); setEditingRow(row); }} revision={recordRevision} disabled={showRecordDetails && !canDownload} detailKind="invoices" sampleRows={sampleData?.records.invoices} hideClose={hideModalClose} detailRole={role} detailUrl={showRecordDetails && canDownload ? buildUrl(`${base}/line-detail-export`, { ...params, format: "json" }) : undefined}
              icon={Receipt}
              label={t("reports.accountingExport.chip.invoices")}
              value={summary ? String(summary.invoiceCount) : ""}
              detail={summary ? `${summary?.lineCount} line items in the selected period.` : ""}
              iconStyle={iconStyle}
            />
            <SummaryChip editor={editingKind === "labor" ? recordEditor : null} onEditRow={row => { setEditingKind("labor"); setEditingRow(row); }} revision={recordRevision} disabled={showRecordDetails && !canDownload} detailKind="labor" sampleRows={sampleData?.records.labor} hideClose={hideModalClose} detailRole={role} detailUrl={showRecordDetails && canDownload ? buildUrl(`${base}/line-detail-export`, { ...params, format: "json" }) : undefined}
              icon={Wrench}
              label="Labor"
              value={formatMoney(summary?.laborAmount)}
              detail={summary ? `${formatHours(summary?.laborHours)} approved labor hours.` : ""}
              iconStyle={iconStyle}
            />
            <SummaryChip editor={editingKind === "hours" ? recordEditor : null} onEditRow={row => { setEditingKind("hours"); setEditingRow(row); }} revision={recordRevision} disabled={showRecordDetails && !canDownload} detailKind="hours" sampleRows={sampleData?.records.hours} hideClose={hideModalClose} detailRole={role} detailUrl={showRecordDetails && canDownload ? buildUrl(`${base}/line-detail-export`, { ...params, format: "json" }) : undefined}
              icon={Clock}
              label={t("reports.accountingExport.chip.hours")}
              value={formatHours(summary?.laborHours)}
              detail={summary ? `${formatMoney(summary?.laborAmount)} labor value in the selected period.` : ""}
              iconStyle={iconStyle}
            />
            <SummaryChip editor={editingKind === "parts" ? recordEditor : null} onEditRow={row => { setEditingKind("parts"); setEditingRow(row); }} revision={recordRevision} disabled={showRecordDetails && !canDownload} detailKind="parts" sampleRows={sampleData?.records.parts} hideClose={hideModalClose} detailRole={role} detailUrl={showRecordDetails && canDownload ? buildUrl(`${base}/line-detail-export`, { ...params, format: "json" }) : undefined}
              icon={Package}
              label={t("reports.accountingExport.chip.parts")}
              value={formatMoney(summary?.partsAmount)}
              detail="Parts and equipment charges in the selected period."
              iconStyle={iconStyle}
            />
            <SummaryChip editor={editingKind === "tax" ? recordEditor : null} onEditRow={row => { setEditingKind("tax"); setEditingRow(row); }} revision={recordRevision} disabled={showRecordDetails && !canDownload} detailKind="tax" sampleRows={sampleData?.records.tax} hideClose={hideModalClose} detailRole={role} detailUrl={showRecordDetails && canDownload ? buildUrl(`${base}/line-detail-export`, { ...params, format: "json" }) : undefined}
              icon={FileSpreadsheet}
              label={t("reports.accountingExport.chip.tax")}
              value={formatMoney(summary?.taxTotal)}
              detail="Tax across the selected invoice records."
              iconStyle={iconStyle}
            />
            <SummaryChip editor={editingKind === "total" ? recordEditor : null} onEditRow={row => { setEditingKind("total"); setEditingRow(row); }} revision={recordRevision} disabled={showRecordDetails && !canDownload} detailKind="total" sampleRows={sampleData?.records.total} hideClose={hideModalClose} detailRole={role} detailUrl={showRecordDetails && canDownload ? buildUrl(`${base}/line-detail-export`, { ...params, format: "json" }) : undefined}
              icon={Receipt}
              label={t("reports.accountingExport.chip.total")}
              value={formatMoney(summary?.totalAmount)}
              detail={summary ? `${summary?.invoiceCount} invoices included.` : ""}
              iconStyle={iconStyle}
            />
          </div>

        <div className="flex flex-wrap gap-2">
          <WorkHubMiniCardButton
            data-tone="green"
            disabled={!canDownload || Boolean(sampleData)}
            onClick={() => download(`${base}/line-detail-export?format=csv`)}
            data-testid="button-download-line-detail"
          >
            <Download className="h-4 w-4 mr-1.5" />
            {t("reports.accountingExport.downloadLineDetail")}
          </WorkHubMiniCardButton>

          {role === "vendor" && (
            <>
              <WorkHubMiniCardButton
                data-tone="green"
                disabled={!canDownload || Boolean(sampleData)}
                onClick={() => {
                  if (!canDownload) return;
                  download(`${base}/quickbooks-export?format=zip`);
                }}
                data-testid="button-download-qbo-zip"
              >
                <Download className="h-4 w-4 mr-1.5" />
                {t("reports.accountingExport.downloadQboZip")}
              </WorkHubMiniCardButton>
              <WorkHubMiniCardButton
                data-tone="green"
                disabled={!canDownload || Boolean(sampleData)}
                onClick={() => {
                  if (!canDownload) return;
                  download(`${base}/quickbooks-export?format=iif`);
                }}
                data-testid="button-download-qbo-iif"
              >
                <Download className="h-4 w-4 mr-1.5" />
                {t("reports.accountingExport.downloadQboIif")}
              </WorkHubMiniCardButton>
              <WorkHubMiniCardButton
                data-tone="amber"
                disabled={!canDownload || Boolean(sampleData)}
                onClick={() => download(`${base}/openaccountant-export`)}
                data-testid="button-download-oa-zip"
              >
                <Download className="h-4 w-4 mr-1.5" />
                {t("reports.accountingExport.downloadOaZip")}
              </WorkHubMiniCardButton>
            </>
          )}

          {role === "partner" && (
            <WorkHubMiniCardButton
              data-tone="blue"
              disabled={!canDownload || Boolean(sampleData)}
              onClick={() => download(`${base}/accounting-bundle`)}
              data-testid="button-download-accounting-bundle"
            >
              <Package className="h-4 w-4 mr-1.5" />
              {t("reports.accountingExport.downloadBundle")}
            </WorkHubMiniCardButton>
          )}
        </div>

      </CardContent>
    </Card>
  );
}

export type AccountingDetailRow = {
  lineId?: number; ticketId?: number | null; fieldEmployeeId?: number | null; siteLocationId?: number | null;
  invoiceId: number; invoiceNumber: string; invoiceStatus: string; invoiceDate: string | null;
  partnerName: string | null; vendorName: string | null; employeeName: string | null; siteName: string | null;
  lineType: string; description: string; quantity: string; unit: string | null; unitPrice: string;
  amount: string; taxable: boolean; taxState: string | null; taxRate: string | null; taxAmount: string;
};
type DetailKind = "invoices" | "labor" | "hours" | "parts" | "tax" | "total";
function AccountingRecordList({ rows, kind, role, sample = false, onEdit }: { rows: AccountingDetailRow[]; kind: DetailKind; role: "vendor" | "partner"; sample?: boolean; onEdit?: (row: AccountingDetailRow) => void }) {
  if (kind === "invoices") {
    const invoices = new Map<number, { row: AccountingDetailRow; amount: number; tax: number }>();
    for (const row of rows) {
      const invoice = invoices.get(row.invoiceId) ?? { row, amount: 0, tax: 0 };
      invoice.amount += Math.round(Number(row.amount) * 100);
      invoice.tax += Math.round(Number(row.taxAmount) * 100);
      invoices.set(row.invoiceId, invoice);
    }
    if (!invoices.size) return <p>No invoices in the selected period.</p>;
    return <Table><TableHeader><TableRow>{["Invoice", "Date", "Status", role === "vendor" ? "Customer" : "Vendor", "Amount", "Tax"].map(label => <TableHead key={label} style={{ verticalAlign: "top" }}>{label}</TableHead>)}</TableRow></TableHeader><TableBody>{Array.from(invoices.values()).map(({ row, amount, tax }) => <TableRow key={row.invoiceId} tabIndex={0} onClick={event => { if (!(event.target as HTMLElement).closest("a,button")) onEdit?.(row); }} onKeyDown={event => { if (event.key === "Enter" && event.target === event.currentTarget) onEdit?.(row); }}><TableCell style={{ verticalAlign: "top" }}><span>{row.invoiceNumber}</span></TableCell><TableCell style={{ verticalAlign: "top" }}>{row.invoiceDate?.slice(0, 10) ?? "—"}</TableCell><TableCell style={{ verticalAlign: "top" }}>{row.invoiceStatus}</TableCell><TableCell style={{ verticalAlign: "top" }}>{(role === "vendor" ? row.partnerName : row.vendorName) ?? "—"}</TableCell><TableCell style={{ verticalAlign: "top" }}>{formatMoney(amount / 100)}</TableCell><TableCell style={{ verticalAlign: "top" }}>{formatMoney(tax / 100)}</TableCell></TableRow>)}</TableBody></Table>;
  }
  const selected = rows.filter(row => kind === "labor" || kind === "hours" ? ["labor_regular", "labor_overtime"].includes(row.lineType) : kind === "parts" ? ["materials", "equipment"].includes(row.lineType) : kind === "tax" ? row.taxable || Number(row.taxAmount) !== 0 : true);
  if (!selected.length) return <p>No matching records in the selected period.</p>;
  const tax = kind === "tax";
  return <Table><TableHeader><TableRow>{["Invoice", "Employee", "Site", "Description", tax ? "Tax state" : "Quantity", tax ? "Tax rate" : "Unit / rate", "Amount", "Tax"].map(label => <TableHead key={label} style={{ verticalAlign: "top" }}>{label}</TableHead>)}</TableRow></TableHeader><TableBody>{selected.map((row, index) => <TableRow key={`${row.invoiceId}:${index}`} tabIndex={0} onClick={event => { if (!(event.target as HTMLElement).closest("a,button")) onEdit?.(row); }} onKeyDown={event => { if (event.key === "Enter" && event.target === event.currentTarget) onEdit?.(row); }}><TableCell style={{ verticalAlign: "top" }}><span>{row.invoiceNumber}</span></TableCell><TableCell style={{ verticalAlign: "top" }}>{row.employeeName ?? "—"}</TableCell><TableCell style={{ verticalAlign: "top" }}>{row.siteName ?? "—"}</TableCell><TableCell style={{ verticalAlign: "top" }}>{row.description}</TableCell><TableCell style={{ verticalAlign: "top" }}>{tax ? row.taxState ?? "—" : formatHours(row.quantity)}</TableCell><TableCell style={{ verticalAlign: "top" }}>{tax ? row.taxRate == null ? "—" : `${Number(row.taxRate) * 100}%` : `${row.unit ?? ""} / ${formatMoney(row.unitPrice)}`}</TableCell><TableCell style={{ verticalAlign: "top" }}>{formatMoney(row.amount)}</TableCell><TableCell style={{ verticalAlign: "top" }}>{formatMoney(row.taxAmount)}</TableCell></TableRow>)}</TableBody></Table>;
}

function createAccountingSamplePreview(overrides: Record<number, Partial<AccountingDetailRow>> = {}) {
  const labor = Array.from({ length: 5 }, (_, index): AccountingDetailRow => ({
    lineId: 1001 + index, ticketId: 3001 + index, fieldEmployeeId: index + 1, siteLocationId: index + 1,
    invoiceId: index + 1, invoiceNumber: `SAMPLE-INV-${String(index + 1).padStart(3, "0")}`,
    invoiceStatus: "sample", invoiceDate: "2026-12-01T12:00:00Z",
    partnerName: `Sample customer ${index + 1}`, vendorName: "Sample vendor",
    employeeName: `Sample worker ${index + 1}`, siteName: `Sample site ${index + 1}`,
    lineType: "labor_regular", description: `Sample labor entry ${index + 1}`,
    quantity: "2", unit: "hours", unitPrice: "50.00", amount: "100.00",
    taxable: false, taxState: null, taxRate: null, taxAmount: "0.00",
  }));
  const parts = labor.map((row, index) => ({ ...row, lineId: 2001 + index, lineType: index % 2 ? "equipment" : "materials", description: `Sample ${index % 2 ? "equipment" : "parts"} entry ${index + 1}`, quantity: "1", unit: "each", unitPrice: "50.00", amount: "50.00", taxable: true, taxState: "TX", taxRate: "0.08", taxAmount: "4.00" }));
  const lines = [...labor, ...parts].map(row => {
    const result = { ...row, ...overrides[row.lineId!] };
    return { ...result, ...accountingAmounts(result.quantity, result.unitPrice, result.taxable, result.taxRate ?? "0") };
  });
  const totals = labor.map((row, index) => {
    const invoiceLines = lines.filter(item => item.invoiceId === row.invoiceId);
    const amount = invoiceLines.reduce((sum, item) => sum + Math.round(Number(item.amount) * 100), 0) / 100;
    const taxAmount = invoiceLines.reduce((sum, item) => sum + Math.round(Number(item.taxAmount) * 100), 0) / 100;
    return { ...invoiceLines[0], lineType: "invoice_total", description: `Sample invoice ${index + 1}: labor and parts`, quantity: "1", unit: "invoice", unitPrice: amount.toFixed(2), amount: amount.toFixed(2), taxAmount: taxAmount.toFixed(2) };
  });
  const laborRows = lines.filter(row => ["labor_regular", "labor_overtime"].includes(row.lineType));
  const partRows = lines.filter(row => ["materials", "equipment"].includes(row.lineType));
  const sum = (rows: AccountingDetailRow[], field: "amount" | "quantity" | "taxAmount") => (rows.reduce((total, row) => total + Math.round(Number(row[field]) * 10000), 0) / 10000).toFixed(field === "quantity" ? 4 : 2);
  return { lines,
    summary: { invoiceCount: totals.length, lineCount: lines.length, totalAmount: sum(lines, "amount"), laborHours: sum(laborRows, "quantity"), laborAmount: sum(laborRows, "amount"), partsAmount: sum(partRows, "amount"), taxTotal: sum(lines, "taxAmount") },
    records: { invoices: totals, labor: laborRows, hours: laborRows, parts: partRows, tax: lines.filter(row => row.taxable || Number(row.taxAmount) !== 0), total: totals } satisfies Record<DetailKind, AccountingDetailRow[]>,
  };
}

function SummaryChip(props: {
  editor?: ReactNode;
  revision?: number;
  onEditRow?: (row: AccountingDetailRow) => void;
  sampleRows?: AccountingDetailRow[];
  disabled?: boolean;
  detailKind: DetailKind;
  detailRole: "vendor" | "partner";
  detailUrl?: string;
  hideClose?: boolean;
  icon: typeof Receipt;
  label: string;
  value: string;
  detail: string;
  iconStyle: { color: string };
}): ReactElement {
  const Icon = props.icon;
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<{ url: string; rows?: AccountingDetailRow[]; error?: string } | null>(null);
  useEffect(() => {
    if (!open || !props.detailUrl) return;
    const url = props.detailUrl;
    if (props.sampleRows) { setDetail({ url, rows: props.sampleRows }); return; }
    const controller = new AbortController();
    setDetail(null);
    fetch(url, { credentials: "include", signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error("Report records could not be loaded.");
      const data = await response.json();
      if (!Array.isArray(data.rows)) throw new Error("Report records could not be loaded.");
      if (!controller.signal.aborted) setDetail({ url, rows: data.rows });
    }).catch(error => { if (!controller.signal.aborted) setDetail({ url, error: error.message }); });
    return () => controller.abort();
  }, [open, props.detailUrl, props.sampleRows, props.revision]);
  const activeDetail = detail?.url === props.detailUrl ? detail : null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          disabled={props.disabled}
          className={`${CARD_INNER_TILE_CLICKABLE_CLASS} px-3 py-2 text-left`}
          style={{ border: "2px solid var(--brand-primary)", borderRadius: 12, display: "block", boxSizing: "border-box", height: "auto", minHeight: 0, maxHeight: "none", padding: "8px 12px", textAlign: "left", font: "400 14px/20px Inter, sans-serif" }}
        >
          <div className={`${CARD_ICON_ROW_CLASS} text-muted-foreground`} style={{ display: "flex", alignItems: "center", gap: 6, font: "inherit" }}>
            <Icon className={CARD_ICON_CLASS} style={props.iconStyle} />
            <span>{props.label}</span>
          </div>
          <div className="mt-0.5 font-semibold tabular-nums text-foreground" style={{ display: "block", marginTop: 2, fontSize: 14, lineHeight: "20px", fontWeight: 600 }}>
            {props.value}
          </div>
        </button>
      </DialogTrigger>
      <DialogContent hideClose={props.hideClose} className="hub-form-dialog">
        <DialogHeader>
          <DialogTitle>{props.label}</DialogTitle>
          <DialogDescription>{props.sampleRows ? "Temporary sample preview — five example records, not live data." : props.detail}</DialogDescription>
        </DialogHeader>
        {props.detailUrl ? <>
          <p>{props.label}: {props.value}</p>
          {!activeDetail && <p role="status">Loading records…</p>}
          {activeDetail?.error && <p role="alert">{activeDetail.error}</p>}
          {activeDetail?.rows && <AccountingRecordList rows={activeDetail.rows} kind={props.detailKind} role={props.detailRole} sample={Boolean(props.sampleRows)} onEdit={props.onEditRow} />}
        </> : <>        <div
          className={`${CARD_INNER_TILE_CLASS} p-4 text-2xl font-bold tabular-nums`}
          style={{ borderColor: "var(--brand-primary)" }}
        >
          {props.value}
        </div></>}

      </DialogContent>
      {props.editor}
    </Dialog>
  );
}
