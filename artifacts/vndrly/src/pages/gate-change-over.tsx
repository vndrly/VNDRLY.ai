import { aggregateGateSnapshots } from "@/lib/aggregate-gate-snapshots";
import { embeddedIosGatePage, iosPreviewParentOrigin } from "@/lib/gate-dashboard-session";
import { suggestGateFromGps, type GateLocationObservation } from "@workspace/gate-booth";
import { useGateOperatingContext } from "@/hooks/use-gate-operating-context";
import { readGateSelection, useGateSelection, saveGateSelection } from "@/lib/gate-selection";
import GateDailyBillingPanel from "@/components/gate-daily-billing-panel";
import { CardHeading } from "@/components/ui/card-heading";
import { GateShiftNoteContent } from "@/components/gate-shift-note-content";
import GateShiftNotesList from "@/components/gate-shift-notes-list";
import { GateActivityCard } from "@/components/gate-activity-card";
import { GateDashboardLiveSummary } from "@/components/gate-dashboard-live-summary";
import WorkdayControls from "@/components/workday-controls";
import GateHandoffDesk from "@/components/gate-handoff-desk";
import DashboardTasks from "@/components/work-hub/dashboard-tasks";
import { WorkspacePanel } from "@/components/work-hub/workspace-panel";
import "@/components/gate-dashboard.css";
import GateWatchSummary from "@/components/gate-watch-summary";
import GateAssumeWatchFlyout from "@/components/gate-assume-watch-flyout";
import GateGpsSelector from "@/components/gate-gps-selector";
import GateSiteGateSelect from "@/components/gate-site-gate-select";
import { gateDashboardSelectorLabel } from "@/lib/warwick-gate-label";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { haversineMeters } from "@workspace/map-utils";
import { Link, useSearch } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ClipboardList, LayoutDashboard, LogIn, LogOut, Users, UserCheck, Car, Clock3, AlertTriangle, Shield } from "lucide-react";
import {
  type ChangeOverState,
  type ChangeOverSnapshot,
  type ShiftNotesResponse,
  type ShiftNote,
  evaluateGpsFence,
} from "@workspace/gate-booth";
import { useAuth } from "@/hooks/use-auth";
import { GateIncidentReport } from "@/components/gate-incident-report";


import BrandPillButton from "@/components/brand-pill-button";
import ContentPaneBackLink from "@/components/content-pane-back-link";
import { BrandedInput } from "@/components/work-hub/chrome";
import { GateDropdown } from "@/components/gate-dropdown";
import { useCardNextSteps } from "@/components/card-next-steps";
import { GateReportToolbar, type GateReportRange } from "@/components/gate-report-toolbar";
import { Card, CardContent, CARD_SURFACE_CLASS } from "@/components/ui/card";
import { FIELD_OPS_PAGE_CLASS } from "@/lib/field-ops-content-pane";
import { changeOverRequest as request } from "@/lib/change-over-api";

function ViewedShiftNote({ stationId, note, children }: { stationId: string; note: ShiftNote; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), cache = useQueryClient();
  const { user } = useAuth();
  useEffect(() => {
    if (!ref.current || note.viewed_at || !user?.userId || typeof IntersectionObserver === "undefined") return;
    let pending = false, active = true;
    const observer = new IntersectionObserver(entries => {
      if (pending || !entries.some(entry => entry.isIntersecting)) return;
      pending = true;
      void request(`/${stationId}/notes/${note.id}/viewed`, {}).then(() => {
        observer.disconnect();
        if (active) void cache.invalidateQueries({ queryKey: ["gate-recent-shift-notes", user.userId, user.activeMembershipId, user.vendorId, user.partnerId, stationId] });
      }).catch(() => { pending = false; });
    }, { threshold: 0.1 });
    observer.observe(ref.current);
    return () => { active = false; observer.disconnect(); };
  }, [stationId, note.id, note.viewed_at, user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId, cache]);
  return <div ref={ref} id={`shift-note-${note.id}`}>{children}</div>;
}

export function ShiftSnapshotView({
  snapshot,
  historyBaseHref,
  activityWindow,
  liveScope,
  allGates = false,
}: {
  snapshot: ChangeOverSnapshot | null;
  historyBaseHref?: string;
  activityWindow?: "24h";
  liveScope?: string;
  allGates?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const es = (i18n?.language ?? "en").startsWith("es"), c = (en: string, spanish: string) => es ? spanish : en;
  const metricRecordType: Record<string, string> = {
    checkIns: "check_ins",
    checkOuts: "check_outs",
    onSiteVisitorRecords: "visitors_on_site",
    onSiteEmployeeRecords: "employees_on_site",
    onSiteVehicles: "vehicles_on_site",
    pendingAdmission: "pending",
  };
  if (historyBaseHref) {
    const unavailable = c("Site records unavailable.", "Registros del sitio no disponibles.");
    type RecordRow = ChangeOverSnapshot["outstanding"][number] & { checkOut?: string | null };
    const records = new Map<string, RecordRow>([...(snapshot?.records ?? []), ...(snapshot?.outstanding ?? [])].map(row => [row.id, row]));
    const recordLink = (row: RecordRow, recordType: string, key = row.id, detail?: string) => {
      const recordId = row.id.replace(/^checkin:/, "employee:");
      const recordParams = new URLSearchParams(historyBaseHref.split("?")[1]);
      if (row.siteId) recordParams.set("siteId",String(row.siteId));
      recordParams.delete("stationId");
      const linkedRecordHref = `/gate/history?${recordParams}`;
      const pending = recordType === "pending" || snapshot?.metricRecordIds?.pendingAdmission?.includes(row.id);
      const departed = row.checkOut && Date.parse(row.checkOut) <= Date.parse(snapshot?.generatedAt ?? "");
      const status = pending ? c("Awaiting Admission", "Esperando admisión") : departed ? c("Departed", "Salió") : c("On Site", "En el sitio");
      const company = row.company?.replace(/\s*\(fictional\)/gi, "").trim();
      const plate = row.plate?.trim().replace(/\s*[:•·]\s*/, ".");
      const description = [[company, plate].filter(Boolean).join(" "), status].filter(Boolean).join(" · ");
      return <Link key={key} className="gate-metric-record" href={`${linkedRecordHref}&recordType=${recordType}&recordId=${encodeURIComponent(recordId)}&view=record`}><strong>{row.name || row.id}</strong><small title={detail ?? description}>{description}</small></Link>;
    };
    const metric = (key: keyof ChangeOverSnapshot["metrics"], Icon: typeof LogIn) => {
      const ids = snapshot?.metricRecordIds?.[key];
      const matching = ids ? ids.map(id => records.get(id)).filter((row): row is RecordRow => Boolean(row)) :
        (snapshot?.outstanding ?? []).filter(row => key === "onSiteVisitorRecords" ? row.kind === "visitor" : key === "onSiteEmployeeRecords" ? row.kind === "employee" : false);
      return <details key={key} className="gate-panel-disclosure" data-testid={`dashboard-metric-${key}`}>
        <GateDashboardLiveSummary scope={liveScope} row={key} value={snapshot?.metrics[key]}><Icon aria-hidden="true" /><span className="flex-1">{t(`changeOver.${key}`)}</span><small>{snapshot ? String(snapshot.metrics[key]) : c("Unavailable", "No disponible")}</small></GateDashboardLiveSummary>
        <div className="gate-panel-detail"><div className="gate-metric-records">{matching.map(row => recordLink(row, metricRecordType[key]))}</div>
          {!matching.length && <p>{snapshot && snapshot.metrics[key] === 0 ? t("changeOver.none") : unavailable}</p>}
          <Link className="gate-all-shift-notes" href={`${historyBaseHref}&recordType=${metricRecordType[key]}`}>{c("Open Gate Log", "Abrir registro de acceso")}</Link>
        </div>
      </details>;
    };
    return <>
      <div id="gate-activity-native-slot" data-snapshot={snapshot ? JSON.stringify(snapshot) : ""} data-history-base-href={historyBaseHref} data-activity-window={activityWindow ?? ""} data-scope-label={allGates ? c("All gates", "Todos los accesos") : ""}
        data-check-ins={snapshot?.metrics.checkIns} data-check-outs={snapshot?.metrics.checkOuts} data-pending-admission={snapshot?.metrics.pendingAdmission} data-items-to-review={snapshot?.exceptions.length} data-since={allGates ? undefined : snapshot?.startedAt}>
        <GateActivityCard snapshot={snapshot} historyBaseHref={historyBaseHref} activityWindow={activityWindow} liveScope={liveScope} scopeLabel={allGates ? c("All gates", "Todos los accesos") : undefined} />
      </div>
      <div id="gate-on-site-native-slot" data-all-gates={allGates ? "1" : "0"}>
      <WorkspacePanel title={c("On site", "En el sitio")} subtitle={allGates ? c("Recorded presence across all gates", "Presencia registrada en todos los accesos") : snapshot?.linkedScope?.name ? `${snapshot.linkedScope.name} · ${c("Shared linked-gate presence", "Presencia compartida de accesos vinculados")}` : c("Recorded presence across this site", "Presencia registrada en este sitio")} icon={Users}>
        {metric("onSiteVisitorRecords", Users)}{metric("onSiteEmployeeRecords", UserCheck)}{metric("onSiteVehicles", Car)}
        <details className="gate-panel-disclosure" data-testid="dashboard-metric-outstanding"><GateDashboardLiveSummary scope={liveScope} row="outstanding" value={snapshot?.outstanding.length}><ClipboardList aria-hidden="true" /><span className="flex-1">{t("changeOver.outstanding")}</span><small>{snapshot?.outstanding.length ?? "—"}</small></GateDashboardLiveSummary><div className="gate-panel-detail"><div className="gate-metric-records">{snapshot?.outstanding.map(row => recordLink(row, "on_site"))}</div>{!snapshot ? <p>{unavailable}</p> : !snapshot.outstanding.length && <p>{t("changeOver.none")}</p>}<Link className="gate-all-shift-notes" href={`${historyBaseHref}&recordType=on_site`}>{c("Open Gate Log", "Abrir registro de acceso")}</Link></div></details>
      </WorkspacePanel>
      </div>
    </>;
  }
  if (!snapshot) return null;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {t("changeOver.asOf")} {new Date(snapshot.generatedAt).toLocaleString()}
      </p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {Object.entries(snapshot.metrics).map(([key, value]) => historyBaseHref ? (
          <a
            href={`${historyBaseHref}&recordType=${metricRecordType[key] ?? "all"}`}
            className="rounded-lg border-2 border-gray-300 p-3 text-inherit transition-colors hover:border-[color:var(--brand-primary)] hover:bg-[color:var(--brand-primary)] hover:text-white"
            key={key}
            data-testid={`dashboard-metric-${key}`}
          >
            <div className="text-2xl font-bold">{value}</div>
            <div className="text-sm">{t(`changeOver.${key}`)}</div>
          </a>
        ) : (
          <div className="rounded-lg border-2 border-[color:var(--brand-primary)] p-3" key={key}>
            <div className="text-2xl font-bold">{value}</div>
            <div className="text-sm">{t(`changeOver.${key}`)}</div>
          </div>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        {t("changeOver.coverage")}
      </p>
      <h3 className="font-bold">{t("changeOver.outstanding")}</h3>
      {snapshot.outstanding.length === 0 ? (
        <p>{t("changeOver.none")}</p>
      ) : (
        <ul className="space-y-2">
          {snapshot.outstanding.map((row) => (
            <li key={row.id} className="rounded border p-2">
              <strong>{row.name || row.id}</strong> · {row.company} ·{" "}
              {row.plate}
              <br />
              <span className="text-sm">
                {row.id} · {new Date(row.checkIn).toLocaleString()}
              </span>
              {row.notes && <p className="whitespace-pre-wrap">{row.notes}</p>}
            </li>
          ))}
        </ul>
      )}
      <h3 className="font-bold">{t("changeOver.exceptions")}</h3>
      {snapshot.exceptions.length === 0 ? (
        <p>{t("changeOver.none")}</p>
      ) : (
        <ul>
          {snapshot.exceptions.map((e) => (
            <li key={`${e.sourceId}:${e.code}`}>{e.text}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function GateChangeOverPage({
  history = false,
}: {
  history?: boolean;
}) {
  const { user } = useAuth();
  const selectionKey = !history && user?.userId
    ? `gate-dashboard-selection:${user.userId}:${user.activeMembershipId ?? ""}:${user.vendorId ?? ""}:${user.partnerId ?? ""}`
    : undefined;
  return <GateChangeOverContent key={selectionKey ?? String(history)} history={history} selectionKey={selectionKey} />;
}

function GateChangeOverContent({ history, selectionKey }: { history: boolean; selectionKey?: string }) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const spanish = i18n?.language?.startsWith("es");
  const helpTitle = history
    ? spanish ? "Buscar notas de turno" : "Find shift notes"
    : spanish ? "Revisar la actividad del acceso" : "Review Gate activity";
  const pageHelp = useCardNextSteps({
    card: history ? "gate-shift-notes" : "gate-dashboard",
    task: "review",
    enabled: Boolean(user?.userId),
    title: helpTitle,
    choices: [{ id: "review", title: helpTitle }],
    steps: history
      ? [spanish ? "Seleccione un sitio y un acceso." : "Choose the site and gate.", spanish ? "Use el intervalo y la búsqueda para encontrar las notas del turno." : "Use the date range and search to find the shift notes."]
      : [spanish ? "Use Sitio | Acceso para elegir qué actividad revisar." : "Use Site | Gate to choose which activity to review.", spanish ? "Abra una fila de Actividad del acceso para ver sus registros." : "Open a Gate activity row to view its records."],
    target: null,
    prompt: "",
  });
  const cache = useQueryClient();
  const operatingContext=useGateOperatingContext();
  const routeSearch = useSearch();
  const linkedNote = history ? new URLSearchParams(routeSearch).get("handoffId") : null;
  const [onDuty, setOnDuty] = useState(false);
  const remembered = useGateSelection(user);
  const [entryParams] = useState(() => new URLSearchParams(window.location.search));
  const linkedLocation = entryParams.has("siteId") || entryParams.has("stationId");
  const locationChosen = useRef(false);
  const prefillFromGps = !history && !linkedLocation && !remembered?.stationId && operatingContext.isSuccess && !operatingContext.operating;
  const [selectedSite, setSelectedSite] = useState(
    () => linkedLocation ? entryParams.get("siteId") ?? "" : remembered?.siteId ?? "",
  );
  const [selectedStation, setSelectedStation] = useState(
    () => linkedLocation ? entryParams.get("stationId") ?? "" : remembered?.stationId ?? "",
  );
  useEffect(() => {
    const params = new URLSearchParams(routeSearch);
    if (!params.has("siteId") && !params.has("stationId")) return;
    locationChosen.current = true;
    setSelectedSite(params.get("siteId") ?? "");
    setSelectedStation(params.get("stationId") ?? "");
  }, [routeSearch]);
  useEffect(()=>{if(remembered){setSelectedSite(remembered.siteId);setSelectedStation(remembered.stationId);}},[remembered]);
  const [notes, setNotes] = useState("");
  const [itemText, setItemText] = useState("");
  const [reason, setReason] = useState("");
  const [recoveryReason, setRecoveryReason] = useState("");
  const [recoveryTarget, setRecoveryTarget] = useState("self");
  const [pendingRecovery, setPendingRecovery] = useState<{ stationId: string; body: { expectedShiftId: string; reason: string; acknowledged: true; targetMembershipId?: number } } | null>(null);
  const [itemNotes, setItemNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [online, setOnline] = useState(navigator.onLine);
  const [search, setSearch] = useState("");
  const [days, setDays] = useState(7);
  const [before, setBefore] = useState("");
  const [gpsPosition,setGpsPosition]=useState<GateLocationObservation|null>(null);
  useEffect(()=>{
    if(history || !navigator.geolocation)return;
    const id=navigator.geolocation.watchPosition(p=>setGpsPosition({latitude:p.coords.latitude,longitude:p.coords.longitude,accuracy:p.coords.accuracy,observedAt:p.timestamp}),()=>setGpsPosition(null),{enableHighAccuracy:true,timeout:15000,maximumAge:10000});
    return ()=>navigator.geolocation.clearWatch(id);
  },[history]);
  const gateScope = [user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId];
  const sites = useQuery({
    queryKey: ["change-over-sites", ...gateScope, history],
    staleTime: 60_000,
    queryFn: () =>
      request<{ sites: { id: number; name: string; supervisor: boolean; latitude?:number|null;longitude?:number|null }[] }>(
        history ? "/sites?mode=history" : "/sites",
      ),
    retry: false,
  });
  const dashboardGateStatus = !history && !embeddedIosGatePage;
  const gpsGates = useQuery({
    queryKey: ["gate-site-gate-options", ...gateScope, false, ...(dashboardGateStatus ? ["include-inactive"] : [])],
    queryFn: () => request<{ gates: { id: string; siteId: number; name: string; active?: boolean; operational?: boolean; latitude?: number | null; longitude?: number | null; geofenceRadiusM?: number | null }[] }>(dashboardGateStatus ? "/map?includeInactive=true" : "/map"),
    enabled: !history,
    retry: false,
  });
  const sanRomanSiteId = sites.data?.sites.find(site => /^(?:Warwick\s+)?San Roman Completions$/i.test(site.name.trim()))?.id;
  const sanRomanInactiveGates = useQuery({
    queryKey: ["gate-dashboard-san-roman-stations", ...gateScope, sanRomanSiteId],
    enabled: !history && !dashboardGateStatus && sanRomanSiteId !== undefined,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async () => {
      const siteId = sanRomanSiteId!;
      const { stations } = await request<{ stations: { id: string; name: string; active: boolean }[] }>(`/stations?siteId=${siteId}&mode=history`);
      return stations.filter(station => station.active === false).map(station => ({ ...station, siteId, disabled: true }));
    },
  });
  useEffect(() => {
    if (!prefillFromGps || locationChosen.current || !gpsPosition || !sites.data || !gpsGates.data?.gates) return;
    locationChosen.current = true;
    const allowedSites = new Set(sites.data.sites.map(site => site.id));
    const suggested=suggestGateFromGps(gpsGates.data.gates.filter(gate=>gate.operational !== false && allowedSites.has(gate.siteId)),gpsPosition);
    if(suggested){setSelectedSite(String(suggested.siteId));setSelectedStation(suggested.id);}

  }, [prefillFromGps, gpsPosition, sites.data, gpsGates.data]);
  const allowedSite = sites.data?.sites.some(site => String(site.id) === selectedSite);
  const siteId = history ? selectedSite || String(sites.data?.sites[0]?.id ?? "") : allowedSite ? selectedSite : "";
  const stations = useQuery({
    queryKey: ["change-over-stations", ...gateScope, siteId, history],
    staleTime: 60_000,
    queryFn: () =>
      request<{ stations: { id: string; name: string;latitude?:number|null;longitude?:number|null;geofenceRadiusM?:number|null }[] }>(
        `/stations?siteId=${siteId}${history ? "&mode=history" : ""}`,
      ),
    enabled: Boolean(siteId),
    retry: false,
  });
  const allowedStation = allowedSite && stations.data?.stations.some(station => station.id === selectedStation);
  const stationId = history ? selectedStation || stations.data?.stations[0]?.id || "" : allowedStation ? selectedStation : "";
  useEffect(()=>{if(!history && selectedSite && selectedStation && siteId && stationId && !sites.isLoading && !stations.isLoading) saveGateSelection(user,Number(siteId),stationId);},[history,siteId,stationId,sites.isLoading,stations.isLoading,user?.userId,user?.activeMembershipId]);
  const dashboardScope = user?.userId ? JSON.stringify([...gateScope, user.role, user.vendorRole]) : undefined;
  const trafficScope = dashboardScope && stationId ? `${dashboardScope}:${stationId}` : undefined;
  const gpsSite=sites.data?.sites.find(s=>String(s.id)===siteId),gpsGate=stations.data?.stations.find(s=>s.id===stationId);
  const latitude=gpsGate?.latitude??gpsSite?.latitude,longitude=gpsGate?.longitude??gpsSite?.longitude;
  const gpsFence=evaluateGpsFence({gps:gpsPosition?"locked":"unavailable",origin:gpsPosition,site:latitude!=null&&longitude!=null?{latitude,longitude,siteRadiusMeters:gpsGate?.geofenceRadiusM??500}:null});
  const gpsStatus=gpsFence.milesToSite==null?"unavailable":gpsFence.insideFence?"verified":"mismatch";
  const gpsLabel=t(gpsStatus==="verified"?"gatekeeper.gpsAtSelectedLocation":gpsStatus==="mismatch"?"gatekeeper.gpsOutsideGeofence":"gatekeeper.gpsUnavailable");
  const state = useQuery({
    queryKey: ["change-over-state", ...gateScope, stationId],
    queryFn: () => request<ChangeOverState>(`/${stationId}/state`),
    enabled: Boolean(stationId) && !history,
    retry: false,
    refetchInterval: 5000,
    networkMode: "always",
  });
  const allActivityGateIds = [...new Map((gpsGates.data?.gates ?? []).filter(gate => gate.operational !== false && sites.data?.sites.some(site => site.id === gate.siteId)).map(gate => [gate.siteId, gate.id])).values()];
  const allActivity = useQuery({
    queryKey: ["all-gate-dashboard-activity", ...gateScope, allActivityGateIds],
    queryFn: () => Promise.all(allActivityGateIds.map(id => request<ChangeOverState>(`/${id}/state`))),
    enabled: !history && !siteId && allActivityGateIds.length > 0,
    retry: false, refetchInterval: 30000,
  });
  const allSnapshot = aggregateGateSnapshots(allActivity.data ?? []);
  useEffect(() => {
    if (history || !trafficScope || typeof EventSource === "undefined") return;
    const source = new EventSource(`${import.meta.env.BASE_URL.replace(/\/$/, "")}/api/visits/events`, { withCredentials: true });
    const refresh = () => {
      void cache.invalidateQueries({ queryKey: ["change-over-state"], refetchType: "active" }, { cancelRefetch: false });
    };
    source.onopen = refresh;
    source.addEventListener("visit.checked_in", refresh);
    source.addEventListener("visit.checked_out", refresh);
    return () => source.close();
  }, [cache, history, trafficScope]);
  const log = useQuery({
    queryKey: ["shift-notes", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId, stationId, search, days, before, linkedNote],
    queryFn: () =>
      request<ShiftNotesResponse>(
        `/${stationId}/notes?${new URLSearchParams(linkedNote ? { handoffId: linkedNote } : { days: String(days), search, ...(before ? { before } : {}) })}`,
      ),
    enabled: Boolean(stationId) && history,
    retry: false,
    throwOnError: false,
    networkMode: "always",
  });
  const current = state.data;
  useEffect(()=>{
    if(history)return;
    const refresh=(event:Event)=>{const detail=(event as CustomEvent<{name?:string}>).detail;if(detail?.name==="manage_gate_shift")void cache.invalidateQueries({queryKey:["change-over-state"]});};
    window.addEventListener("askv:data-changed",refresh);return()=>window.removeEventListener("askv:data-changed",refresh);
  },[history,cache]);
  const replacements = useQuery({
    queryKey: ["gate-recovery-operators", user?.userId, user?.activeMembershipId, stationId],
    queryFn: () => request<{ operators: { userId: number; membershipId: number; name: string; companyName: string }[] }>(`/${stationId}/recovery-operators`),
    enabled: Boolean(!history && current?.supervisor && current.shift && current.shift.operator_id !== user?.userId),
    retry: false,
  });
  const prep = current?.preparation;
  const revision = current?.snapshot?.revision ?? "";
  const ownShift = current?.shift?.operator_id === user?.userId;
  useEffect(() => {
    setPendingWatch(false);
    setAssumeOpen(false);
    setNotes("");
    setItemText("");
    setItemNotes({});
    setReason("");
    setRecoveryReason("");
    setRecoveryTarget("self");
    setPendingRecovery(null);
    setError("");
    setBefore("");
  }, [stationId, user?.userId]);
  useEffect(() => {
    setNotes(prep?.notes ?? "");
  }, [prep?.id, current?.shift?.id]);
  useEffect(() => {
    const update = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine)
        void cache.invalidateQueries({ queryKey: ["change-over-state"] });
    };
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, [cache]);
  const act = async (work: () => Promise<void>) => {
    if (!online || busy) return;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(
        e instanceof Error
          ? "code" in e && typeof e.code === "string"
            ? t(`errors.${e.code}`, { defaultValue: e.message })
            : e.message
          : t("changeOver.failed"),
      );
    } finally {
      setBusy(false);
    }
  };
  const mutate = async (path: string, body: unknown) => {
    await request(`/${stationId}/${path}`, body);
    await state.refetch();
  };
  const [pendingWatch, setPendingWatch] = useState(false);
  const [assumeOpen, setAssumeOpen] = useState(false);
  const watchSaved = async () => {
    setPendingWatch(false);
    await cache.invalidateQueries({ queryKey: ["gate-watch-own-duty"] });
    await cache.invalidateQueries({ queryKey: ["gate-watch-timeline"] });
    await cache.invalidateQueries({ queryKey: ["gate-active-watches"] });
    await state.refetch();
  };
  const recoverAbandonedWatch = async () => {
    if ((!current?.shift && !pendingRecovery) || pendingWatch) return;
    const command = pendingRecovery ?? { stationId, body: {
      expectedShiftId: current!.shift!.id, reason: recoveryReason.trim(), acknowledged: true as const,
      ...(recoveryTarget !== "self" ? { targetMembershipId: Number(recoveryTarget) } : {}),
    } };
    setPendingRecovery(command);
    try { await request(`/${command.stationId}/recover`, command.body); }
    catch (error) {
      const status = (error as { status?: number }).status;
      if (status && status >= 400 && status < 500) { setPendingRecovery(null); void state.refetch(); }
      throw error;
    }
    setPendingRecovery(null);
    setRecoveryReason("");
    setRecoveryTarget("self");
    await watchSaved();
    await cache.invalidateQueries({ queryKey: ["work-hub-workforce"] });
  };
  const releaseWatch=async()=>{
    if(!current?.shift||!ownShift)return;
    await request(`/${stationId}/watch/release`,{expectedShiftId:current.shift.id,notes});
    await watchSaved();
  };
  const openWatch=()=>setAssumeOpen(true);
  const loading =
    sites.isLoading ||
    stations.isLoading ||
    (history ? log.isLoading : state.isLoading);
  const loadError =
    sites.error || stations.error || (history ? log.error : state.error);
  useEffect(() => {
    if (history) return;
    const onNativeSelection = (event: Event) => {
      const detail = (event as CustomEvent<{ siteId?: number; stationId?: string }>).detail;
      if (!detail || !Number.isInteger(detail.siteId) || detail.siteId! < 0 || typeof detail.stationId !== "string") return;
      locationChosen.current = true;
      setSelectedSite(detail.siteId ? String(detail.siteId) : "");
      setSelectedStation(detail.stationId);
      saveGateSelection(user, Number(detail.siteId), detail.stationId);
    };
    window.addEventListener("gate-native-workday-selection", onNativeSelection);
    return () => window.removeEventListener("gate-native-workday-selection", onNativeSelection);
  }, [history, user?.userId, user?.activeMembershipId]);
  const locationSelectors = !history ? <GateSiteGateSelect stationOnly={embeddedIosGatePage} formatOptionLabel={gateDashboardSelectorLabel}
    showGateStatus={dashboardGateStatus}
    gateOptions={dashboardGateStatus ? gpsGates.data?.gates ?? [] : undefined}
    additionalGateOptions={sanRomanInactiveGates.data}
    sites={sites.data?.sites ?? []} siteId={Number(siteId)} gate={gpsGate} allOptionLabel={i18n.language.startsWith("es") ? "Todos los accesos" : "All gates"}
    onChange={(nextSite, nextGate) => {
      locationChosen.current = true;
      const siteId = nextSite ? String(nextSite) : "";
      setSelectedSite(siteId);
      setSelectedStation(nextGate);
      saveGateSelection(user,nextSite,nextGate);
      if (entryParams.get("gateDashboardEmbed") === "1" && window.parent !== window && location.origin === "http://localhost:5173") {
        window.parent.postMessage({ type: "gate-dashboard-selection", siteId, stationId: nextGate }, iosPreviewParentOrigin());
      }
    }}
    gpsStatus={gpsStatus} gpsLabel={gpsLabel}
  /> : (
    <div className={history ? "flex flex-wrap gap-3" : "gate-dashboard-location-selectors"}>
      <label className="min-w-36 space-y-1 text-sm font-medium">
        {t("changeOver.site")}
        <GateDropdown
          aria-label={t("changeOver.site")}
          className={history ? "min-w-36" : "gate-dashboard-location-select"}
          value={siteId}
          onValueChange={value => {
            setSelectedSite(value);
            setSelectedStation("");
          }}
          options={[{ value: "", label: t("changeOver.choose") }, ...(sites.data?.sites ?? []).map(site => ({ value: String(site.id), label: site.name }))]}
        />
      </label>
      <label className="min-w-36 space-y-1 text-sm font-medium">
        {t("changeOver.gate")}
        <GateGpsSelector status={gpsStatus} label={gpsLabel}>
        <GateDropdown
          aria-label={t("changeOver.gate")}
          className={history ? "min-w-36" : "gate-dashboard-location-select"}
          value={stationId}
          onValueChange={setSelectedStation}
          options={[{ value: "", label: t("changeOver.choose") }, ...(stations.data?.stations ?? []).map(station => ({ value: station.id, label: station.name }))]}
        />
        </GateGpsSelector>
      </label>
    </div>
  );
  return (
    <div className={history ? `${FIELD_OPS_PAGE_CLASS} space-y-5` : "gate-dashboard w-full space-y-3"} data-guidance-scope={pageHelp.scopeId}>
      <div id={history ? linkedNote ? "gate-shift-notes-page-header-native-slot" : undefined : "gate-dashboard-header-native-slot"} data-fallback-href={history && linkedNote ? `/gate/change-over?${new URLSearchParams({ siteId, stationId })}` : undefined} data-title={!history ? new URLSearchParams(window.location.search).get("gateDashboardEmbed") === "1" ? t("changeOver.gateDashboardTitle", { defaultValue: "Gate Dashboard" }) : t("changeOver.title") : undefined} className={history ? "flex items-center gap-3" : "flex flex-wrap items-center gap-x-3 gap-y-1"}>
        {history
          ? <ContentPaneBackLink href="/gate/change-over" ariaLabel={t("common.back")} testId="button-back" />
          : <ContentPaneBackLink href="/work-hub" ariaLabel={t("common.back")} testId="button-back" className="h-11" />}
        {history && <ClipboardList aria-hidden="true" data-testid="shift-notes-header-icon" className="h-5 w-5 shrink-0 text-[var(--brand-primary)]" />}
        {!history && <LayoutDashboard aria-hidden="true" data-testid="gate-dashboard-header-icon" className="h-5 w-5 shrink-0 text-[var(--brand-primary)]" />}
        <div className={history ? undefined : "min-w-0 flex-1"}>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {!history && new URLSearchParams(window.location.search).get("gateDashboardEmbed") === "1" ? t("changeOver.gateDashboardTitle", { defaultValue: "Gate Dashboard" }) : t(history ? "changeOver.shiftNotes" : "changeOver.title")}
          </h1>
          {history && <p className="mt-1 text-sm text-muted-foreground">{t(linkedNote ? "changeOver.selectedNoteIntro" : "changeOver.historyIntro")}</p>}
        </div>
        {!history && <GateIncidentReport siteId={siteId} stationId={stationId} sites={sites.data?.sites ?? []}
          gates={dashboardGateStatus ? [...new Map([...(gpsGates.data?.gates ?? []),
            ...(gpsGate ? [{ ...gpsGate, siteId: Number(siteId) }] : [])].map(gate => [gate.id, gate])).values()] : undefined}
          onSubmitted={dashboardGateStatus ? () => void cache.invalidateQueries({ queryKey: ["gate-dashboard-incident-status", ...gateScope] }) : undefined} />}
      </div>
      {!history && stationId && <GateAssumeWatchFlyout stationId={stationId} open={assumeOpen} onOpenChange={setAssumeOpen} onSaved={watchSaved} onPendingChange={setPendingWatch} />}
      {!history && <div id="gate-workday-native-slot" data-site-id={siteId} data-station-id={stationId} data-gate-name={gpsGate?.name ?? ""}><WorkdayControls showSelectors={embeddedIosGatePage} watchControl={locationSelectors} onShiftChange={setOnDuty} /></div>}
      {history && <div
        className={history
          ? linkedNote ? "space-y-5" : `min-h-[24rem] space-y-5 p-5 ${CARD_SURFACE_CLASS}`
          : "space-y-5"}
        data-testid={history && !linkedNote ? "shift-notes-main-card" : undefined}
      >
      {history && !linkedNote && locationSelectors}
      {!online && <p role="status" data-gate-dashboard-status-native-slot={!history ? "offline" : undefined} data-gate-linked-status-native-slot={history && linkedNote ? "offline" : undefined}>{t("changeOver.offline")}</p>}
      {loading && <p role="status" data-gate-dashboard-status-native-slot={!history ? "loading" : undefined} data-gate-linked-status-native-slot={history && linkedNote ? "loading" : undefined}>{t("changeOver.loading")}</p>}
      {(error || loadError) && (
        <p role="alert" className="text-destructive" data-gate-dashboard-status-native-slot={!history ? "error" : undefined} data-gate-linked-status-native-slot={history && linkedNote ? "error" : undefined} data-native-message={!history || linkedNote ? String(error || (loadError as Error).message) : undefined}>
          {error || (loadError as Error).message}
          {loadError && <button type="button" className="ml-2 underline" onClick={() => {
            if (sites.isError) void sites.refetch();
            else if (stations.isError) void stations.refetch();
            else if (history) void log.refetch();
            else void state.refetch();
          }}>{t("common.retry", { defaultValue: "Retry" })}</button>}
        </p>
      )}
      {!loading && sites.data?.sites.length === 0 && (
        <p data-gate-dashboard-status-native-slot={!history ? "no-sites" : undefined} data-gate-linked-status-native-slot={history && linkedNote ? "no-sites" : undefined}>{t("changeOver.noSites")}</p>
      )}
      {history ? (
        <>
          {!linkedNote && <GateReportToolbar dropdown
            reportKind="shift_notes"
            filters={siteId ? {
              siteId: Number(siteId),
              ...(stationId ? { stationId } : {}),
              range: (days === 365 ? "1y" : `${days}d`) as GateReportRange,
              recordType: "all",
              ...(search.trim() ? { search: search.trim() } : {}),
            } : null}
            disabled={log.isLoading}
          />}
          {linkedNote && <Link id="gate-all-shift-notes-native-slot" className="text-sm underline" href={`/gate/shift-notes?${new URLSearchParams({ siteId, stationId })}`}>{t("changeOver.allShiftNotes")}</Link>}
          {!linkedNote && <div className="flex flex-wrap gap-3">
            <BrandedInput
              aria-label={t("changeOver.search")}
              placeholder={t("changeOver.search")}
              className="min-w-56"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setBefore("");
              }}
            />
            <GateDropdown
              aria-label={t("changeOver.range")}
              className="min-w-36"
              value={String(days)}
              onValueChange={value => {
                setDays(Number(value));
                setBefore("");
              }}
              options={[7, 30, 90, 365].map(days => ({ value: String(days), label: days + " " + t("changeOver.days") }))}
            />
          </div>}
          {log.data?.rows.length === 0 && <p data-gate-linked-status-native-slot={linkedNote ? "no-notes" : undefined}>{t("changeOver.noNotes")}</p>}
          <div className="gate-notes-records">
          {log.data?.rows.map((row) => (
            <ViewedShiftNote key={row.id} stationId={stationId} note={row}>
            <div data-shift-note-native-slot data-note-id={row.id} data-note={JSON.stringify(row)}>
            <WorkspacePanel title={new Date(row.filed_at ?? row.created_at ?? row.acknowledged_at).toLocaleString()} subtitle={`${row.outgoing_name} → ${row.incoming_name}`} icon={ClipboardList}>
              <div className="gate-panel-body">
                <GateShiftNoteContent note={row} />
              </div>
            </WorkspacePanel>
            </div>
            </ViewedShiftNote>
          ))}
          </div>
          {log.data?.nextBefore && (
            <BrandPillButton onClick={() => setBefore(log.data!.nextBefore!)}>
              {t("changeOver.older")}
            </BrandPillButton>
          )}
          {!!log.data?.actions.length && (
            <div id="gate-shift-audit-native-slot" data-actions={JSON.stringify(log.data.actions)}>
            <Card>
              <CardContent className="space-y-2 p-5">
                <CardHeading as="h2" className="font-bold">{t("changeOver.audit")}</CardHeading>
                {log.data.actions.map((a) => (
                  <p key={a.id} className="gate-audit-row">
                    {new Date(a.created_at).toLocaleString()} · {a.actor_name} ·{" "}
                    {a.kind}: {a.text}
                  </p>
                ))}
              </CardContent>
            </Card>
            </div>
          )}
        </>
      ) : null}
      </div>}
      {!history && !siteId && (!selectedSite || (sites.isSuccess && !sites.data.sites.some(site => String(site.id) === selectedSite))) && <div className="gate-dashboard-panels" data-testid="all-gates-dashboard">
        <div id="gate-tasks-native-slot"><DashboardTasks liveScope={`${user?.userId}:all-gates`} /></div>
        <ShiftSnapshotView allGates snapshot={allSnapshot} liveScope={`${user?.userId}:all-gates`} historyBaseHref="/gate/history?range=24h" activityWindow={allActivity.data?.some(state => state.shift) ? undefined : "24h"} />
      </div>}
      {!history && !current && (Boolean(siteId) || (Boolean(selectedSite) && (sites.isPending || sites.isError))) && (
        <div className="gate-dashboard-panels" data-testid="gate-dashboard-loading-cards">
          <div id="gate-watch-native-slot" data-station-id={stationId} data-phase={loadError ? "error" : "pending"}>
            <GateWatchSummary stationId={stationId} liveScope={dashboardScope} />
          </div>
          <div id="gate-tasks-native-slot"><DashboardTasks liveScope={dashboardScope} /></div>
          <ShiftSnapshotView snapshot={null} liveScope={trafficScope} activityWindow="24h" historyBaseHref={`/gate/history?${new URLSearchParams({ siteId, stationId, range: "24h" })}`} />
          <div id="gate-handoff-native-slot" data-station-id={stationId} data-phase={loadError ? "error" : "pending"}>
            <WorkspacePanel title={i18n.language.startsWith("es") ? "Relevo del turno" : "Shift handoff"} subtitle={i18n.language.startsWith("es") ? "Deja un informe claro para el próximo operador." : "Leave the next operator a clear watch brief."} icon={ClipboardList}>
              <p role="status" className="gate-panel-body text-sm text-muted-foreground">{loadError ? i18n.language.startsWith("es") ? "No se pudieron cargar los detalles del relevo." : "Handoff details could not be loaded." : i18n.language.startsWith("es") ? "Cargando detalles del relevo…" : "Loading handoff details…"}</p>
            </WorkspacePanel>
          </div>
        </div>
      )}
      {!history && current && (
          <div className="gate-dashboard-panels">
            <div id="gate-watch-native-slot" data-station-id={stationId} data-phase="ready" data-current={JSON.stringify(current)}>
              <GateWatchSummary stationId={stationId} current={current} onAssume={openWatch} onHandoff={()=>void act(releaseWatch)} assumeDisabled={busy || !online || Boolean(pendingWatch) || state.isError} liveScope={dashboardScope} />
            </div>
            <div id="gate-tasks-native-slot"><DashboardTasks liveScope={dashboardScope} /></div>
            <ShiftSnapshotView snapshot={current.snapshot} liveScope={trafficScope} activityWindow={current.shift ? undefined : "24h"} historyBaseHref={`/gate/history?${new URLSearchParams({ siteId, stationId, range: current.shift ? "current_shift" : "24h" })}`} />
            <div id="gate-handoff-native-slot" data-station-id={stationId} data-phase="ready" data-current={JSON.stringify(current)} data-gatekeeper-on-duty={onDuty && (user?.vendorRole === "gatekeeper" || user?.vendorRole === "gate_supervisor" || Boolean(user?.managedSubcontractor?.siteGrants.some(grant=>grant.siteId===Number(siteId)))) ? "1" : "0"} data-online={online ? "1" : "0"} data-read-error={state.isError ? "1" : "0"} data-pending-watch={pendingWatch ? "1" : "0"}>
            <GateHandoffDesk key={`${user?.userId}:${stationId}:${current.shift?.id ?? "none"}`} stationId={stationId} current={current} ownWatch={ownShift} gatekeeperOnDuty={onDuty && (user?.vendorRole === "gatekeeper" || user?.vendorRole === "gate_supervisor" || Boolean(user?.managedSubcontractor?.siteGrants.some(grant=>grant.siteId===Number(siteId))))} busy={busy} online={online} readError={state.isError}
              notes={notes} onNotesChange={setNotes} itemText={itemText} onItemTextChange={setItemText}
              itemNotes={itemNotes} onItemNoteChange={(id, text) => setItemNotes(value => ({ ...value, [id]: text }))}
              onItemAction={(itemId, kind) => void act(async () => {
                await mutate("items", { itemId, kind, text: itemNotes[itemId]?.trim() ?? "" });
                setItemNotes(value => ({ ...value, [itemId]: "" }));
              })}
              onAddItem={() => void act(async () => {
                await mutate("items", { itemId: crypto.randomUUID(), kind: "open", text: itemText });
                setItemText("");
              })}
              onSave={() => void act(() => mutate("prepare", { notes }))}
              onEditSave={async text=>{await mutate("prepare",{notes:text});await cache.invalidateQueries({queryKey:["gate-watch-timeline"]});}}
              onSignHandoff={async input=>{await request(`/${stationId}/handoff/sign`,input);void cache.invalidateQueries({queryKey:["account-next-steps"]});await state.refetch({throwOnError:true});}}
              onAddNote={async input=>{await request(`/${stationId}/notes/add`,input);await state.refetch({throwOnError:true});await cache.invalidateQueries({queryKey:["gate-watch-timeline"]});}}
              onAssumeReviewed={openWatch}
              pendingWatch={Boolean(pendingWatch)} onRecoverWatch={openWatch}
              reason={reason} onReasonChange={setReason} onWithdraw={() => void act(() => mutate("cancel", { reason }))}
            />
            </div>
            {current.supervisor && current.shift && !ownShift && (
              <div id="gate-supervisor-native-slot" data-station-id={stationId} data-current={JSON.stringify(current)}>
              <WorkspacePanel title={t("changeOver.supervisor")} subtitle={t("changeOver.gate")} icon={Shield}>
                <div className="gate-panel-body space-y-3">
                  {current.shift && !ownShift && (
                    <>
                      <p>{t("changeOver.recoverExplanation")}</p>
                      <BrandedInput
                        aria-label={t("changeOver.reason")}
                        placeholder={t("changeOver.reason")}
                        maxLength={2000}
                        value={recoveryReason}
                        disabled={busy || Boolean(pendingRecovery)}
                        onChange={(e) => setRecoveryReason(e.target.value)}
                      />
                      <label className="block space-y-1">
                        <span>{t("changeOver.recoveryReplacement")}</span>
                        <GateDropdown aria-label={t("changeOver.recoveryReplacement")} value={recoveryTarget}
                          disabled={busy || Boolean(pendingRecovery)} onValueChange={setRecoveryTarget}
                          options={[{ value: "self", label: t("changeOver.recoverySelf") }, ...(replacements.data?.operators ?? [])
                            .filter(operator => operator.userId !== current.shift!.operator_id && operator.userId !== user?.userId)
                            .map(operator => ({ value: String(operator.membershipId), label: operator.name + " · " + operator.companyName }))]}
                        />
                      </label>
                      {replacements.isError && <p role="status">{t("changeOver.recoveryRosterUnavailable")}</p>}
                      <p>{t("changeOver.recoveryEffect")}</p>
                      {pendingRecovery && <p role="status">{t("changeOver.recoveryUnconfirmed")}</p>}
                      <BrandPillButton
                        disabled={busy || !online || Boolean(pendingWatch) || (!pendingRecovery && (!recoveryReason.trim() || state.isError))}
                        onClick={() => void act(recoverAbandonedWatch)}>
                        {t(pendingRecovery ? "changeOver.recoveryRetry" : "changeOver.recover")}
                      </BrandPillButton>
                    </>
                  )}
                </div>
              </WorkspacePanel>
              </div>
            )}
            {stationId && user?.role === "vendor" && user.availableMemberships.some(membership => membership.id === user.activeMembershipId && membership.role === "admin") && (
              <div id="gate-admin-native-slot" data-station-id={stationId} data-native-replaceable="1" data-native-admin="1" data-native-gatego-demo={user.vendorId === 1115 ? "1" : "0"}>
                <WorkspacePanel title={t("changeOver.administrator", { defaultValue: "Administrator Controls" })} subtitle="" icon={Shield}>
                  <GateDailyBillingPanel scopeKey={`${user.userId}:${user.activeMembershipId}`} dashboardPostId={stationId} showGateGoDemo={user.vendorId === 1115} />
                </WorkspacePanel>
              </div>
            )}
          </div>
      )}
    </div>
  );
}
export function GateShiftNotesPage() {
  const search = useSearch();
  return new URLSearchParams(search).has("handoffId") ? <GateChangeOverPage history /> : <GateShiftNotesList />;
}
