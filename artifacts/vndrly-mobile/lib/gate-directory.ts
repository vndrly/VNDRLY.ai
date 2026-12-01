import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { changeOverRequest } from "@/lib/change-over-api";
import { nativeGateSelectionKey } from "@/lib/gate-selection";

type Site = { id: number; name: string; latitude?: number | null; longitude?: number | null };
type Station = { id: string; name: string; latitude?: number | null; longitude?: number | null; geofenceRadiusM?: number; active?: boolean };

const discoveryCache = { staleTime: 5 * 60_000, retry: false } as const;

export function gateHistoryStationsOptions(scope: string, siteId: number) {
  return queryOptions({
    queryKey: ["gate-history-stations", scope, siteId],
    queryFn: () => changeOverRequest<{ stations: Station[] }>(`/stations?siteId=${siteId}&mode=history`),
    ...discoveryCache,
  });
}

export function useGateHistorySites(enabled = true) {
  const { user, activeMembershipId } = useAuth();
  const scope = nativeGateSelectionKey(user, activeMembershipId);
  return useQuery({
    queryKey: ["change-over-history-sites", scope],
    queryFn: () => changeOverRequest<{ sites: Site[] }>("/sites?mode=history"),
    enabled: enabled && Boolean(scope),
    ...discoveryCache,
  });
}

export function useGateDirectory(enabled = true) {
  const { user, activeMembershipId } = useAuth();
  const scope = nativeGateSelectionKey(user, activeMembershipId);
  const cache = useQueryClient();
  const sites = useGateHistorySites(enabled);
  const gates = useQuery({
    queryKey: ["gate-site-gate-history-options", scope, sites.data?.sites.map(site => site.id)],
    enabled: enabled && Boolean(scope) && sites.isSuccess,
    queryFn: async () => (await Promise.all((sites.data?.sites ?? []).map(async site => {
      const { stations } = await cache.fetchQuery(gateHistoryStationsOptions(scope, site.id));
      return stations.map(station => ({
        ...station,
        siteId: site.id,
        siteName: site.name,
        siteLatitude: site.latitude,
        siteLongitude: site.longitude,
      }));
    }))).flat(),
    ...discoveryCache,
  });
  return { sites, gates };
}
