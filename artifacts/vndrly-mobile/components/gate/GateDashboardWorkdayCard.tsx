import React, { useEffect, useState } from "react";
import * as Location from "expo-location";
import { Text, View } from "react-native";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/use-auth";
import { changeOverRequest } from "@/lib/change-over-api";
import WorkdayControls from "@/components/WorkdayControls";
import GateSiteGateSelect from "@/components/GateSiteGateSelect";

export default function GateDashboardWorkdayCard({ siteId, stationId, gateName, onSelection, onShiftChange }: {
  siteId: number;
  stationId: string;
  gateName: string;
  onSelection: (siteId: number, stationId: string) => void;
  onShiftChange: (active: boolean) => void;
}) {
  const { user, activeMembershipId } = useAuth();
  const { i18n } = useTranslation();
  const sites = useQuery({
    queryKey: ["gate-native-workday-sites", user?.id, activeMembershipId],
    queryFn: () => changeOverRequest<{ sites: { id: number; name: string }[] }>("/sites"),
    enabled: Boolean(user),
    retry: (count, error) => count < 2 && !(error as { status?: number }).status,
    staleTime: 30000,
  });
  const [origin, setOrigin] = useState<{ latitude: number; longitude: number } | null>(null);
  useEffect(() => {
    let cancelled = false;
    let subscription: { remove: () => void } | null = null;
    void (async () => {
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (cancelled || permission.status !== "granted") return;
        subscription = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, distanceInterval: 8 }, position => {
          if (!cancelled) setOrigin({ latitude: position.coords.latitude, longitude: position.coords.longitude });
        });
      } catch {
        if (!cancelled) setOrigin(null);
      }
    })();
    return () => {
      cancelled = true;
      // In a browser the location watch cannot be removed and throws; that must not take the screen down.
      try { subscription?.remove(); } catch {}
    };
  }, []);
  return <WorkdayControls webCard onShiftChange={onShiftChange} watchControl={
    <View style={{ width: "100%", maxWidth: 394, paddingBottom: 9 }}>
      {sites.isPending && <Text accessibilityLiveRegion="polite" style={{ color: "#ececec" }}>{i18n.language?.startsWith("es") ? "Cargando sitios…" : "Loading sites…"}</Text>}
      <GateSiteGateSelect
        compact
        allOptionLabel={i18n.language?.startsWith("es") ? "Todos los accesos" : "All gates"}
        sites={sites.data?.sites ?? []}
        siteId={siteId}
        gate={stationId ? { id: stationId, name: gateName } : undefined}
        origin={origin ?? undefined}
        onChange={onSelection}
      />
    </View>
  } />;
}
