import React from "react";
import { useQuery } from "@tanstack/react-query";
import type { ChangeOverSnapshot, ChangeOverState } from "@workspace/gate-booth";
import { changeOverRequest } from "@/lib/change-over-api";
import { View } from "react-native";
import GateMapActivityNative from "./GateMapActivityNative";
import GateMapSitePresenceCard from "./GateMapSitePresenceCard";
import { GateActivityWatchRows } from "./GateDashboardWatchCard";

type Gate = { id: string; siteId: number; siteName: string };

/** The website Gate Map's activity panel (gate-map-activity-panel.tsx): the chosen gate, or every site once. */
export default function GateMapActivityPanelNative({ gates, selectedGateId, userId, membershipId, es, loadingMap, mapError, leading }: {
  gates: Gate[]; selectedGateId: string | null; userId: number; membershipId?: number | null; es: boolean; loadingMap: boolean; mapError: boolean; leading?: React.ReactNode;
}) {
  // Fetch each authorized site, then count each explicit parallel group once.
  const selected = gates.find(gate => gate.id === selectedGateId);
  const scoped = selected ? [selected] : [...new Map(gates.map(gate => [gate.siteId, gate])).values()];
  const activity = useQuery({
    queryKey: ["gate-map-dashboard-activity", userId, membershipId, scoped.map(gate => gate.id).join(",")],
    queryFn: () => Promise.all(scoped.map(gate => changeOverRequest<ChangeOverState>(`/${gate.id}/state`))),
    enabled: scoped.length > 0, retry: false, refetchInterval: 15000,
  });
  const states = Array.isArray(activity.data) ? activity.data : [];
  const current = states.find(state => state.station.id === selectedGateId) ?? states[0];
  const watchLeading = <>
    <GateActivityWatchRows stationId={current?.station.id ?? selected?.id ?? ""} current={current} liveScope={selected?.id ? `gate-station:${selected.id}` : undefined} />
    {leading}
  </>;
  if (loadingMap || mapError) {
    return <View style={{ gap: 12 }}>
      <GateMapActivityNative status={loadingMap ? es ? "Cargando actividad…" : "Loading activity…" : es ? "Actividad no disponible." : "Activity unavailable."}
        statusTone={mapError ? "error" : "normal"} snapshot={null} historyBaseHref="/gate/history?range=24h" recordHistoryHrefs={{}} showAllLogLink={false} onExpandedChange={undefined} leading={watchLeading} />
      <GateMapSitePresenceCard snapshot={null} loading={loadingMap} sites={[]} recordHistoryHrefs={{}} historyBaseHref="/gate/history?range=24h" />
    </View>;
  }
  const received = states.flatMap(state => state.snapshot ? [{ siteId: state.site.id, snapshot: state.snapshot }] : []);
  const shared = new Map<string, ChangeOverSnapshot>();
  for (const { siteId, snapshot: value } of received) {
    const key = value.linkedScope?.groupId ?? `site:${siteId}`, previous = shared.get(key);
    if (!previous || value.generatedAt > previous.generatedAt) shared.set(key, value);
  }
  const snapshots = [...shared.values()];
  let activitySnapshot: ChangeOverSnapshot | null = null;
  if (!activity.isError && snapshots.length > 0) {
    const first = snapshots[0]!;
    const keys = Object.keys(first.metrics) as (keyof ChangeOverSnapshot["metrics"])[];
    activitySnapshot = { ...first,
      generatedAt: snapshots.map(value => value.generatedAt).sort()[0]!,
      metrics: Object.fromEntries(keys.map(key => [key, snapshots.reduce((total, value) => total + value.metrics[key], 0)])) as ChangeOverSnapshot["metrics"],
      metricRecordIds: Object.fromEntries(keys.map(key => [key, snapshots.flatMap(value => value.metricRecordIds?.[key] ?? [])])),
      records: snapshots.flatMap(value => value.records ?? []), outstanding: snapshots.flatMap(value => value.outstanding),
      exceptions: snapshots.flatMap(value => value.exceptions),
    };
  }
  const snapshot = received.length === scoped.length ? activitySnapshot : null;
  const historyHref = (state: ChangeOverState) => `/gate/history?${new URLSearchParams({ siteId: String(state.site.id), stationId: state.station.id, range: state.shift ? "current_shift" : "24h" })}`;
  const links = Object.fromEntries(states.flatMap(state => [...(state.snapshot?.records ?? []), ...(state.snapshot?.outstanding ?? [])].map(record => [record.id, historyHref(state)] as const)));
  const baseHref = states[0] ? historyHref(states[0]) : "/gate/history?range=24h";
  return <View style={{ gap: 12 }}>
    <GateMapActivityNative
      status={activity.isPending && scoped.length > 0 ? es ? "Cargando actividad…" : "Loading activity…" : activity.isError ? es ? "Actividad no disponible." : "Activity unavailable." : ""}
      statusTone={activity.isError ? "error" : "normal"} snapshot={activitySnapshot} historyBaseHref={baseHref} recordHistoryHrefs={links} showAllLogLink={scoped.length === 1} onExpandedChange={undefined} leading={watchLeading} />
    <GateMapSitePresenceCard snapshot={snapshot} loading={activity.isPending && scoped.length > 0} sites={scoped} recordHistoryHrefs={links} historyBaseHref={baseHref} />
  </View>;
}
