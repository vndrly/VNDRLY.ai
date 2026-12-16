import React from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/use-auth";
import { changeOverRequest } from "@/lib/change-over-api";
import type { LiveCoverage } from "@/lib/gate-live-map";
import GateMapActivityPanelNative from "./GateMapActivityPanelNative";

/** The existing activity card reads its authorized coverage independently of the map. */
export default function GateSiteActivity({ stationId, onHandoff }: { stationId: string; onHandoff?: () => void }) {
  const { user, activeMembershipId } = useAuth();
  const { i18n } = useTranslation();
  const coverage = useQuery({
    queryKey: ["gate-coverage-map", user?.id, activeMembershipId, null],
    queryFn: () => changeOverRequest<LiveCoverage>("/coverage-map"),
    enabled: !!user?.vendorId, retry: false, staleTime: 10000, refetchInterval: 30000,
  });
  if (!user) return null;
  return <GateMapActivityPanelNative contentOnly gates={coverage.data?.gates ?? []} selectedGateId={stationId} userId={user.id}
    membershipId={activeMembershipId} es={i18n.language.startsWith("es")} loadingMap={coverage.isPending} mapError={coverage.isError} onHandoff={onHandoff} />;
}
