import React, { useEffect, useState } from "react";
import { View, Text } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { GateArrival } from "@workspace/api-zod";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { gateArrivalsApi } from "@/lib/gate-arrivals-api";
import { gateLogMatches } from "@/lib/gate-activity-visits";
import WorkHubMiniCardButton from "./work-hub/WorkHubMiniCardButton";
export default function GateArrivalsCard({
  siteId,
  onReview,
  search = "",
}: {
  siteId: number | null;
  onReview: (arrival: GateArrival) => void;
  search?: string;
}) {
  const { user, activeMembershipId } = useAuth(),
    { t } = useTranslation(),
    colors = useColors();
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [siteId, activeMembershipId, search]);
  const q = useQuery({
    queryKey: ["gate-arrivals", user?.id, activeMembershipId, siteId],
    queryFn: () => gateArrivalsApi.list(siteId!),
    enabled: !!siteId,
    refetchInterval: 15000,
    retry: false,
  });
  const rows = (q.data?.arrivals ?? []).filter((row) => gateLogMatches(search, [row.driverName, row.companyName, row.vehicleLabel])),
    last = Math.max(0, Math.ceil(rows.length / 25) - 1),
    current = Math.min(page, last);
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "600" }}>
        {t("gateArrivalReview.title")}
      </Text>
      {q.isError ? (
        <Text accessibilityRole="alert" style={{ color: colors.foreground, fontSize: 13 }}>
          {t("gateArrivalReview.failed")}
        </Text>
      ) : q.isLoading ? (
        <Text style={{ color: colors.foreground, fontSize: 13 }}>{t("common.loading")}</Text>
      ) : rows.length === 0 ? (
        <Text style={{ color: "#aaa", fontSize: 13 }}>
          {t("gateArrivalReview.empty")}
        </Text>
      ) : (
        rows.slice(current * 25, (current + 1) * 25).map((row) => (
          <View key={row.id} style={{ flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: "rgba(255,255,255,0.2)", borderRadius: 8, backgroundColor: "#27272a", paddingHorizontal: 10, paddingVertical: 8 }}>
            <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
              <Text style={{ color: "#f4f4f4", fontSize: 14, fontWeight: "700" }}>{row.driverName}</Text>
              <Text style={{ color: "#d8d8d8", fontSize: 12 }}>
                {row.companyName} · {row.vehicleLabel}
              </Text>
              <Text style={{ color: "#d8d8d8", fontSize: 12 }}>
                {row.destinationName} · #{row.ticketNumber}
              </Text>
            </View>
            <WorkHubMiniCardButton onPress={() => onReview(row)}>
              {t("gateArrivalReview.review")}
            </WorkHubMiniCardButton>
          </View>
        ))
      )}
      {rows.length > 25 && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <WorkHubMiniCardButton
            disabled={current === 0}
            onPress={() => setPage(current - 1)}
          >
            {t("common.previous", { defaultValue: "Previous" })}
          </WorkHubMiniCardButton>
          <Text style={{ color: colors.foreground }}>
            {current * 25 + 1}-{Math.min((current + 1) * 25, rows.length)} /{" "}
            {rows.length}
          </Text>
          <WorkHubMiniCardButton
            disabled={current === last}
            onPress={() => setPage(current + 1)}
          >
            {t("common.next", { defaultValue: "Next" })}
          </WorkHubMiniCardButton>
        </View>
      )}
      {q.data?.truncated && (
        <Text style={{ color: colors.foreground, fontSize: 12 }}>
          {t("gateArrivalReview.truncated")}
        </Text>
      )}
    </View>
  );
}
