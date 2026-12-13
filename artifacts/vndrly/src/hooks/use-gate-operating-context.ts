import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "./use-auth";
import { changeOverRequest } from "@/lib/change-over-api";
import {
  readGateSelection,
  saveGateSelection,
  useGateSelection,
} from "@/lib/gate-selection";
import { gateReadWithOfflineFallback } from "@/lib/gate-offline-store";
import { useGateCachedRead } from "./use-gate-cached-read";
export function useGateOperatingContext() {
  const { user } = useAuth();
  const viewing = useGateSelection(user);
  const query = useQuery({
    queryKey: [
      "gate-operating-context",
      user?.userId,
      user?.activeMembershipId,
      user?.vendorId,
      user?.partnerId,
    ],
    queryFn: async () => {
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
      // No connection: the gate this computer last operated keeps recording. The server rechecks access when the records upload.
      return user ? gateReadWithOfflineFallback(user, "gate.operating", read) : read();
    },
    // Runs with no connection too, so the kept copy can answer.
    networkMode: "always",
    enabled: !!user?.userId,
    refetchInterval: 10000,
    retry: false,
  });
  useGateCachedRead("gate.operating",["gate-operating-context",user?.userId,user?.activeMembershipId,user?.vendorId,user?.partnerId]);
  const operating = query.data?.operatingGate ?? null;
  useEffect(() => {
    if (operating && !readGateSelection(user))
      saveGateSelection(user, operating.siteId, operating.stationId);
  }, [
    operating?.siteId,
    operating?.stationId,
    user?.userId,
    user?.activeMembershipId,
  ]);
  return {
    ...query,
    operating,
    viewing,
    myGate: () => {
      if (operating)
        saveGateSelection(user, operating.siteId, operating.stationId);
    },
    canOperate: (siteId?: number, stationId?: string) =>
      !query.isError &&
      // Background polls never disable an already confirmed gate; saves recheck on the server.
      !!operating &&
      operating.siteId === siteId &&
      operating.stationId === stationId,
  };
}
