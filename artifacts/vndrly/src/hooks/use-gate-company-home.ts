import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { useGetVendor, getGetVendorQueryKey } from "@workspace/api-client-react";
import { useAuth } from "./use-auth";
import { forwardGeocode } from "@/lib/geocoding";
type Home = { address: string; center: [number, number] };
export function useGateCompanyHome(enabled: boolean): [number, number] | undefined {
 const { user } = useAuth();
 const vendorId = user?.vendorId ?? 0;
 const key = user && vendorId ? `gate-company-home:${user.userId}:${user.activeMembershipId}:${vendorId}` : null;
 const cached = useMemo(() => { try { const value = JSON.parse(sessionStorage.getItem(key ?? "") ?? "null") as Home | null; return value && Array.isArray(value.center) && value.center.length === 2 && value.center.every(Number.isFinite) && Math.abs(value.center[0]) <= 180 && Math.abs(value.center[1]) <= 90 ? value : null; } catch { return null; } }, [key]);
 const profile = useGetVendor(vendorId, { query: { queryKey: getGetVendorQueryKey(vendorId), enabled: enabled && Boolean(vendorId), staleTime: 300_000 } });
 const address = profile.data?.physicalAddress?.trim() ?? "";
 const home = useQuery({ queryKey: ["gate-company-home", key, address], enabled: enabled && Boolean(key && address),
 queryFn: async () => { const result = await forwardGeocode(address); return result ? { address, center: [result.longitude, result.latitude] as [number, number] } : null; },
 initialData: cached?.address === address ? cached : undefined, staleTime: Infinity, retry: false });
 useEffect(() => { if (key && home.data) { try { sessionStorage.setItem(key, JSON.stringify(home.data)); } catch {} } }, [key, home.data]);
 if (!enabled || !key || profile.isError) return undefined;
 if (profile.data && !address) return undefined;
 return home.data?.center ?? (!profile.data ? cached?.center : undefined);
}
