import { useQuery } from "@tanstack/react-query";
import { useAuth } from "./use-auth";
import { changeOverRequest } from "@/lib/change-over-api";
import type { GateActivityStation } from "@workspace/gate-booth";
export type GateSelectorSite = { id: number; name: string; supervisor: boolean; partnerName?: string | null; latitude?: number | null; longitude?: number | null };
export type GateSelectorGate = GateActivityStation & { latitude?: number | null; longitude?: number | null; geofenceRadiusM?: number; topology?: { parentGateId?: string | null; parallelGateId?: string | null } | null };
export function useGateSelectorOptions(enabled = true) {
 const { user } = useAuth();
 return useQuery({ queryKey: ["gate-selector-options-v1", user?.userId, user?.activeMembershipId, user?.vendorId, user?.partnerId],
 queryFn: async () => { const result = await changeOverRequest<{ sites: GateSelectorSite[]; gates: GateSelectorGate[] }>("/selector-options"); if (!Array.isArray(result.sites) || !Array.isArray(result.gates)) throw new Error("Invalid authorized gate choices"); return result; },
 enabled: enabled && Boolean(user?.userId), staleTime: 60_000, gcTime: 300_000,
 retry: (count, error) => count < 2 && ![401, 403, 404].includes((error as { status?: number }).status ?? 0),
 retryDelay: attempt => Math.min(250 * 2 ** attempt, 1000),
 refetchInterval: query => query.state.status === "error" && ![401, 403, 404].includes((query.state.error as { status?: number } | null)?.status ?? 0) ? 2000 : false });
}
