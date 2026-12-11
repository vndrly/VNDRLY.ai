import React, { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { type ChangeOverState } from "@workspace/gate-booth";
import ScreenSafeArea from "@/components/ScreenSafeArea";
import { SCREEN_TOP_GAP } from "@/lib/screen-insets";
import { iosPageLayout } from "@/lib/ios-page-layout";
import { useAuth } from "@/hooks/use-auth";
import { nativeGateSelectionKey, useGateSelection } from "@/lib/gate-selection";
import { useGateDirectory } from "@/lib/gate-directory";
import { changeOverRequest } from "@/lib/change-over-api";
import { apiFetch } from "@/lib/api";
import GateDashboardHeaderNative, { GateReportIncidentButton } from "./GateDashboardHeaderNative";
import GateDashboardWorkdayCard from "./GateDashboardWorkdayCard";
import GateDashboardStatusNative from "./GateDashboardStatusNative";
import GateDashboardSupervisorCard from "./GateDashboardSupervisorCard";
import GateIncidentReportNative from "./GateIncidentReportNative";
import { GateDashboardCompactContext } from "./gate-dashboard-density";

type Site = { id: number; name: string; supervisor: boolean };
type Station = { id: string; name: string };
const EVENT_TYPES = ["near_miss", "unsafe_condition", "unsafe_act", "injury", "property_damage", "observation"] as const;

export default function GateDashboardNative() {
  const { user, activeMembershipId } = useAuth();
  return <Dashboard key={[user?.id, activeMembershipId, user?.vendorId, user?.partnerId].join(":")} />;
}

function Dashboard() {
  const { user, activeMembershipId } = useAuth();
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
  const current = state.data;
  const ownShift = current?.shift?.operator_id === user?.id;
  const [, setOnDuty] = useState(false);
  const [incident, setIncident] = useState<{ siteId: string; gateId: string; eventType: (typeof EVENT_TYPES)[number]; title: string; description: string; anonymous: boolean; stopWork: boolean; submitting: boolean; error: string } | null>(null);
  const [width, setWidth] = useState(0);
  const watchSaved = async () => {
    await Promise.all(["gate-watch-own-duty", "gate-watch-timeline", "gate-active-watches", "gate-native-watches"].map(key => cache.invalidateQueries({ queryKey: [key] })));
    await state.refetch();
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
  const cells: React.ReactNode[] = [];
  if (current?.supervisor && current.shift && !ownShift) cells.push(<GateDashboardSupervisorCard key="supervisor" stationId={stationId} current={current} onChanged={() => void watchSaved()} />);
  const columns = width >= 768 ? 2 : 1;
  const rows: React.ReactNode[][] = [];
  for (let index = 0; index < cells.length; index += columns) rows.push(cells.slice(index, index + columns));
  return <ScreenSafeArea includeTopGap={!iosPageLayout} style={{ flex: 1 }}>
    <ScrollView testID="gate-dashboard-native" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: iosPageLayout ? SCREEN_TOP_GAP : 20, paddingHorizontal: 2, paddingBottom: 40 }}>
      <View onLayout={event => setWidth(event.nativeEvent.layout.width)} style={{ width: "100%", gap: 12 }}>
        <GateDashboardHeaderNative title={c("Gate Dashboard", "Panel de acceso")} onReport={() => setIncident({ siteId, gateId: stationId, eventType: "near_miss", title: "", description: "", anonymous: false, stopWork: false, submitting: false, error: "" })} />
        <GateDashboardWorkdayCard siteId={Number(sites.isSuccess ? siteId : selectedSite) || 0} stationId={sites.isSuccess ? stationId : selectedStation} gateName={station?.name ?? ""} onSelection={select} onShiftChange={setOnDuty} />
        {statuses.map(status => <GateDashboardStatusNative key={status.id} status={status} onRetry={() => {
          if (sites.isError) void sites.refetch();
          else if (stations.isError) void stations.refetch();
          else void state.refetch();
        }} />)}
        {rows.length > 0 && <GateDashboardCompactContext.Provider value={columns === 2}><View testID="gate-dashboard-panels" style={{ gap: 14 }}>
          {rows.map((row, index) => <View key={index} style={{ flexDirection: "row", alignItems: "flex-start", gap: 14 }}>
            {row.map(cell => <View key={(cell as React.ReactElement).key} style={{ flex: 1, minWidth: 0 }}>{cell}</View>)}
            {row.length < columns && <View style={{ flex: 1 }} />}
          </View>)}
        </View></GateDashboardCompactContext.Provider>}
        {iosPageLayout && <View style={{ flexDirection: "row", justifyContent: "flex-end" }}><GateReportIncidentButton onPress={() => setIncident({ siteId, gateId: stationId, eventType: "near_miss", title: "", description: "", anonymous: false, stopWork: false, submitting: false, error: "" })} /></View>}
      </View>
    </ScrollView>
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
