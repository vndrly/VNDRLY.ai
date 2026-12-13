import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "./use-auth";
import { changeOverRequest } from "@/lib/change-over-api";
import { useGateSelection } from "@/lib/gate-selection";
import { assignedReadWithOfflineFallback } from "@/lib/native-assigned-cache";
import { OFFLINE_SIGN_IN_MS } from "@/lib/offline-sign-in";
import { useGateCachedRead } from "./use-gate-cached-read";
export function useGateOperatingContext(enabled = true) {
  const { user, activeMembershipId } = useAuth();
  const view = useGateSelection(user, activeMembershipId);
  const query = useQuery({
    queryKey: [
      "gate-operating-context",
      user?.id,
      activeMembershipId,
      user?.vendorId,
      user?.partnerId,
    ],
    queryFn: () => {
      const read = () =>
        changeOverRequest<{
          operatingGate: {
            siteId: number;
            stationId: string;
            siteName: string;
            gateName: string;
          } | null;
          reason: string | null;
        }>("/operating-context");
      // No connection: the gate this device last operated keeps recording. The server rechecks access when the records upload.
      return user
        ? assignedReadWithOfflineFallback(user, "gate.operating", read, OFFLINE_SIGN_IN_MS)
        : read();
    },
    enabled: enabled && !!user?.id,
    refetchInterval: 10000,
    retry: false,
  });
  useGateCachedRead(enabled?"gate.operating":null,["gate-operating-context",user?.id,activeMembershipId,user?.vendorId,user?.partnerId]);
  const operating = query.data?.operatingGate ?? null;
  useEffect(() => {
    if (enabled && operating && !view.selection)
      view.save(operating.siteId, operating.stationId);
  }, [enabled, operating?.siteId, operating?.stationId, view.selection]);
  return {
    ...query,
    operating,
    myGate: () => {
      if (operating) view.save(operating.siteId, operating.stationId);
    },
    canOperate: (siteId?: number | null, stationId?: string) =>
      enabled && !query.isError &&
      // Keep the confirmed gate usable during background polls; writes recheck on the server.
      !!operating &&
      operating.siteId === siteId &&
      operating.stationId === stationId,
    /** The last confirmed answer, shared by display and the server-validated save path. */
    holdsGate: (siteId?: number | null, stationId?: string) =>
      enabled && !query.isError &&
      !!operating &&
      operating.siteId === siteId &&
      operating.stationId === stationId,
    /** A spoken submit uses the last confirmed scope without waiting for a background poll. */
    settled: async () => {
      const { data, isError } = query;
      const gate = enabled && !isError ? data?.operatingGate ?? null : null;
      return {
        operating: gate,
        canOperate: (siteId?: number | null, stationId?: string) =>
          !!gate && gate.siteId === siteId && gate.stationId === stationId,
      };
    },
  };
}
