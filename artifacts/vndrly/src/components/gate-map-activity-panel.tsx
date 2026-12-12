import { useLocation } from "wouter";
import GateWatchSummary from "./gate-watch-summary";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { ChangeOverSnapshot, ChangeOverState } from "@workspace/gate-booth";
import { changeOverRequest } from "@/lib/change-over-api";
import { GateActivityCard } from "./gate-activity-card";
import { SitePresence } from "./implementation-a/site-presence";

type Gate = { id: string; siteId: number; siteName: string };
export function GateMapActivityPanel({ gates, selectedGateId, userId, membershipId, onCall }: { onCall?: ReactNode;
  gates: Gate[]; selectedGateId: string | null; userId: number; membershipId?: number | null;
}) {
  const [, navigate] = useLocation();
  const { i18n } = useTranslation(), es = i18n.language?.startsWith("es");
  // Fetch each authorized site, then count each explicit parallel group once.
  const selected = gates.find(gate => gate.id === selectedGateId);
  const scoped = selected ? [selected] : [...new Map(gates.map(gate => [gate.siteId, gate])).values()];
  const activity = useQuery({
    queryKey: ["gate-map-dashboard-activity", userId, membershipId, scoped.map(gate => gate.id).join(",")],
    queryFn: () => Promise.all(scoped.map(gate => changeOverRequest<ChangeOverState>(`/${gate.id}/state`))),
    enabled: scoped.length > 0, retry: false, refetchInterval: 15000,
  });
  const states = activity.data ?? [];
  const received = states.flatMap(state => state.snapshot ? [{siteId:state.site.id,snapshot:state.snapshot}] : []);
  const shared = new Map<string, ChangeOverSnapshot>();
  for (const {siteId,snapshot:value} of received) {
    const key=value.linkedScope?.groupId ?? `site:${siteId}`, previous=shared.get(key);
    if (!previous || value.generatedAt > previous.generatedAt) shared.set(key,value);
  }
  const snapshots = [...shared.values()];
  let snapshot: ChangeOverSnapshot | null = null;
  if (!activity.isError && snapshots.length > 0 && received.length === scoped.length) {
    const first = snapshots[0]!;
    const keys = Object.keys(first.metrics) as (keyof ChangeOverSnapshot["metrics"])[];
    snapshot = { ...first,
      generatedAt: snapshots.map(value => value.generatedAt).sort()[0]!,
      metrics: Object.fromEntries(keys.map(key => [key, snapshots.reduce((total, value) => total + value.metrics[key], 0)])) as ChangeOverSnapshot["metrics"],
      metricRecordIds: Object.fromEntries(keys.map(key => [key, snapshots.flatMap(value => value.metricRecordIds?.[key] ?? [])])),
      records: snapshots.flatMap(value => value.records ?? []), outstanding: snapshots.flatMap(value => value.outstanding),
      exceptions: snapshots.flatMap(value => value.exceptions),
    };
  }
  const historyHref = (state: ChangeOverState) => `/gate/history?${new URLSearchParams({ siteId: String(state.site.id), stationId: state.station.id, range: state.shift ? "current_shift" : "24h" })}`;
  const links = new Map(states.flatMap(state => [...(state.snapshot?.records ?? []), ...(state.snapshot?.outstanding ?? [])].map(record => [record.id, historyHref(state)] as const)));
  const baseHref = states[0] ? historyHref(states[0]) : "/gate/history?range=24h";
  return <><div className="min-w-0" id="gate-map-activity-native-slot" data-native-mode="metrics" data-status="" data-status-tone={activity.isError ? "error" : "normal"} data-snapshot={snapshot ? JSON.stringify(snapshot) : ""} data-history-base-href={baseHref} data-record-history-hrefs={JSON.stringify(Object.fromEntries(links))} data-show-all-log-link={scoped.length === 1 ? "1" : "0"}>
    {activity.isPending && scoped.length > 0 && <></>}
    {activity.isError && <p role="alert">{es ? "No se pudo cargar la actividad del acceso." : "Gate activity could not be loaded."}</p>}
    <GateActivityCard siteActivity leading={<GateWatchSummary activityRows onHandoff={() => navigate("/site-security?handoff=1")} onCall={onCall} stationId={selected?.id ?? states[0]?.station.id ?? ""} current={states.find(state => state.station.id === selectedGateId) ?? states[0]} />} snapshot={snapshot} historyBaseHref={baseHref} showSubtitle={false}
      scopeLabel={selected ? `${selected.siteName} · ${es ? "Registros del sitio" : "Site records"}` : es ? "Todos los sitios · Actividad actual" : "All sites · Current activity"}
      recordHistoryHref={id => links.get(id) ?? baseHref} showAllLogLink={scoped.length === 1} />
  </div>
    <div className="col-span-full" id="site-presence" data-gate-site-presence-native-slot data-snapshot={snapshot ? JSON.stringify(snapshot) : ""} data-loading={activity.isPending && scoped.length > 0 ? "1" : "0"} data-sites={JSON.stringify(scoped.map(site => ({ siteId: site.siteId, siteName: site.siteName })))} data-record-history-hrefs={JSON.stringify(Object.fromEntries(links))} data-history-base-href={baseHref}>
      <SitePresence snapshot={snapshot} loading={activity.isPending && scoped.length > 0} sites={scoped} recordHref={id => links.get(id) ?? baseHref} />
    </div>
  </>;
}
