import { Skeleton } from "@/components/ui/skeleton";
import { SiteComMiniButton } from "@/components/sitecom-mini-button";
import { Component, lazy, Suspense, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "wouter";
import {
  BarChart3,
  Clock,
  CircleDollarSign,
  ClipboardCheck,
  AlertTriangle,
  Users,
  MapPin,
  BriefcaseBusiness,
  Database,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import type { VendorOperatingAnalytics } from "@workspace/api-zod";
import { useAuth } from "@/hooks/use-auth";
import PageBackButton from "@/components/page-back-button";
import {
  BrandedSelect,
  WorkHubMiniCardButton,
} from "@/components/work-hub/chrome";
import "./vendor-operating-analytics.css";

const VendorAnalyticsTrend = lazy(() => import("./vendor-analytics-trend"));

class AnalyticsChartBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <div className="insight-chart-error"><p role="alert">Unable to load the chart.</p><SiteComMiniButton icon={<RefreshCw aria-hidden="true" />} aria-label="Reload page" title="Reload page" onClick={() => window.location.reload()} /></div> : this.props.children;
  }
}

const usd = (value: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    value,
  );
function Panel({
  title,
  icon: Icon,
  children,
  subtitle,
  className = "",
}: {
  title: string;
  icon: typeof BarChart3;
  children: ReactNode;
  subtitle?: string;
  className?: string;
}) {
  return (
    <section className={`vendor-insight-panel ${className}`}>
      <header>
        <Icon aria-hidden="true" />
        <h2>{title}</h2>
      </header>
      {subtitle && <p className="insight-subtitle">{subtitle}</p>}
      {children}
    </section>
  );
}
export default function VendorAnalytics({ vendorId }: { vendorId: number }) {
  const { i18n } = useTranslation(),
    { user } = useAuth();
  const c = (en: string, es: string) =>
    i18n.language.startsWith("es") ? es : en;
  const [days, setDays] = useState("90"),
    [mix, setMix] = useState<"customers" | "sites" | "services">("customers");
  const query = useQuery<VendorOperatingAnalytics>({
    queryKey: [
      "vendor-operating-analytics",
      user?.userId,
      user?.activeMembershipId,
      vendorId,
      days,
    ],
    queryFn: async ({ signal }) => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20_000);
      const cancel = () => { clearTimeout(timeout); controller.abort(); };
      signal.addEventListener("abort", cancel, { once: true });
      if (signal.aborted) cancel();
      try {
        const response = await fetch(
          `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api/analytics/vendor/${vendorId}?view=operating&days=${days}`,
          { credentials: "include", signal: controller.signal },
        );
        if (!response.ok) throw new Error("Could not load vendor analytics");
        return await response.json();
      } finally {
        clearTimeout(timeout);
        signal.removeEventListener("abort", cancel);
      }
    },
    enabled: !!user && Number.isInteger(vendorId) && vendorId > 0,
    staleTime: 30_000,
    retry: false,
    refetchInterval: 60000,
  });
  const d = query.data,
    windowLabel =
      days === "all"
        ? c("All history", "Todo el historial")
        : c(`Last ${days} days`, `Últimos ${days} días`);
  return (
    <div
      className="vendor-insights current-theme-page"
      data-testid="vendor-analytics-page"
    >
      <header className="vendor-insights-heading">
        <div className="vendor-insights-heading-copy">
          <PageBackButton
            fallbackHref={
              user?.role === "vendor" ? "/" : `/vendors/${vendorId}`
            }
          />
          <BarChart3 aria-hidden="true" />
          <h1>{c("Analytics", "Análisis")}</h1>
        </div>
        <div className="vendor-insights-period">
          <label htmlFor="analytics-period">
            {c("Activity period", "Período de actividad")}
          </label>
          <BrandedSelect
            id="analytics-period"
            value={days}
            onChange={(e) => setDays(e.target.value)}
          >
            {["30", "90", "365", "all"].map((v) => (
              <option key={v} value={v}>
                {v === "all"
                  ? c("All history", "Todo el historial")
                  : c(`Last ${v} days`, `Últimos ${v} días`)}
              </option>
            ))}
          </BrandedSelect>
          <SiteComMiniButton
            icon={<RefreshCw aria-hidden="true" />}
            title={c("Refresh analytics", "Actualizar análisis")}
            aria-label={c("Refresh analytics", "Actualizar análisis")}
            data-vwin-control="icon"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          />
        </div>
      </header>
      {query.isPending && (
        <p role="status">
          {c("Loading operating analytics…", "Cargando análisis operativos…")}
        </p>
      )}
      {query.isError && (
        <p className="insight-error" role="alert">
          {c(
            "Analytics could not be refreshed. Use the refresh button to retry.",
            "No se pudieron actualizar los análisis. Use el botón de actualización.",
          )}
        </p>
      )}
      {!d && <div className="analytics-loading-layout" aria-busy={query.isPending}>
        <div className="vendor-insight-metrics">{[c("Awaiting review", "En revisión"), c("Overdue receivables", "Cuentas vencidas"), c("Work closed", "Trabajos cerrados"), c("Paid invoices", "Facturas pagadas")].map(title => <div key={title}><span>{title}</span><Skeleton className="h-8 w-full" /></div>)}</div>
        <div className="vendor-insight-grid">{[
          [c("Needs attention now", "Requiere atención ahora"), AlertTriangle],
          [c("Where work stands", "Estado del trabajo"), ClipboardCheck],
          [c("Invoice collection", "Cobranza de facturas"), CircleDollarSign],
          [c("Work arriving & closing", "Trabajo recibido y cerrado"), BarChart3],
          [c("Customers, sites & services", "Clientes, sitios y servicios"), MapPin],
          [c("Delivery evidence", "Evidencia de ejecución"), Users],
          [c("How complete is the picture?", "¿Qué tan completos están los datos?"), Database],
        ].map(([title, Icon]) => <Panel key={title as string} title={title as string} icon={Icon as typeof BarChart3}><Skeleton className="h-32 w-full" /></Panel>)}</div>
      </div>}
      {d && (
        <>
          <div className="insight-context">
            <span>
              {c(
                "Queues & receivables: current snapshot",
                "Colas y cuentas por cobrar: estado actual",
              )}
            </span>
            <span>
              {windowLabel} · {d.period.tickets}{" "}
              {c("tickets created", "tickets creados")}
            </span>
            <time dateTime={d.asOf}>
              {c("Updated", "Actualizado")}{" "}
              {new Date(d.asOf).toLocaleTimeString(undefined, {
                hour: "numeric",
                minute: "2-digit",
              })}
            </time>
          </div>
          <div className="vendor-insight-metrics">
            <div>
              <Clock />
              <span>{c("Awaiting review", "En revisión")}</span>
              <strong>{d.queue.review.count}</strong>
              <small>
                {usd(d.queue.review.amount)}{" "}
                {c("in ticket charges", "en cargos de tickets")} ·{" "}
                {d.queue.reviewOlder7Days}{" "}
                {c("older than 7 days", "con más de 7 días")}
              </small>
            </div>
            <div>
              <AlertTriangle />
              <span>{c("Overdue receivables", "Cuentas vencidas")}</span>
              <strong>{usd(d.cash.overdue)}</strong>
              <small>
                {d.cash.overdueCount}{" "}
                {c(
                  "invoices past due · net of credits",
                  "facturas vencidas, netas de créditos",
                )}
              </small>
            </div>
            <div>
              <ClipboardCheck />
              <span>{c("Work closed", "Trabajos cerrados")}</span>
              <strong>{d.delivery.closedTickets}</strong>
              <small>
                {windowLabel} ·{" "}
                {c("recorded ticket closures", "cierres registrados")}
              </small>
            </div>
            <div>
              <CircleDollarSign />
              <span>{c("Paid invoices", "Facturas pagadas")}</span>
              <strong>{usd(d.cash.paidInPeriod)}</strong>
              <small>
                {windowLabel} · {d.cash.paidInvoiceCount}{" "}
                {c(
                  "fully paid invoices, by payment date",
                  "facturas pagadas, por fecha de pago",
                )}
              </small>
            </div>
          </div>
          <div className="vendor-insight-grid">
            <Panel
              title={c("Needs attention now", "Requiere atención ahora")}
              icon={AlertTriangle}
              subtitle={c(
                "Oldest review work, corrections, and overdue invoices. Open a record to act.",
                "Revisiones antiguas, correcciones y facturas vencidas. Abra un registro para actuar.",
              )}
            >
              <div className="insight-attention-summary">
                <span>
                  {d.queue.reviewOlder7Days}{" "}
                  {c("reviews >7 days", "revisiones >7 días")}
                </span>
                <span>
                  {d.queue.corrections.count} {c("corrections", "correcciones")}
                </span>
                <span>
                  {d.cash.overdueCount}{" "}
                  {c("overdue invoices", "facturas vencidas")}
                </span>
              </div>
              {d.attention.length ? (
                <div className="insight-attention-list">
                  {d.attention.map((row) => (
                    <Link
                      key={`${row.kind}-${row.id}`}
                      href={
                        row.kind === "invoice"
                          ? `/invoices/${row.id}`
                          : `/tickets/${row.id}`
                      }
                    >
                      <div>
                        <span className="insight-record-kind">
                          {row.kind === "invoice"
                            ? c("Invoice overdue", "Factura vencida")
                            : row.kind === "correction"
                              ? c("Correction", "Corrección")
                              : c("Review", "Revisión")}
                        </span>
                        <strong>{row.label}</strong>
                        <small>{row.customer}</small>
                      </div>
                      <div>
                        <b>{row.ageDays}d</b>
                        <small>
                          {row.dated
                            ? row.kind === "invoice"
                              ? c("past due", "vencida")
                              : c("in status", "en estado")
                            : c("since ticket update", "desde actualización")}
                        </small>
                        {row.amount > 0 && <span>{usd(row.amount)}</span>}
                      </div>
                      <ChevronRight />
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="insight-empty">
                  {c(
                    "No review backlog, corrections, or overdue invoices recorded.",
                    "No hay revisiones pendientes, correcciones ni facturas vencidas registradas.",
                  )}
                </p>
              )}
            </Panel>
            <Panel
              title={c("Where work stands", "Estado del trabajo")}
              icon={BriefcaseBusiness}
              subtitle={c(
                "Current states across all history. Ticket charges are estimates, not collected revenue.",
                "Estados actuales de todo el historial. Los cargos son estimaciones, no ingresos cobrados.",
              )}
            >
              <dl className="insight-stage-list">
                {[
                  [
                    c("Offers awaiting acceptance", "Ofertas sin aceptar"),
                    d.queue.awaitingAcceptance,
                  ],
                  [
                    c("Accepted / not started", "Aceptados / sin iniciar"),
                    d.queue.ready,
                  ],
                  [c("Working", "En trabajo"), d.queue.working],
                  [c("Awaiting review", "En revisión"), d.queue.review.count],
                  [
                    c("Returned for correction", "Devueltos para corregir"),
                    d.queue.corrections.count,
                  ],
                  [
                    c(
                      "Approved / awaiting payment",
                      "Aprobados / esperando pago",
                    ),
                    d.queue.approved.count,
                  ],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              <div className="insight-callout">
                <strong>{usd(d.queue.approved.amount)}</strong>
                <span>
                  {c(
                    "approved ticket charges awaiting payment status",
                    "cargos aprobados en espera de pago",
                  )}
                </span>
                <small>
                  {c(
                    "Ticket charges and invoice balances are separate views of the work. Do not add them together.",
                    "Los cargos y los saldos son vistas distintas del trabajo. No deben sumarse.",
                  )}
                </small>
              </div>
            </Panel>
            <Panel
              title={c("Invoice collection", "Cobranza de facturas")}
              icon={CircleDollarSign}
              subtitle={c(
                "Issued invoices after recorded payments and credits. Aging uses due dates.",
                "Facturas emitidas descontando pagos y créditos. Antigüedad por vencimiento.",
              )}
            >
              <div className="insight-balance">
                <span>{c("Open balance", "Saldo pendiente")}</span>
                <strong>{usd(d.cash.open)}</strong>
              </div>
              <div className="insight-aging">
                {d.cash.buckets.map((bucket) => (
                  <div key={bucket.label}>
                    <span>{bucket.label}</span>
                    <strong>{usd(bucket.amount)}</strong>
                    <div className="insight-meter">
                      <i
                        style={{
                          width: `${d.cash.open ? (bucket.amount / d.cash.open) * 100 : 0}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              {!!d.cash.missingDueDateCount && (
                <p className="insight-footnote">
                  {d.cash.missingDueDateCount}{" "}
                  {c(
                    "open invoices have no due date; included in Current, not overdue.",
                    "facturas sin vencimiento: incluidas en Corriente, no vencidas.",
                  )}
                </p>
              )}
              <p className="insight-footnote">
                {c(
                  "Paid invoices above use the recorded paid date and exclude partial-payment cash movements.",
                  "Las facturas pagadas usan su fecha registrada y excluyen movimientos de pagos parciales.",
                )}
              </p>
            </Panel>
            <Panel
              title={c("Work arriving & closing", "Trabajo recibido y cerrado")}
              icon={BarChart3}
              subtitle={`${windowLabel} · ${c("Created and closed each month; these can be different tickets.", "Creados y cerrados por mes; pueden ser tickets distintos.")}`}
            >
              {d.trend.some((r) => r.tickets || r.closed) ? (
                <AnalyticsChartBoundary key={`${vendorId}:${days}`}><Suspense fallback={<Skeleton className="h-[230px] w-full" />}><VendorAnalyticsTrend trend={d.trend} spanish={i18n.language.startsWith("es")} /></Suspense></AnalyticsChartBoundary>
              ) : (
                <p className="insight-empty">
                  {c(
                    "No recorded activity in this period.",
                    "No hay actividad registrada en este período.",
                  )}
                </p>
              )}
            </Panel>
          </div>
          <Panel
            title={c(
              "Customers, sites & services",
              "Clientes, sitios y servicios",
            )}
            icon={MapPin}
            subtitle={c(
              "Tickets created in the period. Charges include draft and unapproved lines; they are not profit or cash.",
              "Tickets creados en el período. Los cargos incluyen líneas sin aprobar; no son utilidad ni efectivo.",
            )}
          >
            <div
              className="insight-tabs"
              role="group"
              aria-label={c("Group work by", "Agrupar trabajo por")}
            >
              {(
                [
                  ["customers", c("Customers", "Clientes")],
                  ["sites", c("Sites", "Sitios")],
                  ["services", c("Services", "Servicios")],
                ] as const
              ).map(([key, label]) => (
                <WorkHubMiniCardButton
                  key={key}
                  aria-pressed={mix === key}
                  onClick={() => setMix(key)}
                >
                  {label}
                </WorkHubMiniCardButton>
              ))}
            </div>
            <div className="insight-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{c("Name", "Nombre")}</th>
                    <th>{c("Tickets", "Tickets")}</th>
                    <th>{c("Ticket charges", "Cargos de tickets")}</th>
                    {mix !== "services" && (
                      <th>{c("In review now", "En revisión ahora")}</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {d[mix].map((row, index) => (
                    <tr key={index}>
                      <td>{row.name}</td>
                      <td>{row.tickets}</td>
                      <td>{usd(row.charges)}</td>
                      {"review" in row && <td>{row.review}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
              {!d[mix].length && (
                <p className="insight-empty">
                  {c(
                    "No tickets created in this period.",
                    "No hay tickets creados en este período.",
                  )}
                </p>
              )}
            </div>
          </Panel>
          <div className="vendor-insight-grid">
            <Panel
              title={c("Delivery evidence", "Evidencia de ejecución")}
              icon={Users}
              subtitle={`${windowLabel} · ${c("Recorded check-in sessions and review history.", "Sesiones de registro e historial de revisión.")}`}
            >
              <div className="insight-evidence-grid">
                <div>
                  <span>{c("Recorded labor hours", "Horas registradas")}</span>
                  <strong>
                    {d.delivery.completedSessions
                      ? d.delivery.recordedHours.toLocaleString()
                      : "—"}
                  </strong>
                  <small>
                    {d.delivery.completedSessions}{" "}
                    {c("completed sessions", "sesiones completas")}
                  </small>
                </div>
                <div>
                  <span>
                    {c("People with recorded hours", "Personas con horas")}
                  </span>
                  <strong>
                    {d.delivery.completedSessions
                      ? d.delivery.activePeople
                      : "—"}
                  </strong>
                  <small>
                    {c(
                      "Not a utilization rate",
                      "No es una tasa de utilización",
                    )}
                  </small>
                </div>
                <div>
                  <span>
                    {c(
                      "No recorded return for correction",
                      "Sin devolución registrada",
                    )}
                  </span>
                  <strong>
                    {d.delivery.firstPassRate === null
                      ? "—"
                      : `${d.delivery.firstPassRate}%`}
                  </strong>
                  <small>
                    {d.delivery.reviewedTickets}{" "}
                    {c(
                      "tickets with approval / return history",
                      "tickets con historial de aprobación o devolución",
                    )}
                  </small>
                </div>
                <div>
                  <span>
                    {c(
                      "Tickets with GPS evidence",
                      "Tickets con evidencia GPS",
                    )}
                  </span>
                  <strong>
                    {d.delivery.gpsObserved} / {d.delivery.gpsEligible}
                  </strong>
                  <small>
                    {c(
                      "Coordinates recorded, not site compliance",
                      "Coordenadas, no cumplimiento en sitio",
                    )}
                  </small>
                </div>
              </div>
              <p className="insight-footnote">
                {c(
                  "Hours: completed sessions ending in the period. Quality: tickets created in the period with approval/return decisions; this is not first-time-fix rate.",
                  "Horas: sesiones terminadas en el período. Calidad: tickets creados con decisiones registradas; no es resolución en primera visita.",
                )}
              </p>
            </Panel>
            <Panel
              title={c(
                "How complete is the picture?",
                "¿Qué tan completos están los datos?",
              )}
              icon={Database}
              subtitle={c(
                "All-history coverage. Missing evidence does not become a perfect score.",
                "Cobertura del historial. Los datos ausentes no se convierten en puntajes perfectos.",
              )}
            >
              <dl className="insight-stage-list">
                {[
                  [
                    c("Tickets with charge lines", "Tickets con cargos"),
                    d.coverage.pricedTickets,
                  ],
                  [
                    c("Tickets with check-in sessions", "Tickets con sesiones"),
                    d.coverage.ticketsWithSessions,
                  ],
                  [
                    c("Tickets with status history", "Tickets con historial"),
                    d.coverage.ticketsWithHistory,
                  ],
                  [
                    c("Tickets with schedules", "Tickets programados"),
                    d.coverage.scheduledTickets,
                  ],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>
                      {value} / {d.coverage.totalTickets}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="insight-footnote">
                {c(
                  "Utilization, on-time service, profit margin, and first-time fix require reliable capacity, service targets, actual costs, and repeat-visit records. They are not inferred from ticket counts.",
                  "La utilización, puntualidad, margen y resolución en primera visita requieren capacidad, metas, costos y registros de visitas repetidas.",
                )}
              </p>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
