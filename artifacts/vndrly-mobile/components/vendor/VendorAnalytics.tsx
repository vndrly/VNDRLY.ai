// Content and data flow are ported from pages/vendor-operating-analytics.tsx.
// This screen renders React Native primitives; only the dashboard map uses a WebView.
import React, { Component, Suspense, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { VendorOperatingAnalytics } from "@workspace/api-zod";
import { useAuth } from "@/hooks/use-auth";
import { apiFetchRaw } from "@/lib/api";
import VendorAnalyticsTrend from "./VendorAnalyticsTrend";
import { SurfaceBox, SurfaceText, Skeleton, SiteComMiniButton, PageBackButton, BrandedSelect, WorkHubMiniCardButton, NativeOption, Link, BarChart3, Clock, CircleDollarSign, ClipboardCheck, AlertTriangle, Users, MapPin, BriefcaseBusiness, Database, ChevronRight, RefreshCw } from "./analytics-native-ui";

class AnalyticsChartBoundary extends Component<{
    children: ReactNode;
}, {
    failed: boolean;
}> {
    state = { failed: false };
    static getDerivedStateFromError() { return { failed: true }; }
    render() {
        return this.state.failed ? <SurfaceBox variant="insight-chart-error" element="div"><SurfaceText element="p">Unable to load the chart.</SurfaceText><SiteComMiniButton icon={<RefreshCw />} accessibilityLabel="Reload page" title="Reload page" onClick={() => this.setState({failed:false})}/></SurfaceBox> : this.props.children;
    }
}
const usd = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value);
function Panel({ title, icon: Icon, children, subtitle, className = "", }: {
    title: string;
    icon: typeof BarChart3;
    children: ReactNode;
    subtitle?: string;
    className?: string;
}) {
    return (<SurfaceBox variant={`vendor-insight-panel ${className}`} element="section">
      <SurfaceBox element="header">
        <Icon />
        <SurfaceText element="h2">{title}</SurfaceText>
      </SurfaceBox>
      {subtitle && <SurfaceText variant="insight-subtitle" element="p">{subtitle}</SurfaceText>}
      {children}
    </SurfaceBox>);
}
export default function VendorAnalytics({ vendorId }: {
    vendorId: number;
}) {
    const { i18n } = useTranslation(), { user: signedInUser } = useAuth();
    const user = signedInUser ? {...signedInUser,userId:signedInUser.id} : null;
    const c = (en: string, es: string) => i18n.language.startsWith("es") ? es : en;
    const [days, setDays] = useState("90"), [mix, setMix] = useState<"customers" | "sites" | "services">("customers");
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
            const timeout = setTimeout(() => controller.abort(), 20000);
            const cancel = () => { clearTimeout(timeout); controller.abort(); };
            signal.addEventListener("abort", cancel, { once: true });
            if (signal.aborted)
                cancel();
            try {
                const response = await apiFetchRaw(`/api/analytics/vendor/${vendorId}?view=operating&days=${days}`, { signal: controller.signal });
                if (!response.ok)
                    throw new Error("Could not load vendor analytics");
                return await response.json();
            }
            finally {
                clearTimeout(timeout);
                signal.removeEventListener("abort", cancel);
            }
        },
        enabled: !!user && Number.isInteger(vendorId) && vendorId > 0,
        staleTime: 30000,
        retry: false,
        refetchInterval: 60000,
    });
    const d = query.data, windowLabel = days === "all"
        ? c("All history", "Todo el historial")
        : c(`Last ${days} days`, `Últimos ${days} días`);
    return (<SurfaceBox variant="vendor-insights current-theme-page" testID="vendor-analytics-page" element="div">
      <SurfaceBox variant="vendor-insights-heading" element="header">
        <SurfaceBox variant="vendor-insights-heading-copy" element="div">
          <PageBackButton fallbackHref={user?.role === "vendor" ? "/" : `/vendors/${vendorId}`}/>
          <BarChart3 />
          <SurfaceText element="h1">{c("Analytics", "Análisis")}</SurfaceText>
        </SurfaceBox>
        <SurfaceBox variant="vendor-insights-period" element="div">
          <SurfaceText element="label">
            {c("Activity period", "Período de actividad")}
          </SurfaceText>
          <BrandedSelect id="analytics-period" value={days} onChange={(e) => setDays(e.target.value)}>
            {["30", "90", "365", "all"].map((v) => (<NativeOption key={v} value={v}>
                {v === "all"
                ? c("All history", "Todo el historial")
                : c(`Last ${v} days`, `Últimos ${v} días`)}
              </NativeOption>))}
          </BrandedSelect>
          <SiteComMiniButton icon={<RefreshCw />} title={c("Refresh analytics", "Actualizar análisis")} accessibilityLabel={c("Refresh analytics", "Actualizar análisis")} onClick={() => void query.refetch()} disabled={query.isFetching}/>
        </SurfaceBox>
      </SurfaceBox>
      {query.isPending && (<SurfaceText element="p">
          {c("Loading operating analytics…", "Cargando análisis operativos…")}
        </SurfaceText>)}
      {query.isError && (<SurfaceText variant="insight-error" element="p">
          {c("Analytics could not be refreshed. Use the refresh button to retry.", "No se pudieron actualizar los análisis. Use el botón de actualización.")}
        </SurfaceText>)}
      {!d && <SurfaceBox variant="analytics-loading-layout" element="div">
        <SurfaceBox variant="vendor-insight-metrics" element="div">{[c("Awaiting review", "En revisión"), c("Overdue receivables", "Cuentas vencidas"), c("Work closed", "Trabajos cerrados"), c("Paid invoices", "Facturas pagadas")].map(title => <SurfaceBox key={title} element="div"><SurfaceText element="span">{title}</SurfaceText><Skeleton variant="h-8 w-full"/></SurfaceBox>)}</SurfaceBox>
        <SurfaceBox variant="vendor-insight-grid" element="div">{[
                [c("Needs attention now", "Requiere atención ahora"), AlertTriangle],
                [c("Where work stands", "Estado del trabajo"), ClipboardCheck],
                [c("Invoice collection", "Cobranza de facturas"), CircleDollarSign],
                [c("Work arriving & closing", "Trabajo recibido y cerrado"), BarChart3],
                [c("Customers, sites & services", "Clientes, sitios y servicios"), MapPin],
                [c("Delivery evidence", "Evidencia de ejecución"), Users],
                [c("How complete is the picture?", "¿Qué tan completos están los datos?"), Database],
            ].map(([title, Icon]) => <Panel key={title as string} title={title as string} icon={Icon as typeof BarChart3}><Skeleton variant="h-32 w-full"/></Panel>)}</SurfaceBox>
      </SurfaceBox>}
      {d && (<>
          <SurfaceBox variant="insight-context" element="div">
            <SurfaceText element="span">
              {c("Queues & receivables: current snapshot", "Colas y cuentas por cobrar: estado actual")}
            </SurfaceText>
            <SurfaceText element="span">
              {windowLabel} · {d.period.tickets}{" "}
              {c("tickets created", "tickets creados")}
            </SurfaceText>
            <SurfaceText element="time">
              {c("Updated", "Actualizado")}{" "}
              {new Date(d.asOf).toLocaleTimeString(undefined, {
                hour: "numeric",
                minute: "2-digit",
            })}
            </SurfaceText>
          </SurfaceBox>
          <SurfaceBox variant="vendor-insight-metrics" element="div">
            <SurfaceBox element="div">
              <Clock />
              <SurfaceText element="span">{c("Awaiting review", "En revisión")}</SurfaceText>
              <SurfaceText element="strong">{d.queue.review.count}</SurfaceText>
              <SurfaceText element="small">
                {usd(d.queue.review.amount)}{" "}
                {c("in ticket charges", "en cargos de tickets")} ·{" "}
                {d.queue.reviewOlder7Days}{" "}
                {c("older than 7 days", "con más de 7 días")}
              </SurfaceText>
            </SurfaceBox>
            <SurfaceBox element="div">
              <AlertTriangle />
              <SurfaceText element="span">{c("Overdue receivables", "Cuentas vencidas")}</SurfaceText>
              <SurfaceText element="strong">{usd(d.cash.overdue)}</SurfaceText>
              <SurfaceText element="small">
                {d.cash.overdueCount}{" "}
                {c("invoices past due · net of credits", "facturas vencidas, netas de créditos")}
              </SurfaceText>
            </SurfaceBox>
            <SurfaceBox element="div">
              <ClipboardCheck />
              <SurfaceText element="span">{c("Work closed", "Trabajos cerrados")}</SurfaceText>
              <SurfaceText element="strong">{d.delivery.closedTickets}</SurfaceText>
              <SurfaceText element="small">
                {windowLabel} ·{" "}
                {c("recorded ticket closures", "cierres registrados")}
              </SurfaceText>
            </SurfaceBox>
            <SurfaceBox element="div">
              <CircleDollarSign />
              <SurfaceText element="span">{c("Paid invoices", "Facturas pagadas")}</SurfaceText>
              <SurfaceText element="strong">{usd(d.cash.paidInPeriod)}</SurfaceText>
              <SurfaceText element="small">
                {windowLabel} · {d.cash.paidInvoiceCount}{" "}
                {c("fully paid invoices, by payment date", "facturas pagadas, por fecha de pago")}
              </SurfaceText>
            </SurfaceBox>
          </SurfaceBox>
          <SurfaceBox variant="vendor-insight-grid" element="div">
            <Panel title={c("Needs attention now", "Requiere atención ahora")} icon={AlertTriangle} subtitle={c("Oldest review work, corrections, and overdue invoices. Open a record to act.", "Revisiones antiguas, correcciones y facturas vencidas. Abra un registro para actuar.")}>
              <SurfaceBox variant="insight-attention-summary" element="div">
                <SurfaceText element="span">
                  {d.queue.reviewOlder7Days}{" "}
                  {c("reviews >7 days", "revisiones >7 días")}
                </SurfaceText>
                <SurfaceText element="span">
                  {d.queue.corrections.count} {c("corrections", "correcciones")}
                </SurfaceText>
                <SurfaceText element="span">
                  {d.cash.overdueCount}{" "}
                  {c("overdue invoices", "facturas vencidas")}
                </SurfaceText>
              </SurfaceBox>
              {d.attention.length ? (<SurfaceBox variant="insight-attention-list" element="div">
                  {d.attention.map((row) => (<Link key={`${row.kind}-${row.id}`} href={row.kind === "invoice"
                        ? `/invoices/${row.id}`
                        : `/tickets/${row.id}`}>
                      <SurfaceBox element="div">
                        <SurfaceText variant="insight-record-kind" element="span">
                          {row.kind === "invoice"
                        ? c("Invoice overdue", "Factura vencida")
                        : row.kind === "correction"
                            ? c("Correction", "Corrección")
                            : c("Review", "Revisión")}
                        </SurfaceText>
                        <SurfaceText element="strong">{row.label}</SurfaceText>
                        <SurfaceText element="small">{row.customer}</SurfaceText>
                      </SurfaceBox>
                      <SurfaceBox element="div">
                        <SurfaceText element="b">{row.ageDays}d</SurfaceText>
                        <SurfaceText element="small">
                          {row.dated
                        ? row.kind === "invoice"
                            ? c("past due", "vencida")
                            : c("in status", "en estado")
                        : c("since ticket update", "desde actualización")}
                        </SurfaceText>
                        {row.amount > 0 && <SurfaceText element="span">{usd(row.amount)}</SurfaceText>}
                      </SurfaceBox>
                      <ChevronRight />
                    </Link>))}
                </SurfaceBox>) : (<SurfaceText variant="insight-empty" element="p">
                  {c("No review backlog, corrections, or overdue invoices recorded.", "No hay revisiones pendientes, correcciones ni facturas vencidas registradas.")}
                </SurfaceText>)}
            </Panel>
            <Panel title={c("Where work stands", "Estado del trabajo")} icon={BriefcaseBusiness} subtitle={c("Current states across all history. Ticket charges are estimates, not collected revenue.", "Estados actuales de todo el historial. Los cargos son estimaciones, no ingresos cobrados.")}>
              <SurfaceBox variant="insight-stage-list" element="dl">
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
                    c("Approved / awaiting payment", "Aprobados / esperando pago"),
                    d.queue.approved.count,
                ],
            ].map(([label, value]) => (<SurfaceBox key={label} variant="insight-stage-row" element="div">
                    <SurfaceText element="dt">{label}</SurfaceText>
                    <SurfaceText element="dd">{value}</SurfaceText>
                  </SurfaceBox>))}
              </SurfaceBox>
              <SurfaceBox variant="insight-callout" element="div">
                <SurfaceText element="strong">{usd(d.queue.approved.amount)}</SurfaceText>
                <SurfaceText element="span">
                  {c("approved ticket charges awaiting payment status", "cargos aprobados en espera de pago")}
                </SurfaceText>
                <SurfaceText element="small">
                  {c("Ticket charges and invoice balances are separate views of the work. Do not add them together.", "Los cargos y los saldos son vistas distintas del trabajo. No deben sumarse.")}
                </SurfaceText>
              </SurfaceBox>
            </Panel>
            <Panel title={c("Invoice collection", "Cobranza de facturas")} icon={CircleDollarSign} subtitle={c("Issued invoices after recorded payments and credits. Aging uses due dates.", "Facturas emitidas descontando pagos y créditos. Antigüedad por vencimiento.")}>
              <SurfaceBox variant="insight-balance" element="div">
                <SurfaceText element="span">{c("Open balance", "Saldo pendiente")}</SurfaceText>
                <SurfaceText element="strong">{usd(d.cash.open)}</SurfaceText>
              </SurfaceBox>
              <SurfaceBox variant="insight-aging" element="div">
                {d.cash.buckets.map((bucket) => (<SurfaceBox key={bucket.label} element="div">
                    <SurfaceText element="span">{bucket.label}</SurfaceText>
                    <SurfaceText element="strong">{usd(bucket.amount)}</SurfaceText>
                    <SurfaceBox variant="insight-meter" element="div">
                      <SurfaceBox style={{
                    width: `${d.cash.open ? (bucket.amount / d.cash.open) * 100 : 0}%`,
                }} element="i"/>
                    </SurfaceBox>
                  </SurfaceBox>))}
              </SurfaceBox>
              {!!d.cash.missingDueDateCount && (<SurfaceText variant="insight-footnote" element="p">
                  {d.cash.missingDueDateCount}{" "}
                  {c("open invoices have no due date; included in Current, not overdue.", "facturas sin vencimiento: incluidas en Corriente, no vencidas.")}
                </SurfaceText>)}
              <SurfaceText variant="insight-footnote" element="p">
                {c("Paid invoices above use the recorded paid date and exclude partial-payment cash movements.", "Las facturas pagadas usan su fecha registrada y excluyen movimientos de pagos parciales.")}
              </SurfaceText>
            </Panel>
            <Panel title={c("Work arriving & closing", "Trabajo recibido y cerrado")} icon={BarChart3} subtitle={`${windowLabel} · ${c("Created and closed each month; these can be different tickets.", "Creados y cerrados por mes; pueden ser tickets distintos.")}`}>
              {d.trend.some((r) => r.tickets || r.closed) ? (<AnalyticsChartBoundary key={`${vendorId}:${days}`}><Suspense fallback={<Skeleton variant="h-[230px] w-full"/>}><VendorAnalyticsTrend trend={d.trend} spanish={i18n.language.startsWith("es")}/></Suspense></AnalyticsChartBoundary>) : (<SurfaceText variant="insight-empty" element="p">
                  {c("No recorded activity in this period.", "No hay actividad registrada en este período.")}
                </SurfaceText>)}
            </Panel>
          </SurfaceBox>
          <Panel title={c("Customers, sites & services", "Clientes, sitios y servicios")} icon={MapPin} subtitle={c("Tickets created in the period. Charges include draft and unapproved lines; they are not profit or cash.", "Tickets creados en el período. Los cargos incluyen líneas sin aprobar; no son utilidad ni efectivo.")}>
            <SurfaceBox variant="insight-tabs" accessibilityLabel={c("Group work by", "Agrupar trabajo por")} element="div">
              {([
                ["customers", c("Customers", "Clientes")],
                ["sites", c("Sites", "Sitios")],
                ["services", c("Services", "Servicios")],
            ] as const).map(([key, label]) => (<WorkHubMiniCardButton key={key} aria-pressed={mix === key} onClick={() => setMix(key)}>
                  {label}
                </WorkHubMiniCardButton>))}
            </SurfaceBox>
            <SurfaceBox variant="insight-table-wrap" element="div">
              <SurfaceBox element="table">
                <SurfaceBox element="thead">
                  <SurfaceBox element="tr">
                    <SurfaceText element="th">{c("Name", "Nombre")}</SurfaceText>
                    <SurfaceText element="th">{c("Tickets", "Tickets")}</SurfaceText>
                    <SurfaceText element="th">{c("Ticket charges", "Cargos de tickets")}</SurfaceText>
                    {mix !== "services" && (<SurfaceText element="th">{c("In review now", "En revisión ahora")}</SurfaceText>)}
                  </SurfaceBox>
                </SurfaceBox>
                <SurfaceBox element="tbody">
                  {d[mix].map((row, index) => (<SurfaceBox key={index} element="tr">
                      <SurfaceText element="td">{row.name}</SurfaceText>
                      <SurfaceText element="td">{row.tickets}</SurfaceText>
                      <SurfaceText element="td">{usd(row.charges)}</SurfaceText>
                      {"review" in row && <SurfaceText element="td">{row.review}</SurfaceText>}
                    </SurfaceBox>))}
                </SurfaceBox>
              </SurfaceBox>
              {!d[mix].length && (<SurfaceText variant="insight-empty" element="p">
                  {c("No tickets created in this period.", "No hay tickets creados en este período.")}
                </SurfaceText>)}
            </SurfaceBox>
          </Panel>
          <SurfaceBox variant="vendor-insight-grid" element="div">
            <Panel title={c("Delivery evidence", "Evidencia de ejecución")} icon={Users} subtitle={`${windowLabel} · ${c("Recorded check-in sessions and review history.", "Sesiones de registro e historial de revisión.")}`}>
              <SurfaceBox variant="insight-evidence-grid" element="div">
                <SurfaceBox element="div">
                  <SurfaceText element="span">{c("Recorded labor hours", "Horas registradas")}</SurfaceText>
                  <SurfaceText element="strong">
                    {d.delivery.completedSessions
                ? d.delivery.recordedHours.toLocaleString()
                : "—"}
                  </SurfaceText>
                  <SurfaceText element="small">
                    {d.delivery.completedSessions}{" "}
                    {c("completed sessions", "sesiones completas")}
                  </SurfaceText>
                </SurfaceBox>
                <SurfaceBox element="div">
                  <SurfaceText element="span">
                    {c("People with recorded hours", "Personas con horas")}
                  </SurfaceText>
                  <SurfaceText element="strong">
                    {d.delivery.completedSessions
                ? d.delivery.activePeople
                : "—"}
                  </SurfaceText>
                  <SurfaceText element="small">
                    {c("Not a utilization rate", "No es una tasa de utilización")}
                  </SurfaceText>
                </SurfaceBox>
                <SurfaceBox element="div">
                  <SurfaceText element="span">
                    {c("No recorded return for correction", "Sin devolución registrada")}
                  </SurfaceText>
                  <SurfaceText element="strong">
                    {d.delivery.firstPassRate === null
                ? "—"
                : `${d.delivery.firstPassRate}%`}
                  </SurfaceText>
                  <SurfaceText element="small">
                    {d.delivery.reviewedTickets}{" "}
                    {c("tickets with approval / return history", "tickets con historial de aprobación o devolución")}
                  </SurfaceText>
                </SurfaceBox>
                <SurfaceBox element="div">
                  <SurfaceText element="span">
                    {c("Tickets with GPS evidence", "Tickets con evidencia GPS")}
                  </SurfaceText>
                  <SurfaceText element="strong">
                    {d.delivery.gpsObserved} / {d.delivery.gpsEligible}
                  </SurfaceText>
                  <SurfaceText element="small">
                    {c("Coordinates recorded, not site compliance", "Coordenadas, no cumplimiento en sitio")}
                  </SurfaceText>
                </SurfaceBox>
              </SurfaceBox>
              <SurfaceText variant="insight-footnote" element="p">
                {c("Hours: completed sessions ending in the period. Quality: tickets created in the period with approval/return decisions; this is not first-time-fix rate.", "Horas: sesiones terminadas en el período. Calidad: tickets creados con decisiones registradas; no es resolución en primera visita.")}
              </SurfaceText>
            </Panel>
            <Panel title={c("How complete is the picture?", "¿Qué tan completos están los datos?")} icon={Database} subtitle={c("All-history coverage. Missing evidence does not become a perfect score.", "Cobertura del historial. Los datos ausentes no se convierten en puntajes perfectos.")}>
              <SurfaceBox variant="insight-stage-list" element="dl">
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
            ].map(([label, value]) => (<SurfaceBox key={label} variant="insight-stage-row" element="div">
                    <SurfaceText element="dt">{label}</SurfaceText>
                    <SurfaceText element="dd">
                      {value} / {d.coverage.totalTickets}
                    </SurfaceText>
                  </SurfaceBox>))}
              </SurfaceBox>
              <SurfaceText variant="insight-footnote" element="p">
                {c("Utilization, on-time service, profit margin, and first-time fix require reliable capacity, service targets, actual costs, and repeat-visit records. They are not inferred from ticket counts.", "La utilización, puntualidad, margen y resolución en primera visita requieren capacidad, metas, costos y registros de visitas repetidas.")}
              </SurfaceText>
            </Panel>
          </SurfaceBox>
        </>)}
    </SurfaceBox>);
}
