import { siteSecurityCardHeader } from "./gate-dashboard-density";
import * as Crypto from "expo-crypto";
import { Feather } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { onSiteDwell } from "@workspace/gate-booth";
import type { GateArrivalsResponse } from "@workspace/api-zod";
import AskVPttButton from "@/components/AskVPttButton";
import SphereBackButton from "@/components/SphereBackButton";
import GateSiteGateSelect from "@/components/GateSiteGateSelect";
import GateSiteGateCard from "./GateSiteGateCard";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { AskVScrollTarget, AskVSection, AskVSurfaceProvider, type AskVSurfaceControl, type AskVSurfaceSection } from "@/lib/askv-page-surface";
import { changeOverRequest } from "@/lib/change-over-api";
import { gateArrivalsApi } from "@/lib/gate-arrivals-api";
import { gateHistoryStationsOptions, useGateDirectory } from "@/lib/gate-directory";
import { gateDurationHHMM, gateRecordFlags, gateRecordLocation, isGateEntryCleared, type GateGpsEvidence } from "@/lib/gate-record-flags";
import { nativeGateSelectionKey, useGateSelection } from "@/lib/gate-selection";
import { formatGateSelectorLabel } from "@/lib/gate-selector-label";
import { pageBack } from "@/lib/page-back";
import { SCREEN_TOP_GAP } from "@/lib/screen-insets";
import { iosPageLayout } from "@/lib/ios-page-layout";
import { formatPlateForDisplay } from "@/lib/plate-display";
import GateLogArrivalDetailsNative from "./GateLogArrivalDetailsNative";
import GateLogArrivalNative, { type GateLogArrival } from "./GateLogArrivalNative";
import GateLogExportNative, { type GateLogExportFilters } from "./GateLogExportNative";
import GateLogFilterNative, { type GateLogView } from "./GateLogFilterNative";
import GateLogPagesNative from "./GateLogPagesNative";
import GateLogQueryNative from "./GateLogQueryNative";
import GateLogRecordDetailsNative from "./GateLogRecordDetailsNative";
import GateLogRecordNative, { type GateLogRecord } from "./GateLogRecordNative";
import { thinDarkScrollbar } from "./GateMapToolbar";
import GatePageNextSteps, { type GatePageWorkflow } from "./GatePageNextSteps";

type HistoryRow = {
  id: string; name?: string | null; company?: string | null; vehiclePlate?: string | null; plateState?: string | null;
  checkInTime?: string | null; checkOutTime?: string | null; admissionStatus?: string | null; reconciliationState?: string | null;
  expectedMinutes?: number | null; entryClearanceAt?: string | null; reconciliationFacts?: Record<string, { value: string; source: string }> | null;
  checkInGpsEvidence?: GateGpsEvidence | null; checkOutGpsEvidence?: GateGpsEvidence | null; conflictReason?: string | null;
};
const PARAM_KEYS = ["siteId", "siteLocationId", "stationId", "range", "recordType", "from", "to", "page", "search", "recordId", "view"] as const;
type Params = Partial<Record<(typeof PARAM_KEYS)[number], string>>;
type LogState = { siteId: string; stationId: string; range: string; from: string; to: string; recordType: string; search: string; view: GateLogView; focusedRecordId: string | null; recordId: string | null; page: number };

const RANGE_OPTIONS: [string, string][] = [
  ["current_shift", "Current shift"], ["previous_shift", "Previous shift"], ["24h", "Last 24 hours"],
  ["7d", "7 days"], ["14d", "14 days"], ["30d", "30 days"], ["90d", "90 days"], ["1y", "1 year"],
];
const TYPE_OPTIONS: [string, string][] = [
  ["all", "All records"], ["check_ins", "Check-ins"], ["check_outs", "Check-outs"],
  ["visitors_on_site", "Visitors on site"], ["employees_on_site", "Employees on site"],
  ["vehicles_on_site", "Vehicles on site"], ["pending", "Pending admission"], ["needs_review", "Needs review"],
  ["flagged", "Flagged records"], ["on_site", "On site"],
];
const VIEWS: [GateLogView, string][] = [["on_site", "Checked In"], ["departures", "Checked Out"], ["all", "All"]];
const PAGE_SIZE = 25;
const viewFor = (type: string): GateLogView => ["on_site", "visitors_on_site", "employees_on_site", "vehicles_on_site"].includes(type) ? "on_site" : type === "check_outs" ? "departures" : "all";
const requestedPage = (page?: string) => Math.max(0, Math.min(999, Math.floor(Number(page) || 1) - 1));
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const canonical = (params: Params) => PARAM_KEYS.map(key => `${key}=${params[key] ?? ""}`).join("&");
const filterKey = (state: LogState) => [state.siteId, state.stationId, state.range, state.recordType, state.view, state.search, state.from, state.to].join("|");

function stateFromParams(params: Params, current: { siteId: string; stationId: string } | null): LogState {
  const recordType = params.recordType || "all";
  const linkedSite = params.siteId ?? params.siteLocationId;
  return {
    siteId: linkedSite ?? current?.siteId ?? "",
    stationId: params.stationId ?? (linkedSite ? "" : current?.stationId ?? ""),
    range: params.range || "current_shift", from: params.from ?? "", to: params.to ?? "",
    recordType, search: params.search ?? "", view: viewFor(recordType),
    focusedRecordId: params.view === "record" ? params.recordId ?? null : null,
    recordId: params.view === "record" ? null : params.recordId ?? null,
    page: requestedPage(params.page),
  };
}


function GateLogResults({ scrollable, children }: { scrollable: boolean; children: React.ReactNode }) {
  return scrollable ? <ScrollView testID="gate-site-log-scroll" accessibilityLabel="Gate traffic records" nestedScrollEnabled indicatorStyle="black" style={[{ flex: 1, minHeight: 0 }, thinDarkScrollbar]} contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
    : <View accessibilityLabel="Gate traffic records" style={{ gap: 12 }}>{children}</View>;
}

/** The Gate Log as a native screen: the same records, filters, export and checkout correction as the website. */
export default function GateLogScreen({ embedded = false, onClose, switcher, fullscreen, onToggleFullscreen, minHeight, masterSelection }: { embedded?: boolean; onClose?: () => void; switcher?: React.ReactNode; fullscreen?: boolean; onToggleFullscreen?: () => void; minHeight?: number; masterSelection?: { siteId: number; stationId: string } } = {}) {
  const colors = useColors(), { t, i18n } = useTranslation(), es = !!i18n.language?.startsWith("es");
  const c = (en: string, spanish: string) => (es ? spanish : en);
  const { user, activeMembershipId } = useAuth(), cache = useQueryClient();
  const remembered = useGateSelection(user, activeMembershipId);
  const rawParams = useLocalSearchParams<Record<string, string | string[]>>();
  const params: Params = Object.fromEntries(PARAM_KEYS.map(key => [key, first(rawParams[key])]).filter(([, value]) => value !== undefined));

  const [state, setState] = useState<LogState>(() => stateFromParams(params, remembered.selection ? { siteId: remembered.selection.siteId ? String(remembered.selection.siteId) : "", stationId: remembered.selection.stationId } : null));
  const patch = (next: Partial<LogState>) => setState(current => ({ ...current, ...next }));
  const [runId, setRunId] = useState<string | null>(null);
  const [checkingOut, setCheckingOut] = useState<string | null>(null), [checkoutError, setCheckoutError] = useState("");
  const [logExpanded, setLogExpanded] = useState(false);
  const checkoutLock = useRef(false), checkoutKeys = useRef(new Map<string, string>());
  const scrollRef = useRef<ScrollView>(null);

  // Opening the page from a link pins that gate; otherwise the gate chosen elsewhere in the app is followed.
  const linkPending = useRef(Boolean(params.siteId || params.siteLocationId || params.stationId));
  const selection = remembered.selection;
  useEffect(() => {
    if (!masterSelection && selection && !linkPending.current) patch({ siteId: selection.siteId ? String(selection.siteId) : "", stationId: selection.stationId });
  }, [selection?.siteId, selection?.stationId]);

  const { sites, gates: allGates } = useGateDirectory();
  const allSiteIds = sites.data?.sites.map(site => site.id) ?? [];
  const scope = nativeGateSelectionKey(user, activeMembershipId);
  const stations = useQuery({ ...gateHistoryStationsOptions(scope, Number(state.siteId)), enabled: Boolean(scope && state.siteId) });
  const siteId = masterSelection ? String(masterSelection.siteId || "") : state.siteId;
  const stationId = masterSelection ? masterSelection.stationId : state.stationId || (siteId ? stations.data?.stations[0]?.id : "") || "";
  useEffect(() => {
    if (!masterSelection && linkPending.current && sites.data && stations.data?.stations.some(gate => gate.id === stationId)) { linkPending.current = false; remembered.save(Number(siteId), stationId); }
  }, [sites.data, stations.data, siteId, stationId]);

  const { range, from, to, recordType, search, view, focusedRecordId, recordId } = state;
  const [querySearch,setQuerySearch]=useState(search);
  useEffect(()=>{const timer=setTimeout(()=>setQuerySearch(search),200);return()=>clearTimeout(timer);},[search]);
  const searchPending=search!==querySearch;
  const customWindow = range === "custom" && Boolean(from && to);
  const filters: GateLogExportFilters | null = (!masterSelection || Boolean(siteId && stationId)) && (siteId || allSiteIds.length) ? {
    siteId: Number(siteId) || allSiteIds[0]!, ...(!siteId ? { siteIds: allSiteIds } : {}),
    ...(stationId ? { stationId } : {}), range, recordType,
    ...(customWindow ? { from, to } : {}),
    ...(querySearch.trim() ? { search: querySearch.trim() } : {}),
  } : null;
  const listFilters = filters && focusedRecordId ? { ...filters, recordType: "all", recordId: focusedRecordId } : filters && view === "arrivals" ? { ...filters, recordType: "pending" } : filters;
  const rows = useQuery({
    queryKey: ["gate-log-report", user?.id, activeMembershipId, listFilters], enabled: Boolean(listFilters), retry: false, staleTime:5000, refetchOnWindowFocus:false,
    queryFn: async () => (await apiFetch<{ rows: HistoryRow[] }>("/api/gate-report/query", { method: "POST", body: JSON.stringify({ reportKind: "history", filters: listFilters }) })).rows,
  });

  const linked = useQuery({
    queryKey: ["linked-gates", user?.id, activeMembershipId, Number(siteId) || undefined], enabled: Boolean(Number(siteId) && user), retry: false, refetchInterval: 30_000,
    queryFn: () => changeOverRequest<{ siteIds?: number[] }>(`/linked-gates?siteId=${siteId}`),
  });
  const arrivalsWanted = !customWindow && !focusedRecordId && view === "arrivals";
  const arrivalSite = arrivalsWanted ? Number(siteId) || allSiteIds[0] : undefined;
  const arrivalScope = siteId ? linked.data?.siteIds : allSiteIds;
  const arrivalSiteIds = [...new Set(arrivalScope?.length ? arrivalScope : arrivalSite ? [arrivalSite] : [])].sort((a, b) => a - b);
  const arrivals = useQuery({
    queryKey: ["gate-log-arrivals", user?.id, activeMembershipId, arrivalSiteIds], enabled: Boolean(arrivalSite) && (!masterSelection || Boolean(siteId && stationId)), retry: false, refetchInterval: 30_000,
    queryFn: async (): Promise<GateArrivalsResponse> => {
      const results = await Promise.all(arrivalSiteIds.map(id => gateArrivalsApi.list(id)));
      return { ...results[0]!, arrivals: [...new Map(results.flatMap(result => result.arrivals).map(row => [row.id, row])).values()], truncated: results.some(result => result.truncated) };
    },
  });
  // Runs that appear after the list first loads are outlined for five seconds, as on the website.
  const arrivalScopeKey = `${user?.id}:${activeMembershipId}:${arrivalSiteIds.join(",")}`;
  const seenArrivals = useRef({ scope: arrivalScopeKey, ids: new Set<string>(), loaded: false });
  const [newArrivalIds, setNewArrivalIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (seenArrivals.current.scope !== arrivalScopeKey) { seenArrivals.current = { scope: arrivalScopeKey, ids: new Set(), loaded: false }; setNewArrivalIds(new Set()); }
    if (!arrivals.data) return;
    const incoming = arrivals.data.arrivals.filter(run => !seenArrivals.current.ids.has(run.id));
    for (const run of arrivals.data.arrivals) seenArrivals.current.ids.add(run.id);
    if (incoming.length) setNewArrivalIds(new Set(incoming.map(run => run.id)));
  }, [arrivalScopeKey, arrivals.data]);
  useEffect(() => {
    if (!newArrivalIds.size) return;
    const timer = setTimeout(() => setNewArrivalIds(new Set()), 5000);
    return () => clearTimeout(timer);
  }, [newArrivalIds]);

  const membership = user?.availableMemberships?.find(item => item.id === user.activeMembershipId);
  const canCorrectPresence = user?.role === "admin" || membership?.role === "admin" || ["office", "both", "gatekeeper", "gate_supervisor"].includes(user?.vendorRole ?? "");
  async function correctPresence(visit: HistoryRow) {
    if (checkoutLock.current || !canCorrectPresence || !/^visit:[1-9]\d*$/.test(visit.id)) return;
    checkoutLock.current = true; setCheckingOut(visit.id); setCheckoutError("");
    let key = checkoutKeys.current.get(visit.id);
    if (!key) { key = Crypto.randomUUID(); checkoutKeys.current.set(visit.id, key); }
    try {
      await apiFetch(`/api/visits/gate/${Number(visit.id.slice(6))}/resolve-stale`, { method: "POST", body: JSON.stringify({ reason: "Manual Gate Log checkout correction: confirmed no longer on site; actual departure time unknown.", idempotencyKey: key }) });
      await Promise.all(["gate-log-report", "native-gate-log-record-detail", "gatekeeper-visits", "gatekeeper-recent-visits", "gate-area-traffic", "change-over-state"].map(query => cache.invalidateQueries({ queryKey: [query] })));
    } catch (error) {
      setCheckoutError(error instanceof Error ? error.message : c("Checkout correction could not be saved.", "No se pudo guardar la corrección de salida."));
    } finally { checkoutLock.current = false; setCheckingOut(null); }
  }

  const needle = search.trim().toLowerCase();
  const visibleRecords = [
    ...[...new Map((rows.data ?? []).map(row => [row.id, row])).values()]
      .filter(visit => focusedRecordId ? visit.id === focusedRecordId
        : view === "arrivals" ? visit.admissionStatus === "pending" && !visit.checkOutTime && visit.reconciliationState !== "confirmed_off_site"
          : view === "on_site" ? visit.admissionStatus !== "pending" && !visit.checkOutTime && visit.reconciliationState !== "confirmed_off_site" : view === "departures" ? Boolean(visit.checkOutTime) || visit.reconciliationState === "confirmed_off_site" : true)
      .map(visit => ({ type: "crossing" as const, visit, time: Date.parse(visit.checkOutTime || visit.checkInTime || "") || 0 })),
    ...(arrivalsWanted ? (arrivals.data?.arrivals ?? [])
      .filter(run => !needle || [run.driverName, run.companyName, run.vehicleLabel, run.ticketNumber, run.title, run.destinationName].some(value => value?.toLowerCase().includes(needle)))
      .map(run => ({ type: "arrival" as const, run, time: Date.parse(run.observedAt || "") || 0 })) : []),
  ].sort((a, b) => b.time - a.time);

  // A filter change returns to the first page, except when a link or Ask V asked for a page.
  const keptFilters = useRef(filterKey(state));
  useEffect(() => {
    const key = filterKey(state);
    if (key === keptFilters.current) return;
    keptFilters.current = key;
    patch({ page: 0 });
  }, [filterKey(state)]);
  const lastPage = Math.max(0, Math.ceil(visibleRecords.length / PAGE_SIZE) - 1);
  const currentPage = Math.min(state.page, lastPage);
  const pageStart = currentPage * PAGE_SIZE;
  const pageRecords = visibleRecords.slice(pageStart, pageStart + PAGE_SIZE);

  // The route parameters mirror the screen, so links and Ask V can open an exact Gate Log view.
  const own: Params = {
    ...(siteId ? { siteId } : {}), ...(stationId ? { stationId } : {}), range, recordType,
    ...(customWindow ? { from, to } : {}), ...(state.page ? { page: String(state.page + 1) } : {}),
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(recordId || focusedRecordId ? { recordId: (recordId || focusedRecordId)! } : {}),
    ...(focusedRecordId ? { view: "record" } : {}),
  };
  const incomingKey = canonical(params), ownKey = canonical(own);
  const written = useRef<string | null>(null);
  useEffect(() => {
    if (written.current === null) { written.current = incomingKey; return; }
    if (incomingKey === written.current) return;
    written.current = incomingKey;
    linkPending.current = Boolean(params.siteId || params.siteLocationId || params.stationId);
    const next = stateFromParams(params, { siteId: state.siteId, stationId: "" });
    keptFilters.current = filterKey(next);
    setState(next);
    setRunId(null);
  }, [incomingKey]);
  useEffect(() => {
    if (embedded || ownKey === written.current) return;
    written.current = ownKey;
    router.setParams(Object.fromEntries(PARAM_KEYS.map(key => [key, own[key]])) as never);
  }, [ownKey, embedded]);

  const displayPlate = (plateState?: string | null, plate?: string | null) => formatPlateForDisplay(plateState as never, plate, t("gatekeeper.plateStateUnconfirmed"));
  const stamp = (value: string) => new Date(value).toLocaleString(undefined,{month:"numeric",day:"numeric",year:"2-digit",hour:"numeric",minute:"2-digit"});
  const checkoutAvailable = (visit: HistoryRow, departed: boolean, pending: boolean) => canCorrectPresence && /^visit:[1-9]\d*$/.test(visit.id) && !departed && !pending;
  const items = pageRecords.map(item => {
    if (item.type === "arrival") {
      const run = item.run;
      const arrival: GateLogArrival = {
        id: run.id, runId: run.runId, siteId: run.siteLocationId,
        name: run.driverName || run.title,
        description: [run.companyName, run.vehicleLabel].filter(Boolean).join(" · "),
        status: t("gatekeeper.arriving"),
        flags: gateRecordFlags(run, es),
        footer: null,
        detail: run.ticketNumber ? `#${run.ticketNumber}` : run.title,
        eta: run.etaMinutes == null ? t("gatekeeper.etaUnavailable") : t("gatekeeper.arrivalEta", { minutes: Math.ceil(run.etaMinutes) }),
        actionLabel: null,
        isNew: newArrivalIds.has(run.id),
      };
      return { type: "arrival" as const, arrival };
    }
    const visit = item.visit;
    const departed = Boolean(visit.checkOutTime) || visit.reconciliationState === "confirmed_off_site";
    const pending = visit.admissionStatus === "pending" && !departed;
    const cleared = pending && isGateEntryCleared(visit);
    const dwell = onSiteDwell({ checkInTime: visit.checkInTime || "", expectedDurationMinutes: visit.expectedMinutes });
    const elapsed = visit.checkInTime && visit.checkOutTime ? Math.max(0, Math.floor((Date.parse(visit.checkOutTime) - Date.parse(visit.checkInTime)) / 60000)) : null;
    const canCheckOut = checkoutAvailable(visit, departed, pending);
    const record: GateLogRecord = {
      id: visit.id,
      name: visit.name || c("Gate record", "Registro de acceso"),
      location:gateRecordLocation(visit,es)?.text,
      company: visit.company ?? undefined, plate: displayPlate(visit.plateState, visit.vehiclePlate) ?? undefined,
      description: [visit.company, displayPlate(visit.plateState, visit.vehiclePlate)].filter(Boolean).join(" · "),
      status: departed ? c("Checked Out", "Salida registrada") : cleared ? c("Admitted", "Autorizado") : pending ? t("gatekeeper.pendingAdmit") : t("gatekeeper.onSiteTab"),
      overdue: !departed && !pending && dwell.overdue,
      flags: gateRecordFlags(visit, es),
      footer: visit.reconciliationState === "confirmed_off_site" ? c("Checked out · departure time unknown", "Salida registrada · hora de salida desconocida") : cleared ? c("Cleared to enter · awaiting arrival", "Puede entrar · esperando llegada") : pending ? t("gatekeeper.pendingAdmit") : null,
      actionLabel: canCheckOut ? checkingOut === visit.id ? c("Saving…", "Guardando…") : t("gatekeeper.checkOut") : c("View", "Ver"),
      actionDisabled: canCheckOut && checkingOut !== null,
      checkedIn: visit.checkInTime ? `${c("In", "Entrada")} · ${stamp(visit.checkInTime)}` : null,
      checkedOut: visit.checkOutTime ? `${c("Out", "Salida")} · ${stamp(visit.checkOutTime)}` : null,
      duration: visit.checkInTime ? `${c("Time On Site", "Tiempo en el sitio")}: ${gateDurationHHMM(elapsed != null ? elapsed * 60000 : Date.now() - Date.parse(visit.checkInTime!))}` : null,
    };
    return { type: "crossing" as const, visit, record, canCheckOut };
  });

  const arrivalsShown = view === "arrivals" || view === "all" && recordType === "all";
  const messages = [
    !embedded && checkoutError && { text: checkoutError, tone: "error" as const },
    !embedded && rows.isError && { text: t("gatekeeper.historyLoadFailed"), tone: "error" as const },
    !embedded && arrivalsShown && arrivals.isError && { text: t("gatekeeper.arrivalsLoadFailed"), tone: "error" as const },
    !rows.isLoading && !rows.isError && !visibleRecords.length && !(arrivalsShown && arrivals.isLoading) && { text: c("No records match the selected range and filters.", "Ningún registro coincide con el período y los filtros seleccionados."), tone: "muted" as const },
  ].filter((message): message is { text: string; tone: "error" | "muted" } => !!message);
  const windowText = customWindow ? `${new Date(from).toLocaleString("en-US", { timeZone: "America/Chicago" })} – ${new Date(to).toLocaleString("en-US", { timeZone: "America/Chicago" })} CT` : null;

  const chooseGate = (nextSite: number, nextGate: string) => {
    if (masterSelection) return;
    if (nextSite) remembered.save(nextSite, nextGate);
    linkPending.current = false;
    patch({ siteId: nextSite ? String(nextSite) : "", stationId: nextGate, recordId: null, focusedRecordId: null });
  };
  const chooseView = (next: GateLogView) => { setRunId(null); patch({ view: next, focusedRecordId: null, recordType: next === "on_site" ? "on_site" : next === "departures" ? "check_outs" : next === "arrivals" ? "arrivals" : "all" }); };
  const changeQuery = (field: "search" | "range" | "recordType", value: string) => {
    if (field === "search") patch({ search: value, focusedRecordId: null });
    else if (field === "range" && (RANGE_OPTIONS.some(([key]) => key === value) || value === "custom" && customWindow)) patch({ range: value, focusedRecordId: null });
    else if (field === "recordType" && view !== "arrivals" && TYPE_OPTIONS.some(([key]) => key === value)) patch({ recordType: value, focusedRecordId: null });
  };

  // Ask V reads and drives everything the screen shows.
  const gateLabel = (gate: { siteName: string; name: string }) => formatGateSelectorLabel(gate.siteName, gate.name);
  const allGatesLabel = c("All gates", "Todos los accesos");
  const selectedGate = allGates.data?.find(gate => gate.id === stationId);
  const selectionText = !siteId ? allGatesLabel : selectedGate ? gateLabel(selectedGate) : sites.data?.sites.find(site => String(site.id) === siteId)?.name ?? "Loading…";
  const rangeLabel = range === "custom" ? "Requested time window" : RANGE_OPTIONS.find(([key]) => key === range)?.[1] ?? range;
  const typeLabel = TYPE_OPTIONS.find(([key]) => key === recordType)?.[1] ?? recordType;
  const recordLabel = (record: GateLogRecord) => [record.name, record.description, record.checkedIn].filter(Boolean).join(" · ");
  const arrivalLabel = (arrival: GateLogArrival) => [arrival.name, arrival.description, arrival.detail].filter(Boolean).join(" · ");
  const crossings = items.flatMap(item => (item.type === "crossing" ? [item] : []));
  const arrivalItems = items.flatMap(item => (item.type === "arrival" ? [item.arrival] : []));
  const button = (id: string, label: string, run: () => void, disabled = false, saves = false): AskVSurfaceControl => ({ id, label, kind: "button", disabled, saves, run: () => { run(); return true; } });
  const logSection = (): AskVSurfaceSection => ({
    id: "gate-log", title: c("Gate Log", "Registro de accesos"),
    lines: [
      `Site | Gate: ${selectionText}.`,
      `Traffic view: ${VIEWS.find(([key]) => key === view)?.[1]}. Search: ${search.trim() ? `"${search.trim()}"` : "none"}. Range: ${rangeLabel}${windowText ? ` (${windowText})` : ""}. Record type: ${typeLabel}${view === "arrivals" ? " (not used while Arrivals is chosen)" : ""}.`,
      ...(focusedRecordId ? [`Showing only record ${focusedRecordId}.`] : []),
      ...(rows.isLoading ? ["Records are loading."] : []),
      ...messages.map(message => message.text),
      `${visibleRecords.length ? pageStart + 1 : 0}–${Math.min(pageStart + PAGE_SIZE, visibleRecords.length)} of ${visibleRecords.length} Records (page ${currentPage + 1} of ${lastPage + 1}).`,
      ...items.map(item => item.type === "arrival"
        ? [item.arrival.name, item.arrival.status, item.arrival.description, item.arrival.detail, item.arrival.eta, ...item.arrival.flags.map(flag => flag.label)].filter(Boolean).join(" · ")
        : [item.record.name, item.record.status + (item.record.overdue ? " (overdue)" : ""), item.record.description, item.record.checkedIn, item.record.checkedOut, item.record.duration, ...item.record.flags.map(flag => flag.label), item.record.footer, item.canCheckOut ? "Check out available" : null].filter(Boolean).join(" · ")),
      ...(arrivalsShown && arrivals.data?.truncated ? [t("gatekeeper.arrivalsTruncated")] : []),
    ],
    controls: [
      { id: "site-gate", label: "Site | Gate", kind: "choice", value: selectionText, disabled: Boolean(masterSelection), options: [allGatesLabel, ...(allGates.data ?? []).map(gateLabel)], run: value => {
        if (value === undefined) return "Say a gate or All gates.";
        if (value === allGatesLabel) { chooseGate(0, ""); return true; }
        const gate = allGates.data?.find(item => gateLabel(item) === value);
        if (!gate) return "Say a gate or All gates.";
        chooseGate(gate.siteId, gate.id); return true;
      } },
      { id: "traffic-view", label: "Traffic view", kind: "choice", value: VIEWS.find(([key]) => key === view)?.[1], options: VIEWS.map(([, label]) => label), run: value => {
        const next = VIEWS.find(([, label]) => label === value)?.[0];
        if (!next) return "Say Checked In, Checked Out or All.";
        chooseView(next); return true;
      } },
      { id: "search", label: t("gatekeeper.historySearch"), kind: "text", value: search, run: value => { if (value === undefined) return "Say the text to enter."; changeQuery("search", value); return true; } },
      button("clear-search", "Clear search", () => changeQuery("search", ""), !search),
      { id: "range", label: "History range", kind: "choice", value: rangeLabel, options: [...(customWindow ? ["Requested time window"] : []), ...RANGE_OPTIONS.map(([, label]) => label)], run: value => {
        const next = value === "Requested time window" ? "custom" : RANGE_OPTIONS.find(([, label]) => label === value)?.[0];
        if (!next) return "Say a history range.";
        changeQuery("range", next); return true;
      } },
      { id: "record-type", label: "Record type", kind: "choice", value: typeLabel, disabled: view === "arrivals", options: TYPE_OPTIONS.map(([, label]) => label), run: value => {
        const next = TYPE_OPTIONS.find(([, label]) => label === value)?.[0];
        if (!next) return "Say a record type.";
        changeQuery("recordType", next); return true;
      } },
      ...(focusedRecordId ? [button("show-all-records", "Show all matching records", () => patch({ focusedRecordId: null }))] : []),
      button("previous-page", c("Previous records", "Registros anteriores"), () => patch({ page: currentPage - 1 }), currentPage === 0),
      button("next-page", c("Next records", "Registros siguientes"), () => patch({ page: currentPage + 1 }), currentPage === lastPage),
      { id: "page", label: "Go to page number", kind: "text", value: String(currentPage + 1), run: value => {
        const page = Math.floor(Number(value));
        if (!Number.isFinite(page) || page < 1 || page > lastPage + 1) return `Say a page from 1 to ${lastPage + 1}.`;
        patch({ page: page - 1 }); return true;
      } },
      { id: "open-record", label: "Open a record", kind: "choice", options: crossings.map(item => recordLabel(item.record)), disabled: !crossings.length, run: value => {
        const item = crossings.find(row => recordLabel(row.record) === value);
        if (!item) return "Say which record.";
        patch({ recordId: item.visit.id }); return true;
      } },
      ...crossings.filter(item => item.canCheckOut).map(item => button(`check-out-${item.visit.id}`, `${c("Check out", "Registrar salida")}: ${item.record.name} (correct a missed checkout; the departure time stays unknown)`, () => void correctPresence(item.visit), checkingOut !== null, true)),
      { id: "open-arrival", label: "Open an incoming run", kind: "choice", options: arrivalItems.map(arrivalLabel), disabled: !arrivalItems.length, run: value => {
        const arrival = arrivalItems.find(row => arrivalLabel(row) === value);
        if (!arrival) return "Say which incoming run.";
        setRunId(arrival.runId); return true;
      } },
      button("reload-records", "Reload records", () => { void rows.refetch(); if (arrivalSite) void arrivals.refetch(); }, !listFilters),
    ],
  });

  const step = (id: string, en: string, spanish: string, promptEn = en, promptEs = spanish): GatePageWorkflow => ({ id, title: c(en, spanish), prompt: c(promptEn, promptEs) });
  const pageWorkflows: GatePageWorkflow[] = [
    step("gate-log-review", "Review Gate Log records", "Revisar registros del acceso", "Help me review Gate Log records: choose a gate and date range, then open a record to review its saved details.", "Ayúdame a revisar los registros del acceso: elegir un acceso y un intervalo, y abrir un registro para ver sus detalles guardados."),
    step("gate-log-export", "Export the Gate Log", "Exportar el registro de acceso", "Help me export the Gate Log: choose the gate, date range and records to include, then export a file or email a secure link.", "Ayúdame a exportar el registro de acceso: elegir el acceso, el intervalo y los registros, y exportar un archivo o enviar un enlace seguro."),
    step("gate-log-on-site", "Who is on site now?", "¿Quién está en el sitio ahora?", "Show who is on site now in the Gate Log.", "Muestra quién está en el sitio ahora en el registro de acceso."),
    step("gate-log-search", "Find a person, plate or company", "Buscar una persona, placa o empresa", "Help me find a person, plate or company in the Gate Log.", "Ayúdame a buscar una persona, placa o empresa en el registro de acceso."),
    step("gate-log-flags", "Find flagged or overdue records", "Buscar registros con alertas o vencidos", "Which Gate Log records are flagged or overdue?", "¿Qué registros del acceso tienen alertas o están vencidos?"),
    ...(canCorrectPresence ? [step("gate-log-checkout", "Correct a missed checkout", "Corregir una salida omitida", "Help me correct a missed checkout in the Gate Log.", "Ayúdame a corregir una salida omitida en el registro de acceso.")] : []),
  ];

  if (!user) return null;
  const recordList = (
    <>
      <GateLogFilterNative selected={view} onSelect={chooseView} />
      <GateLogQueryNative query={{ search, range, recordType, recordTypeDisabled: view === "arrivals", customWindow: windowText }} onChange={changeQuery} />
      <GateLogResults scrollable={embedded}>
        {masterSelection && !stationId ? <Text style={{ color: "#b3b3b3", fontFamily: "Inter_400Regular", fontSize: 12 }}>Please select a gate above.</Text> : messages.filter(message => message.tone === "muted").map(message => <Text key={message.text} style={{ color: "#b3b3b3", fontFamily: "Inter_400Regular", fontSize: 12 }}>{message.text}</Text>)}
        {items.map(item => item.type === "arrival"
          ? <GateLogArrivalNative key={`arrival:${item.arrival.id}`} arrival={item.arrival} onOpen={() => setRunId(item.arrival.runId)} onAction={() => {}} />
          : <View key={item.visit.id} testID="gate-history-row"><GateLogRecordNative record={item.record} onOpen={() => patch({ recordId: item.visit.id })}
            onAction={() => (item.canCheckOut ? void correctPresence(item.visit) : patch({ recordId: item.visit.id }))} /></View>)}
        {arrivalsShown && arrivals.data?.truncated && <Text style={{ color: "#b3b3b3", fontSize: 12 }}>{t("gatekeeper.arrivalsTruncated")}</Text>}
      </GateLogResults>
      <GateLogPagesNative exportControl={<GateLogExportNative compact filters={listFilters} disabled={rows.isLoading} title={c("Gate Log", "Registro de accesos")} />} pages={{ start: visibleRecords.length ? pageStart + 1 : 0, end: Math.min(pageStart + PAGE_SIZE, visibleRecords.length), total: visibleRecords.length, page: currentPage, lastPage }}
        onPrevious={() => patch({ page: currentPage - 1 })} onNext={() => patch({ page: currentPage + 1 })} />
    </>
  );
  const logRecords = (
    <AskVScrollTarget id="gate-log" title="Gate Log" style={embedded && logExpanded ? { flex: 1 } : undefined}>
      <View testID="gate-history-card" style={{ position: "relative", flex: embedded && logExpanded ? 1 : undefined, height: embedded ? minHeight : undefined, minHeight: embedded && minHeight ? 0 : 384, borderWidth: embedded && logExpanded ? 0 : 2, borderColor: colors.primary, borderRadius: embedded && logExpanded ? 0 : 14, backgroundColor: "#242426" }}>
        <View style={siteSecurityCardHeader}>
          {switcher}
          <Feather name="rotate-ccw" size={20} color={colors.primary} style={{ marginTop: 12 }} />
          <Text accessibilityRole="header" style={{ color: colors.text, fontFamily: "Inter_700Bold", fontSize: 17, lineHeight: 22, fontWeight: "700", marginTop: 11 }}>{c("Site Log", "Registro del sitio")}</Text>
          <View style={{ marginLeft: "auto", flexDirection: "row", alignItems: "flex-start", gap: 11 }}>
            {onClose && <SphereBackButton testID="gate-site-log-close" size={33} appearance="askv" accessibilityLabel={c("Close site log", "Cerrar registro del sitio")} onPress={onClose} style={{ marginTop: 5.5 }} overlay={<Feather name="x" size={16.5} color="#fff" />} />}
            {embedded && <SphereBackButton testID="gate-site-log-fullscreen" size={33} appearance="askv" accessibilityLabel={c("Full site log", "Registro del sitio completo")} onPress={onToggleFullscreen ?? (() => setLogExpanded(open => !open))} style={{ marginTop: 5.5 }} overlay={<Feather name={(fullscreen ?? logExpanded) ? "minimize-2" : "maximize-2"} size={16.5} color="#fff" />} />}
            <View style={{ marginLeft: 1, marginTop: -6, marginRight: -6 }}><AskVPttButton scale={1.5} testID="gate-site-log-ptt" /></View>
          </View>
        </View>
        <View style={{ flex: embedded ? 1 : undefined, minHeight: 0, paddingHorizontal: 16, paddingBottom: 6, gap: 12 }}>{recordList}</View>

      </View>
    </AskVScrollTarget>
  );
  const body = (
    <>
      <AskVSection read={() => ({ id: "page", title: "Gate Log", lines: [], controls: [button("back", c("Back", "Atrás"), () => pageBack())] })} />
      <AskVSection read={logSection} />
      <View testID={embedded ? "gate-history-embedded" : "gate-history-page"} style={embedded ? { flex: logExpanded ? 1 : undefined, gap: 12 } : { flex: 1, paddingBottom: 10, paddingTop: iosPageLayout ? SCREEN_TOP_GAP : 10, paddingHorizontal: 2, gap: 12 }}>
        {!embedded && <GatePageNextSteps workflows={pageWorkflows} />}
        {!embedded && <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <SphereBackButton onPress={() => pageBack()} size={40} accessibilityLabel={t("gatekeeper.backToGate")} testID="gate-history-page-back" />
          <Feather name="rotate-ccw" size={20} color={colors.primary} testID="gate-history-header-icon" />
          <Text accessibilityRole="header" numberOfLines={1} style={{ flex: 1, color: colors.text, fontSize: embedded ? 17 : 20, lineHeight: embedded ? 22 : undefined, fontWeight: "700", fontFamily: "Inter_700Bold" }}>{t("gatekeeper.historyTitle")}</Text>
          {iosPageLayout ? <View style={{ flexShrink: 0 }}><AskVPttButton logo testID="gate-log-askv" /></View> : null}
        </View>}
        {embedded ? <View style={logExpanded ? { flex: 1 } : { gap: 12 }}>{logRecords}</View> : <ScrollView ref={scrollRef} testID="gate-history-scroll" style={[{ flex: 1 }, thinDarkScrollbar]} indicatorStyle="black" contentContainerStyle={{ flexGrow: 1, gap: 12, paddingBottom: 10 }} keyboardShouldPersistTaps="handled">
          <GateSiteGateCard>
            <GateSiteGateSelect gatePage wide sites={sites.data?.sites ?? []} siteId={Number(siteId)} gate={stationId ? selectedGate ?? { id: stationId, name: stations.data?.stations.find(gate => gate.id === stationId)?.name ?? "" } : undefined}
              allOptionLabel={allGatesLabel} gpsStatus="unavailable" gpsLabel={c("GPS not evaluated in Gate Log", "GPS no evaluado en el registro de accesos")} onChange={chooseGate} />
          </GateSiteGateCard>
          {logRecords}
        </ScrollView>}
      </View>
      <GateLogArrivalDetailsNative siteId={arrivals.data?.arrivals.find(row => row.runId === runId)?.siteLocationId ?? (Number(siteId) || null)} runId={runId} onClose={() => setRunId(null)} />
      <GateLogRecordDetailsNative initialRecord={rows.data?.find(row=>row.id===recordId)} initialRecordUpdatedAt={rows.dataUpdatedAt} canEdit={canCorrectPresence} recordId={recordId} filters={filters} onClose={() => patch({ recordId: null })} />
    </>
  );
  if (embedded && logExpanded) return <Modal visible animationType="none" onRequestClose={() => setLogExpanded(false)}><View style={{ flex: 1, backgroundColor: "#242426" }}>{body}</View></Modal>;
  if (embedded) return body;
  return (
    <AskVSurfaceProvider path="/gate/history" controlPaths={["/gate-history", "/gate/history"]} title="Gate Log" scroll={scrollRef}
      base={() => ({
        parameters: Object.fromEntries(Object.entries(own).filter((entry): entry is [string, string] => typeof entry[1] === "string")),
        recordsView: {
          loading: rows.isPending || rows.isFetching, error: rows.isError, page: currentPage + 1, total: visibleRecords.length,
          records: crossings.map(item => `${item.visit.name ?? ""} | in ${item.visit.checkInTime ?? "unknown"} | out ${item.visit.checkOutTime || "not recorded"}`),
        },
      })}>{body}</AskVSurfaceProvider>
  );
}
