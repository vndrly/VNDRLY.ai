import React, { useEffect, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { scopedGateActivityStations, type ChangeOverSnapshot, type ChangeOverState } from "@workspace/gate-booth";
import ScreenSafeArea from "@/components/ScreenSafeArea";
import { SCREEN_TOP_GAP } from "@/lib/screen-insets";
import { iosPageLayout } from "@/lib/ios-page-layout";
import { useAuth } from "@/hooks/use-auth";
import { nativeGateSelectionKey, useGateSelection } from "@/lib/gate-selection";
import { useGateDirectory } from "@/lib/gate-directory";
import { changeOverRequest } from "@/lib/change-over-api";
import { apiFetch } from "@/lib/api";
import HomeDashboardTasks from "@/components/work-hub/HomeDashboardTasks";
import GateDashboardHeaderNative, { GateReportIncidentButton } from "./GateDashboardHeaderNative";
import GateDashboardWorkdayCard from "./GateDashboardWorkdayCard";
import GateDashboardStatusNative from "./GateDashboardStatusNative";
import GateDashboardWatchCard from "./GateDashboardWatchCard";
import GateDashboardActivityCard from "./GateDashboardActivityCard";
import GateActivityStations from "./GateActivityStations";
import GateDashboardOnSiteCard from "./GateDashboardOnSiteCard";
import GateDashboardHandoffNative from "./GateDashboardHandoffNative";
import GateDashboardSupervisorCard from "./GateDashboardSupervisorCard";
import GateDashboardAdministratorCard from "./GateDashboardAdministratorCard";
import GateDashboardAssumeWatchFlow from "./GateDashboardAssumeWatchFlow";
import GateDashboardBillingDialogs, { type BillingDialog } from "./GateDashboardBillingDialogs";
import GateIncidentReportNative from "./GateIncidentReportNative";
import { GateDashboardCompactContext } from "./gate-dashboard-density";

type Site = { id: number; name: string; supervisor: boolean };
type Station = { id: string; name: string };
const EVENT_TYPES = ["near_miss", "unsafe_condition", "unsafe_act", "injury", "property_damage", "observation"] as const;

/** Combines each site's latest snapshot, the same way the website's all-gates dashboard does. */
function aggregateGateSnapshots(states: ChangeOverState[]): ChangeOverSnapshot | null {
  if (!states.length || states.some(state => !state.snapshot)) return null;
  if (states.length === 1) return states[0].snapshot;
  const groups = new Map<string, ChangeOverSnapshot>();
  for (const state of states) {
    const snapshot = state.snapshot!;
    const key = snapshot.linkedScope?.groupId ?? `site:${state.site.id}`;
    if (!groups.has(key) || snapshot.generatedAt > groups.get(key)!.generatedAt) groups.set(key, snapshot);
  }
  const snapshots = [...groups.values()], first = snapshots[0];
  const keys = Object.keys(first.metrics) as (keyof ChangeOverSnapshot["metrics"])[];
  const ids = Object.fromEntries(keys.map(key => [key, [...new Set(snapshots.flatMap(s => s.metricRecordIds?.[key] ?? []))]]));
  return { ...first, linkedScope: undefined,
    generatedAt: snapshots.map(s => s.generatedAt).sort()[0],
    metrics: Object.fromEntries(keys.map(key => [key, snapshots.every(s => s.metricRecordIds?.[key] !== undefined)
      ? ids[key].length : snapshots.reduce((n, s) => n + s.metrics[key], 0)])) as ChangeOverSnapshot["metrics"],
    metricRecordIds: Object.fromEntries(keys.filter(key => snapshots.every(s => s.metricRecordIds?.[key] !== undefined)).map(key => [key, ids[key]])),
    records: [...new Map(snapshots.flatMap(s => s.records ?? []).map(r => [r.id, r])).values()],
    outstanding: [...new Map(snapshots.flatMap(s => s.outstanding).map(r => [r.id, r])).values()],
    exceptions: [...new Map(snapshots.flatMap(s => s.exceptions).map(r => [`${r.sourceId}:${r.code}`, r])).values()],
  };
}

export default function GateDashboardNative() {
  const { user, activeMembershipId } = useAuth();
  return <Dashboard key={[user?.id, activeMembershipId, user?.vendorId, user?.partnerId].join(":")} />;
}

function Dashboard() {
  const { user, activeMembership, activeMembershipId } = useAuth();
  const { t, i18n } = useTranslation();
  const es = (i18n.language ?? "en").startsWith("es");
  const c = (en: string, spanish: string) => es ? spanish : en;
  const cache = useQueryClient();
  const params = useLocalSearchParams<{ siteId?: string; stationId?: string }>();
  const remembered = useGateSelection(user, activeMembershipId);
  const [selectedSite, setSelectedSite] = useState(() => params.siteId ?? (remembered.selection ? String(remembered.selection.siteId) : ""));
  const [selectedStation, setSelectedStation] = useState(() => params.stationId ?? remembered.selection?.stationId ?? "");
  useEffect(() => {
    if (!remembered.selection) return;
    setSelectedSite(String(remembered.selection.siteId));
    setSelectedStation(remembered.selection.stationId);
  }, [remembered.selection]);
  useEffect(() => {
    if (params.siteId === undefined && params.stationId === undefined) return;
    setSelectedSite(params.siteId ?? "");
    setSelectedStation(params.stationId ?? "");
  }, [params.siteId, params.stationId]);
  const scope = [user?.id, activeMembershipId, user?.vendorId, user?.partnerId];
  const directory = useGateDirectory();
  const sites = directory.sites;
  const gates = {...directory.gates, data: directory.gates.data ? {gates:directory.gates.data} : undefined};
  const allowedSite = sites.data?.sites.some(site => String(site.id) === selectedSite);
  const siteId = allowedSite ? selectedSite : "";
  const stations = {...directory.gates, data: directory.gates.data ? {stations:directory.gates.data.filter(gate => gate.siteId === Number(siteId))} : undefined};
  const station = allowedSite ? stations.data?.stations.find(row => row.id === selectedStation) : undefined;
  const stationId = station?.id ?? "";
  useEffect(() => { if (siteId && stationId) remembered.save(Number(siteId), stationId); }, [siteId, stationId]);
  const state = useQuery({ queryKey: ["change-over-state", ...scope, stationId], enabled: Boolean(stationId), retry: false, refetchInterval: 5000, networkMode: "always", queryFn: () => changeOverRequest<ChangeOverState>(`/${stationId}/state`) });
  const allGateIds = [...new Map((gates.data?.gates ?? []).filter(gate => gate.active !== false && sites.data?.sites.some(site => site.id === gate.siteId)).map(gate => [gate.siteId, gate.id])).values()];
  const allActivity = useQuery({ queryKey: ["all-gate-dashboard-activity", ...scope, allGateIds], enabled: !siteId && allGateIds.length > 0, retry: false, refetchInterval: 30000, queryFn: () => Promise.all(allGateIds.map(id => changeOverRequest<ChangeOverState>(`/${id}/state`))) });
  const current = state.data;
  const ownShift = current?.shift?.operator_id === user?.id;
  const [onDuty, setOnDuty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pendingWatch, setPendingWatch] = useState(false);
  const [assumeOpen, setAssumeOpen] = useState(false);
  const [billing, setBilling] = useState<BillingDialog | null>(null);
  const [billingReload, setBillingReload] = useState(0);
  const [incident, setIncident] = useState<{ siteId: string; gateId: string; eventType: (typeof EVENT_TYPES)[number]; title: string; description: string; anonymous: boolean; stopWork: boolean; submitting: boolean; error: string } | null>(null);
  const [width, setWidth] = useState(0);
  const scroll = useRef<ScrollView>(null);
  const panelsTop = useRef(0);
  const handoffTop = useRef(0);
  useEffect(() => { setPendingWatch(false); setAssumeOpen(false); setError(""); }, [stationId]);
  const watchSaved = async () => {
    setPendingWatch(false);
    await Promise.all(["gate-watch-own-duty", "gate-watch-timeline", "gate-active-watches", "gate-native-watches"].map(key => cache.invalidateQueries({ queryKey: [key] })));
    await state.refetch();
  };
  const releaseWatch = async () => {
    if (!current?.shift || !ownShift || busy) return;
    setBusy(true); setError("");
    try {
      await changeOverRequest(`/${stationId}/watch/release`, { expectedShiftId: current.shift.id, notes: current.preparation?.notes ?? "" });
      await watchSaved();
    } catch (cause) {
      const code = (cause as { code?: string }).code;
      setError(code ? t(`errors.${code}`, { defaultValue: cause instanceof Error ? cause.message : t("changeOver.failed") }) : cause instanceof Error ? cause.message : t("changeOver.failed"));
    } finally { setBusy(false); }
  };
  const select = (nextSite: number, nextStation: string) => {
    setSelectedSite(nextSite ? String(nextSite) : "");
    setSelectedStation(nextStation);
    if (nextSite && nextStation) remembered.save(nextSite, nextStation);
  };
  const submitIncident = async () => {
    if (!incident || incident.submitting) return;
    setIncident({ ...incident, submitting: true, error: "" });
    try {
      await apiFetch("/api/safety/events", { method: "POST", body: JSON.stringify({ eventType: incident.eventType, title: incident.title.trim(), description: incident.description.trim() || undefined, siteLocationId: Number(incident.siteId), gateStationId: incident.gateId || undefined, isAnonymous: incident.anonymous, isStopWork: incident.stopWork }) });
      setIncident(null);
      void cache.invalidateQueries({ queryKey: ["gate-dashboard-incident-status", nativeGateSelectionKey(user, activeMembershipId)] });
    } catch (cause) {
      setIncident(value => value && { ...value, submitting: false, error: cause instanceof Error ? cause.message : t("safety.reportErrorTitle") });
    }
  };
  const loading = sites.isLoading || stations.isLoading || state.isLoading;
  const statuses = [
    !loading && sites.data?.sites.length === 0 ? { id: "no-sites", message: t("changeOver.noSites"), retryLabel: "" } : null,
  ].filter(Boolean) as { id: string; message: string; retryLabel: string }[];
  const liveScope = `gate-dashboard:${siteId || "all"}:${stationId || "all"}`;
  const historyBase = (range: string) => `/gate/history?${new URLSearchParams({ siteId, stationId, range })}`;
  const gatekeeperOnDuty = onDuty && (user?.vendorRole === "gatekeeper" || user?.vendorRole === "gate_supervisor" || Boolean(user?.managedSubcontractor?.siteGrants.some(grant => grant.siteId === Number(siteId))));
  const isAdmin = user?.role === "vendor" && activeMembership?.role === "admin";
  const activityScope = JSON.stringify([...scope, siteId, stationId]);
  const activityGates = scopedGateActivityStations(gates.data?.gates ?? [], siteId, stationId);
  const gateControls = sites.data && <GateActivityStations key={activityScope} scope={activityScope} gates={activityGates} sites={sites.data.sites}
    admin={user?.role === "admin" || activeMembership?.role === "admin"} />;
  const cells: React.ReactNode[] = [];
  if (!siteId && (!selectedSite || sites.isSuccess && !allowedSite)) {
    cells.push(
      <HomeDashboardTasks key="tasks" webCard />,
      <GateDashboardActivityCard key="activity" snapshot={aggregateGateSnapshots(allActivity.data ?? [])} historyBaseHref="/gate/history?range=24h" activityWindow={allActivity.data?.some(row => row.shift) ? undefined : "24h"} scopeLabel={c("All gates", "Todos los accesos")} liveScope={liveScope} hideUnavailable gateControls={gateControls} gateCount={activityGates.length} />,
      <GateDashboardOnSiteCard key="on-site" allGates snapshot={aggregateGateSnapshots(allActivity.data ?? [])} historyBaseHref="/gate/history?range=24h" />,
    );
  } else {
    const shown: ChangeOverState = current ?? { station: { id: stationId, name: station?.name ?? "", site_id: Number(siteId) || 0 }, site: { id: Number(siteId) || 0, name: "" }, supervisor: false, shift: null, preparation: null, snapshot: null, stale: false, items: [] };
    cells.push(
      <GateDashboardWatchCard key="watch" stationId={stationId} current={current} liveScope={liveScope}
        onAssume={() => setAssumeOpen(true)}
        onHandoff={() => void releaseWatch()}
        onTurnover={() => scroll.current?.scrollTo({ y: 20 + panelsTop.current + handoffTop.current, animated: true })}
        assumeDisabled={busy || pendingWatch || !current} />,
      <HomeDashboardTasks key="tasks" webCard />,
      <GateDashboardActivityCard key="activity" snapshot={shown.snapshot} activityWindow={shown.shift ? undefined : "24h"} historyBaseHref={historyBase(shown.shift ? "current_shift" : "24h")} liveScope={liveScope} hideUnavailable gateControls={gateControls} gateCount={activityGates.length} />,
      <GateDashboardOnSiteCard key="on-site" snapshot={shown.snapshot} historyBaseHref={historyBase(shown.shift ? "current_shift" : "24h")} />,
      <View key="handoff" testID="gate-dashboard-handoff">
        <GateDashboardHandoffNative key={`${user?.id}:${stationId}:${shown.shift?.id ?? "none"}`} stationId={stationId} current={shown} gatekeeperOnDuty={gatekeeperOnDuty} online={!!current} readError={false} pendingWatch={pendingWatch} onWebAction={() => setAssumeOpen(true)} onChanged={() => void state.refetch()} />
      </View>,
    );
  }
  if (current?.supervisor && current.shift && !ownShift) cells.push(<GateDashboardSupervisorCard key="supervisor" stationId={stationId} current={current} onChanged={() => void watchSaved()} />);
  if (stationId && isAdmin) cells.push(<GateDashboardAdministratorCard key="admin" gateGoDemo={user?.vendorId === 1115} reloadKey={billingReload} onAction={action => {
    if (action.type !== "ticket") return;
    if (action.action === "amend") router.push(`/ticket/${action.ticketId}?amend=1` as never);
    else setBilling({ kind: action.action, ticket: action.ticket });
  }} />);
  const columns = width >= 768 ? 2 : 1;
  const rows: React.ReactNode[][] = [];
  for (let index = 0; index < cells.length; index += columns) rows.push(cells.slice(index, index + columns));
  return <ScreenSafeArea includeTopGap={!iosPageLayout} style={{ flex: 1 }}>
    <ScrollView ref={scroll} testID="gate-dashboard-native" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: iosPageLayout ? SCREEN_TOP_GAP : 20, paddingHorizontal: 2, paddingBottom: 40 }}>
      <View onLayout={event => setWidth(event.nativeEvent.layout.width)} style={{ width: "100%", gap: 12 }}>
        <GateDashboardHeaderNative title={c("Gate Dashboard", "Panel de acceso")} onReport={() => setIncident({ siteId, gateId: stationId, eventType: "near_miss", title: "", description: "", anonymous: false, stopWork: false, submitting: false, error: "" })} />
        <GateDashboardWorkdayCard siteId={Number(sites.isSuccess ? siteId : selectedSite) || 0} stationId={sites.isSuccess ? stationId : selectedStation} gateName={station?.name ?? ""} onSelection={select} onShiftChange={setOnDuty} />
        {statuses.map(status => <GateDashboardStatusNative key={status.id} status={status} onRetry={() => {
          if (sites.isError) void sites.refetch();
          else if (stations.isError) void stations.refetch();
          else void state.refetch();
        }} />)}
        {rows.length > 0 && <GateDashboardCompactContext.Provider value={columns === 2}><View testID="gate-dashboard-panels" onLayout={event => { panelsTop.current = event.nativeEvent.layout.y; }} style={{ gap: 14 }}>
          {rows.map((row, index) => <View key={index} onLayout={row.some(cell => (cell as React.ReactElement).key === "handoff") ? event => { handoffTop.current = event.nativeEvent.layout.y; } : undefined} style={{ flexDirection: "row", alignItems: "flex-start", gap: 14 }}>
            {row.map(cell => <View key={(cell as React.ReactElement).key} style={{ flex: 1, minWidth: 0 }}>{cell}</View>)}
            {row.length < columns && <View style={{ flex: 1 }} />}
          </View>)}
        </View></GateDashboardCompactContext.Provider>}
        {iosPageLayout && <View style={{ flexDirection: "row", justifyContent: "flex-end" }}><GateReportIncidentButton onPress={() => setIncident({ siteId, gateId: stationId, eventType: "near_miss", title: "", description: "", anonymous: false, stopWork: false, submitting: false, error: "" })} /></View>}
      </View>
    </ScrollView>
    {stationId && <GateDashboardAssumeWatchFlow key={stationId} stationId={stationId} open={assumeOpen} onClose={() => setAssumeOpen(false)} onSaved={watchSaved} onPendingChange={setPendingWatch} />}
    {billing && <GateDashboardBillingDialogs dialog={billing} onClose={() => setBilling(null)} onChanged={() => setBillingReload(value => value + 1)} />}
    {incident && <GateIncidentReportNative
      data={{
        title: "Report incident",
        description: "Submit a safety report to start the safety response process.",
        formTitle: t("safety.reportTitle"),
        siteLabel: t("changeOver.site"),
        siteId: incident.siteId,
        sites: (sites.data?.sites ?? []).map(site => ({ id: String(site.id), name: site.name })),
        gateLabel: t("changeOver.gate"),
        gateId: incident.gateId,
        gates: (gates.data?.gates ?? []).filter(gate => String(gate.siteId) === incident.siteId),
        eventTypes: EVENT_TYPES.map(id => ({ id, label: t(`safety.eventType.${id}`, { defaultValue: id.charAt(0).toUpperCase() + id.slice(1).replace(/_/g, " ") }), selected: incident.eventType === id })),
        incidentTitleLabel: t("safety.titlePlaceholder"),
        incidentTitle: incident.title,
        descriptionLabel: t("safety.descriptionPlaceholder"),
        incidentDescription: incident.description,
        anonymousLabel: t("safety.anonymous"),
        anonymous: incident.anonymous,
        stopWorkLabel: t("safety.stopWork"),
        stopWork: incident.stopWork,
        submitLabel: incident.submitting ? c("Saving…", "Guardando…") : t("safety.submit"),
        submitting: incident.submitting,
        error: incident.error,
        requiredMessage: t("safety.reportRequired"),
      }}
      onField={(field, value) => setIncident(prior => prior && (field === "anonymous" ? { ...prior, anonymous: !prior.anonymous } : field === "stopWork" ? { ...prior, stopWork: !prior.stopWork } : field === "site" ? { ...prior, siteId: value ?? "", gateId: "" } : field === "gate" ? { ...prior, gateId: value ?? "" } : field === "title" ? { ...prior, title: value ?? "" } : { ...prior, description: value ?? "" }))}
      onEventType={id => setIncident(prior => prior && { ...prior, eventType: id as (typeof EVENT_TYPES)[number] })}
      onSubmit={() => void submitIncident()}
      onClose={() => setIncident(null)}
    />}
  </ScreenSafeArea>;
}
