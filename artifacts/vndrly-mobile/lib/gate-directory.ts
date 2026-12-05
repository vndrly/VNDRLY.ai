import { queryOptions, useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { changeOverRequest } from "@/lib/change-over-api";
import { nativeGateSelectionKey } from "@/lib/gate-selection";
import type { GateActivityStation } from "@workspace/gate-booth";

type Site = { id: number; name: string; supervisor: boolean; latitude?: number | null; longitude?: number | null };
type Station = Omit<GateActivityStation, "siteId"> & { latitude?: number | null; longitude?: number | null; geofenceRadiusM?: number };

const discoveryCache = { staleTime: 5 * 60_000, retry: false } as const;

export function gateHistoryStationsOptions(scope: string, siteId: number) {
  return queryOptions({
    queryKey: ["gate-history-stations", scope, siteId],
    queryFn: () => changeOverRequest<{ stations: Station[] }>(`/stations?siteId=${siteId}&mode=history`),
    ...discoveryCache,
  });
}

export function useGateSelectorOptions(enabled = true) {
 const {user,activeMembershipId}=useAuth();
 const scope=nativeGateSelectionKey(user,activeMembershipId);
 return useQuery({queryKey:["native-gate-selector-options-v1",scope],enabled:enabled&&Boolean(scope),staleTime:60000,gcTime:300000,retry:false,queryFn:async()=>{
  const result=await changeOverRequest<{sites:Site[];gates:(Station&{siteId:number})[]}>("/selector-options");
  if(!Array.isArray(result.sites)||!Array.isArray(result.gates))throw new Error("Invalid authorized gate choices");
  return result;
 }});
}
export function useGateHistorySites(enabled = true) {
 const query=useGateSelectorOptions(enabled);
 return {...query,data:query.data?{sites:query.data.sites}:undefined};
}
export function useGateDirectory(enabled = true) {
 const query=useGateSelectorOptions(enabled);
 const sites=query.data?.sites;
 const gates=query.data?.gates.map(station=>{const site=sites?.find(site=>site.id===station.siteId);return {...station,siteName:site?.name??"",siteLatitude:site?.latitude,siteLongitude:site?.longitude};});
 return {sites:{...query,data:sites?{sites}:undefined},gates:{...query,data:gates}};
}
