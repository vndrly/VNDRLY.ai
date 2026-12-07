import { CardHeading } from "@/components/ui/card-heading";
import "@/pages/office-report-pages.css";
import { CsvImport } from "./csv-import";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/use-auth";
import {
  createWorkHubOperationId,
  isWorkHubAdmin,
  ownerForUser,
  workHubRequest,
} from "@/lib/work-hub-client";
import { WorkHubMiniCardButton } from "@/components/work-hub/chrome";
import { HubError } from "./collaboration";
type Row = Record<string, any>;
const implementationExportDescriptions = {
  payroll: { label: "Payroll hours", includes: "Worker, employer, sponsor, site, and hours", excludes: "Pay rates, wages, and tax data" },
  "quickbooks-time": { label: "QuickBooks time", includes: "Worker, employer, sponsor, site, and hours", excludes: "Pay rates, wages, and tax data" },
  assets: { label: "Inventory and custody", includes: "Asset identity, holder, status, and latest condition", excludes: "Hidden incident details" },
  staffing: { label: "Staffing", includes: "Assignments, employer and sponsor attribution, site, times, and status", excludes: "Compensation and private HR data" },
  safety: { label: "Safety response", includes: "Incident identifier, time, severity, response status, and acknowledgement", excludes: "Medical detail, evidence, and private notes" },
} as const;
type ImplementationExportDataset = keyof typeof implementationExportDescriptions;
type ExportStatus = { id: string; dataset: string; format: string; status: "pending" | "running" | "completed" | "failed" | "expired"; createdAt: string; updatedAt: string; rowCount: number | null; byteCount: number | null; expiresAt: string; fileName: string | null; errorCode: string | null };
function SavedImport({
  batch,
  rows,
  onApplied,
}: {
  batch: Row;
  rows: Row[];
  onApplied: () => void;
}) {
  const [operationId] = useState(createWorkHubOperationId);
  const apply = useMutation({
    mutationFn: () =>
      workHubRequest(`/transfers/${batch.id}/apply`, {
        method: "POST",
        body: JSON.stringify({ operationId, confirm: true }),
      }),
    onSuccess: onApplied,
  });
  return (
    <article data-card-layout className="my-3 rounded border p-3">
      <CardHeading as="h3" className="font-semibold">
        {batch.errorSummary?.source ?? "CSV import"}
      </CardHeading>
      <p className="text-sm">
        {batch.categories.join(", ")} · {batch.status} ·{" "}
        {new Date(batch.createdAt).toLocaleString()}
      </p>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-semibold">
          Review {rows.length} rows
        </summary>
        <div className="mt-3 max-h-64 space-y-2 overflow-auto">
          {rows.map((row) => (
            <div key={row.id} className="rounded border p-2 text-sm">
              <strong>{row.payload.title}</strong>
              <p className="text-xs">
                Source ID: {row.payload.externalId} ·{" "}
                {row.error?.message ?? row.status}
              </p>
              {row.activatedSubjectId && (
                <a
                  className="text-xs underline"
                  href={
                    row.activatedSubjectType === "channel"
                      ? `/work-hub/chat?channel=${row.activatedSubjectId}`
                      : row.activatedSubjectType === "task"
                        ? `/work-hub/tasks?task=${row.activatedSubjectId}`
                        : "/work-hub/files"
                  }
                >
                  Open imported record
                </a>
              )}
            </div>
          ))}
        </div>
        {batch.status === "preview" &&
          rows.some((row) => row.status === "staged") && (
            <div className="mt-3">
              <p className="mb-2 text-xs">
                Confirmation creates ready rows in the recorded company/channel
                destination. Invalid and previously imported rows are skipped.
              </p>
              <WorkHubMiniCardButton
                data-tone="green"
                disabled={apply.isPending}
                onClick={() => apply.mutate()}
              >
                Confirm saved preview and import
              </WorkHubMiniCardButton>
            </div>
          )}
      </details>
      <HubError error={apply.error} />
      {batch.status === "completed_with_errors" && (
        <p className="mt-2 text-xs text-muted-foreground">
          Correct the invalid rows in your CSV and preview it again using the
          same source name and external IDs. Imported rows will be skipped.
        </p>
      )}
    </article>
  );
}
export function ImportExportTools() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const admin = isWorkHubAdmin(user);
  const owner = ownerForUser(user);
  const scopeKey = `${user?.userId}:${user?.activeMembershipId}:${owner?.type}:${owner?.id}`;
  const currentScope = useRef(scopeKey);
  currentScope.current = scopeKey;
  const exportController = useRef<AbortController | null>(null);
  useEffect(() => () => { exportController.current?.abort(); }, [scopeKey]);
  const [dataset, setDataset] = useState("tasks");
  const [format, setFormat] = useState("csv");
  const [expiresAt, setExpiresAt] = useState("");
  const [operationId, setOperationId] = useState(createWorkHubOperationId);
  const [job, setJob] = useState<ExportStatus | null>(null);
  const [implementationDataset, setImplementationDataset] = useState<ImplementationExportDataset>("payroll");
  const exportAccess = useQuery<{ capabilities?: { canViewExports: boolean; allowedExportDatasets: string[] } }>({
    queryKey: ["work-hub", "export-capabilities", user?.userId, user?.activeMembershipId, owner?.type, owner?.id],
    queryFn: () => workHubRequest("/home"),
    enabled: Boolean(owner),
  });
  const grantNames: Record<ImplementationExportDataset, string> = { payroll: "payroll-hours", "quickbooks-time": "quickbooks-time", assets: "inventory-custody", staffing: "staffing", safety: "safety-response" };
  const allowedDatasets = exportAccess.data?.capabilities?.canViewExports ? (Object.keys(grantNames) as ImplementationExportDataset[]).filter(key => exportAccess.data!.capabilities!.allowedExportDatasets.includes(grantNames[key])) : [];
  const selectedImplementationDataset = allowedDatasets.includes(implementationDataset) ? implementationDataset : allowedDatasets[0] ?? "staffing";
  const history = useQuery<{ batches: Row[]; items: Row[] }>({
    queryKey: [
      "work-hub",
      "import-history",
      user?.userId,
      user?.activeMembershipId,
    ],
    queryFn: () => workHubRequest("/transfers"),
    enabled: admin,
  });
  const exportData = useMutation({
    mutationFn: () => workHubRequest<ExportStatus>("/exports", { method: "POST", headers: { "x-vndrly-client": "web" }, body: JSON.stringify({ operationId, owner, export: { dataset, format, scope: { selectors: {} } }, expiresAt: new Date(expiresAt).toISOString() }) }),
    onSuccess: (created) => { setJob(created); setOperationId(createWorkHubOperationId()); },
  });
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
  const exportStatus = useQuery<ExportStatus>({
    queryKey: ["work-hub-export", job?.id, user?.userId, user?.activeMembershipId],
    enabled: Boolean(job?.id),
    queryFn: () => workHubRequest(`/exports/${job!.id}`),
    refetchInterval: (query) => { const status = (query.state.data as ExportStatus | undefined)?.status ?? job?.status ?? ""; return ["pending", "running"].includes(status) ? 1500 : status === "completed" ? 30_000 : false; },
  });
  const shownJob = exportStatus.error ? null : exportStatus.data ?? job;
  return (
    <div className="mt-5 grid gap-5">
      {admin && owner && <section data-card-layout className="rounded-xl border bg-card p-5">
        <CardHeading as="h2" className="text-xl font-semibold">
          {t("workHubExports.title")}
        </CardHeading>
        <p className="my-3 text-sm text-muted-foreground">
          {t("workHubExports.description")}
        </p>
        <div className="vwin-export-controls flex flex-wrap items-end gap-3">
          <select
            aria-label={t("workHubExports.dataset")}
            className="h-9 rounded border bg-background px-3"
            value={dataset}
            onChange={(e) => {
              setDataset(e.target.value);
              setFormat("csv");
              setJob(null);
            }}
          >
            <option value="tasks">{t("workHubExports.tasks")}</option>
            <option value="calendar">{t("workHubExports.calendar")}</option>
            <option value="channels">{t("workHubExports.channels")}</option>
          </select>
          <select aria-label={t("workHubExports.format")} className="h-9 rounded border bg-background px-3" value={format} onChange={(e) => setFormat(e.target.value)}>
            <option value="csv">CSV</option>
            {dataset !== "calendar" && <option value="pdf">PDF</option>}
            {dataset === "calendar" && <option value="ics">ICS</option>}
            {dataset !== "calendar" && <option value="zip">ZIP</option>}
          </select>
          <label className="grid gap-1 text-sm">{t("workHubExports.expiry")}<input aria-label={t("workHubExports.expiry")} type="datetime-local" className="rounded border bg-background px-3" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} /></label>
          <WorkHubMiniCardButton
            data-tone={format === "csv" ? "green" : format === "pdf" ? "red" : "blue"}
            disabled={exportData.isPending || !expiresAt}
            onClick={() => exportData.mutate()}
          >
            {t("workHubExports.create")}
          </WorkHubMiniCardButton>
          <a className="self-center text-sm underline" href="/admin/billing-payroll">
            Invoice and payroll exports
          </a>
          <a className="self-center text-sm underline" href="/reports">
            Accounting connections & reports
          </a>
        </div>
        <HubError error={exportData.error} />
        {exportStatus.error && <p role="alert" className="mt-3 text-sm">{t("workHubExports.accessChanged")}</p>}
        {shownJob && <div className="mt-3 text-sm" role="status" aria-live="polite">
          <span>{t(`workHubExports.status.${shownJob.status}`)}</span>
          {shownJob.status === "completed" && <a className="ml-3 underline" href={`/api/work-hub/exports/${shownJob.id}/download`}>{t("workHubExports.download")}</a>}
          {shownJob.status === "failed" && <p>{t("workHubExports.failedHelp")}</p>}
          {shownJob.status === "expired" && <p>{t("workHubExports.expiredHelp")}</p>}
        </div>}
      </section>}
      {allowedDatasets.length > 0 && owner && <section data-card-layout className="rounded-xl border bg-card p-5">
        <CardHeading as="h2" className="text-xl font-semibold">Workforce, inventory, and safety exports</CardHeading>
        <p className="my-3 text-sm text-muted-foreground">Preview exactly what is included before creating an owner-scoped, audited CSV.</p>
        <select aria-label="Implementation A export dataset" className="rounded border bg-background px-3 py-2" value={selectedImplementationDataset} onChange={(event) => setImplementationDataset(event.target.value as ImplementationExportDataset)}>
          {allowedDatasets.map(value => <option key={value} value={value}>{implementationExportDescriptions[value].label}</option>)}
        </select>
        <div className="my-4 rounded-lg border p-4 text-sm" aria-live="polite">
          <p><strong>Period:</strong> All retained authorized records</p>
          <p><strong>People and sites:</strong> Current company scope only</p>
          <p><strong>Included:</strong> {implementationExportDescriptions[selectedImplementationDataset].includes}</p>
          <p><strong>Excluded:</strong> {implementationExportDescriptions[selectedImplementationDataset].excludes}</p>
        </div>
        <WorkHubMiniCardButton data-tone="green" disabled={implementationExport.isPending} onClick={() => implementationExport.mutate()}>Create audited CSV</WorkHubMiniCardButton>
        <HubError error={implementationExport.error} />
      </section>}      {admin && <CsvImport />}
      {admin && (
        <section data-card-layout className="rounded-xl border bg-card p-5">
          <CardHeading as="h2" className="text-xl font-semibold">Import history</CardHeading>
          <HubError error={history.error} />
          {history.isLoading && <p role="status">Loading import history…</p>}
          {history.data?.batches.map((batch) => (
            <SavedImport
              key={batch.id}
              batch={batch}
              rows={
                history.data?.items.filter(
                  (item) => item.batchId === batch.id,
                ) ?? []
              }
              onApplied={() => {
                void history.refetch();
              }}
            />
          ))}
          {!history.isLoading && !history.data?.batches.length && (
            <p className="mt-3 text-sm text-muted-foreground">
              No import batches recorded.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
