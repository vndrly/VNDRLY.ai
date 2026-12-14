import { useGateSelectorOptions } from "@/hooks/use-gate-selector-options";
import { gateLocationLabel } from "@/lib/warwick-gate-label";
import { useId } from "react";
import { useLinkedGates } from "@/hooks/use-linked-gates";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/use-auth";
import { changeOverRequest } from "@/lib/change-over-api";
import { GateDropdown } from "./gate-dropdown";
import GateGpsSelector from "./gate-gps-selector";
import "./gate-dashboard.css";

type GateChoice = { id: string; name: string; siteId: number; partnerName?: string | null; active?: boolean; operational?: boolean; disabled?: boolean; topology?: { parentGateId?: string | null; parallelGateId?: string | null } | null };
export default function GateSiteGateSelect({ sites: suppliedSites, siteId, gate, onChange, gpsStatus = "unavailable", testId, history = false, showGps = true, gateOptions, additionalGateOptions, allOptionLabel, stationOnly = false, formatOptionLabel, showGateStatus = false }: {
  sites: { id: number; name: string; partnerName?: string | null }[];
  siteId: number;
  gate?: { id: string; name: string };
  onChange: (siteId: number, gateId: string) => void;
  gpsStatus?: "verified" | "mismatch" | "unavailable";
  testId?: string;
  history?: boolean;
  showGps?: boolean;
  gateOptions?: GateChoice[];
  additionalGateOptions?: GateChoice[];
  allOptionLabel?: string;
  stationOnly?: boolean;
  formatOptionLabel?: (siteName: string, stationName: string) => string;
  showGateStatus?: boolean;
}) {
  const { user } = useAuth();
  const sharedGateMenu = /^\/gate(?:\/change-over|\/map|\/history|\/shift-notes)?\/?$/.test(window.location.pathname);
  const discovery = useGateSelectorOptions(sharedGateMenu);
  const sites = sharedGateMenu ? discovery.data?.sites ?? [] : suppliedSites;
  const { t, i18n } = useTranslation();
  const es = i18n?.language?.startsWith("es"), gradientId = useId();
  const reportConnection = /^\/(?:site-security|gate(?:\/change-over)?)\/?$/.test(window.location.pathname);
  const link = useLinkedGates(siteId, gate?.id, reportConnection);
  // Saved linkage remains visible even when inactive gates are omitted from the live feed.
  const linked = !stationOnly && Boolean(link.data?.groupId);
  const selectedConnection = linked && !link.isError ? link.data?.gates?.find(row => row.id === gate?.id)?.connection ?? "unknown" : "unknown";
  const online = link.data?.gates?.filter(row => row.connection === "online").length ?? 0;
  const connectionText = selectedConnection === "online" ? (es ? "Caseta conectada" : "Booth connected") : selectedConnection === "offline" ? (es ? "Sin conexión reciente de caseta" : "No recent booth connection") : (es ? "Conexión de caseta desconocida" : "Booth connection unknown");
  const linkTitle = !linked ? (es ? "Sin accesos vinculados" : "No linked gates") : `${link.data?.name || (es ? "Accesos vinculados" : "Linked gates")} · ${connectionText} · ${online}/${link.data?.gates?.length ?? 0} ${es ? "conectados" : "connected"}`;
  const endpoint = selectedConnection === "online" ? "#22c55e" : "#9ca3af";
  const startpoint = selectedConnection === "online" ? "#f59e0b" : "#9ca3af";
  const label = `${t("changeOver.site")} | ${t("changeOver.gate")}`;
  const identity = [user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId];
  const incidentStatus = useQuery({
    queryKey: ["gate-dashboard-incident-status", ...identity],
    enabled: showGateStatus && Boolean(user?.userId),
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const response = await fetch(`${import.meta.env.BASE_URL.replace(/\/$/, "")}/api/safety/gate-incident-status`, { credentials: "include" });
      if (!response.ok) throw new Error("Could not load gate incident status");
      return await response.json() as { gateIds: string[] };
    },
  });
  const incidentGateIds = new Set(incidentStatus.data?.gateIds);
  const options = useQuery({
    queryKey: ["gate-site-gate-options", ...identity, history, ...(history ? sites.map(site => site.id) : showGateStatus ? ["include-inactive"] : [])],
    queryFn: async () => history ? { gates: (await Promise.all(sites.map(async site => {
      const result = await changeOverRequest<{ stations: { id: string; name: string }[] }>(`/stations?siteId=${site.id}&mode=history`);
      return result.stations.map(gate => ({ ...gate, siteId: site.id }));
    }))).flat() } : changeOverRequest<{ gates: GateChoice[] }>(showGateStatus ? "/map?includeInactive=true" : "/map"),
    enabled: !sharedGateMenu && gateOptions === undefined && sites.length > 0,
    retry: false,
  });
  const gates: GateChoice[] = [...(sharedGateMenu ? discovery.data?.gates ?? [] : gateOptions ?? options.data?.gates ?? [])];
  if (!sharedGateMenu) gates.unshift(...(additionalGateOptions ?? []).filter(row => !gates.some(gate => gate.id === row.id)));
  // Keep the current selection visible while the all-site choices are loading.
  if (gate && !gates.some(row => row.id === gate.id)) gates.push({ ...gate, siteId });
  const gateChoices = sites.flatMap(site => gates.filter(row => row.siteId === site.id).map(row => {
    const linkedChoice = Boolean(row.topology?.parentGateId || row.topology?.parallelGateId
      || gates.some(other => other.id !== row.id && (other.topology?.parentGateId === row.id || other.topology?.parallelGateId === row.id))
      || linked && link.data?.gates?.some(gate => gate.id === row.id));
    return {
      value: row.id,
      disabled: row.disabled || row.operational === false,
      status: showGateStatus ? incidentGateIds.has(row.id) ? "incident" as const : row.active === false ? "inactive" as const : "active" as const : undefined,
      label: formatOptionLabel?.(site.name, row.name) ?? (stationOnly || linkedChoice ? row.name : gateLocationLabel({ ...site, partnerName: site.partnerName ?? row.partnerName }, row, gates)),
    };
  }));
  const selector = <GateDropdown showStatus={showGateStatus} data-guidance-id="choose-gate" className="gate-dashboard-location-select" aria-label={label} data-testid={testId}
          disabled={sharedGateMenu && discovery.isPending}
          options={[{ value: "", label: allOptionLabel ?? t("changeOver.choose"), disabled: !allOptionLabel }, ...gateChoices]}
          value={gate ? gate.id : ""} onValueChange={value => {
            if (allOptionLabel && !value) { onChange(0, ""); return; }
            const selected = gates.find(row => row.id === value);
            if (selected && !selected.disabled && selected.operational !== false) onChange(selected.siteId, selected.id);
          }} />;
  return <div className="gate-dashboard-location-selectors gate-site-gate-select">
    <label className="space-y-1 text-sm font-medium">
      <span className="gate-site-gate-label">{label}</span>
      <span className="gate-linked-selector">
        {showGps ? <GateGpsSelector status={gpsStatus}>{selector}</GateGpsSelector> : selector}
        {gate && linked && <span className="gate-link-indicator" role="img" aria-label={linkTitle} title={linkTitle} data-testid="gate-link-indicator" data-connection={selectedConnection}>
          <svg viewBox="0 0 32 52" aria-hidden="true" focusable="false"><defs><linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={startpoint}/><stop offset="100%" stopColor={endpoint}/></linearGradient></defs><g transform="translate(32 0) scale(-1 1)"><path d="M 5 4 A 22 22 0 0 1 5 48" fill="none" stroke="#151719" strokeWidth="8" strokeLinecap="round"/><path d="M 5 4 A 22 22 0 0 1 5 48" fill="none" stroke={`url(#${gradientId})`} strokeWidth="5" strokeLinecap="round"/><path d="M 20 9 L 23 6 M 27 26 L 31 26 M 20 43 L 23 46" fill="none" stroke="currentColor" strokeWidth="1.5" opacity=".7"/></g></svg>
        </span>}
      </span>
    </label>
  </div>;
}
