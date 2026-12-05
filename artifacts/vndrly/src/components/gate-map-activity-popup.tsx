import { CardHeading } from "@/components/ui/card-heading";
import { useQuery } from "@tanstack/react-query";
import { LogIn, LogOut, Clock3, AlertTriangle } from "lucide-react";
import { changeOverRequest } from "@/lib/change-over-api";
import { formatGateMapTime } from "./gate-map-time-control";
import { GateMapDirections } from "./gate-map-directions";
import { GateMapGateStatus } from "./gate-map-gate-status";
import { useState, type ReactNode } from "react";
import { useGateSelectorOptions } from "@/hooks/use-gate-selector-options";
import { GateActivityStations } from "./gate-activity-stations";

export type GateMapActivity = {
  stationId: string; siteId: number; gateName: string; siteName: string;
  scope: "gate_attributed" | "linked_gates"; generatedAt: string; startedAt: string;
  window: "current_shift" | "released_watch" | "24h";
  metrics: { checkIns: number; checkOuts: number; pendingAdmission: number; itemsToReview: number };
};

export function gateMapActivityQuery(userId: number, membershipId: number | null | undefined, siteId: number, stationId: string, visit?: number) {
  return {
    queryKey: ["gate-map-activity", userId, membershipId, siteId, stationId, visit] as const,
    queryFn: async () => {
      const value = await changeOverRequest<GateMapActivity>(`/${stationId}/map-activity`);
      if (value.stationId !== stationId || value.siteId !== siteId || !["gate_attributed", "linked_gates"].includes(value.scope)) {
        throw new Error("Gate scope mismatch");
      }
      return value;
    },
    staleTime: 0, gcTime: visit === undefined ? 30_000 : 0, retry: false as const,
  };
}

function OperatingStatusControls({ stationId, siteId, scope }: { stationId: string; siteId: number; scope: string }) {
  const { data } = useGateSelectorOptions();
  const gate = data?.gates.find(row => row.id === stationId && row.siteId === siteId);
  if (!data || !gate || !data.sites.some(site => site.id === siteId && site.supervisor)) return null;
  return <GateActivityStations inline admin scope={scope} gates={[gate]} sites={data.sites} />;
}

export function GateMapActivityPopup({ stationId, siteId, siteName, gateName, active, latitude, longitude, userId, membershipId, historical, visit = 0, es, onEnter, onLeave, action, gateEntryLayout = false, manageOperatingStatus = false }: {
  stationId: string; siteId: number; siteName: string; gateName: string; active?: boolean;
  latitude?: number | null; longitude?: number | null;
  userId: number; membershipId?: number | null; historical: boolean; visit?: number; es: boolean;
  action?: ReactNode;
  gateEntryLayout?: boolean;
  manageOperatingStatus?: boolean;
  onEnter: () => void; onLeave: () => void;
}) {
  const c = (en: string, spanish: string) => es ? spanish : en;
  const [changingStatus,setChangingStatus]=useState(false);
  const activity = useQuery({
    ...gateMapActivityQuery(userId, membershipId, siteId, stationId, gateEntryLayout ? undefined : visit),
    refetchOnMount: "always", refetchInterval: 30000,
  });
  const responseStatus = (activity.error as (Error & { status?: number }) | null)?.status;
  const manageWatch = manageOperatingStatus && !historical && ![401, 403, 404].includes(responseStatus ?? 0);
  const operatingScope = JSON.stringify([userId, membershipId, stationId]);
  const metrics = responseStatus === 401 || responseStatus === 403 || responseStatus === 404
    ? undefined : activity.data?.metrics;
  const rows = [
    ["checkIns", c("Check-in records", "Registros de entrada"), LogIn],
    ["checkOuts", c("Check-out records", "Registros de salida"), LogOut],
    ["pendingAdmission", c("Pending admission", "Admisión pendiente"), Clock3],
    ["itemsToReview", c("Items to review", "Elementos para revisar"), AlertTriangle],
  ] as const;
  const counts = <dl>{rows.map(([key, label, Icon]) => <div key={key}>
    <dt><Icon aria-hidden="true" />{label}</dt>
    <dd>{metrics?.[key] ?? "—"}</dd>
  </div>)}</dl>;
  return <section id="gate-map-activity-popup-native-slot" data-card-layout className="gate-map-activity-card" aria-label={c("Gate activity", "Actividad del acceso")}
    data-station-id={stationId} data-site-id={siteId} data-site-name={siteName} data-gate-name={gateName}
    data-active={active === false ? "0" : "1"} data-latitude={latitude ?? ""} data-longitude={longitude ?? ""}
    data-historical={historical ? "1" : "0"} data-es={es ? "1" : "0"} data-activity={JSON.stringify(activity.data ?? null)}
    data-loading={activity.isPending ? "1" : "0"} data-error={activity.isError ? "1" : "0"} data-refreshing={activity.isFetching && !activity.isPending ? "1" : "0"}
    onMouseEnter={onEnter} onMouseLeave={onLeave} onFocusCapture={onEnter}
    onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) onLeave(); }}>
    {!gateEntryLayout && action}
    <CardHeading as="h3" icon={gateEntryLayout ? <LogIn aria-hidden="true" /> : undefined}>
      {gateEntryLayout ? c("Gate Entry", "Entrada de acceso") : c("Gate activity", "Actividad del acceso")}
    </CardHeading>
    <strong className="gate-map-activity-name">{siteName} · {gateName} · {manageWatch ? (
      <span className="gate-map-gate-status" data-active={active !== false}>{active === false ? c("Inactive", "Inactivo") : c("Active", "Activo")}</span>
    ) : <GateMapGateStatus stationId={stationId} siteId={siteId} userId={userId} membershipId={membershipId} active={active} historical={historical} es={es} onConfirmingChange={setChangingStatus} />}</strong>
    {manageWatch && <OperatingStatusControls key={operatingScope} stationId={stationId} siteId={siteId} scope={operatingScope} />}
    {!changingStatus&&<>
    <></>
    {historical && <></>}
    <p>{c("Snapshot", "Captura")}: {activity.data ? formatGateMapTime(activity.data.generatedAt) : ""}</p>
    <p>{activity.data ? activity.data.window === "24h" ? c("Last 24 hours", "Últimas 24 horas") : `${c("Since", "Desde")} ${formatGateMapTime(activity.data.startedAt)}` : ""}</p>
    <GateMapDirections latitude={latitude} longitude={longitude} es={es} />
    {counts}
    </>}
    {gateEntryLayout && action && <footer className="gate-map-popup-actions">{action}</footer>}
  </section>;
}
