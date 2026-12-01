import React, { useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { router } from "expo-router";
import { useAuth } from "@/hooks/use-auth";
import { useWorkHubHomeOperations } from "@/hooks/use-work-hub-home";
import { embeddedPageRoute } from "@/lib/embedded-page-route";
import { StandardDashboardCompactContext } from "@/components/gate/gate-dashboard-density";
import NativeWorkHubToday from "./NativeWorkHubToday";
import NativeWorkHubCommunications from "./NativeWorkHubCommunications";
import HomeWorkforce from "./HomeWorkforce";
import HomeDashboardTasks from "./HomeDashboardTasks";
import HomeCertificates from "./HomeCertificates";

function navigate(href: string) {
  if (!href.startsWith("/") || href.startsWith("//") || href.includes("\\")) return;
  const url = new URL(href, "https://work-hub.invalid");
  if (url.pathname === "/work-hub/tasks") url.pathname = "/work-hub/managed-crews";
  const safety = /^\/safety\/(\d+)$/.exec(url.pathname);
  const route = safety ? `/safety-event/${safety[1]}` : embeddedPageRoute(url.pathname + url.search + url.hash);
  if (route) router.push(route as never);
}

export default function NativeWorkHubDashboard() {
  const { user, activeMembership } = useAuth();
  const { width } = useWindowDimensions();
  const [viewportWidth, setViewportWidth] = useState<number>();
  const wide = (viewportWidth ?? width) >= 768;
  const { operations, gate } = useWorkHubHomeOperations();
  const hasGateRole = Boolean(user?.vendorId && (
    user.role === "admin" || user.role === "partner" || activeMembership?.role === "admin" ||
    ["gatekeeper", "gate_supervisor", "office", "both"].includes(user.vendorRole ?? "") ||
    (user.role === "vendor" && user.vendorRole == null)
  ));
  const gateEnabled = Boolean(user?.vendorId && gate);
  const showShifts = gateEnabled || (hasGateRole && !user?.managedSubcontractor && operations.isPending);
  const column = wide ? { flex: 1, minWidth: 0 } : undefined;
  const row = { flexDirection: wide ? "row" : "column", gap: 12 } as const;

  return <StandardDashboardCompactContext.Provider value={wide}><View testID="work-hub-native-dashboard" onLayout={event => setViewportWidth(event.nativeEvent.layout.width)}
    style={{ width: "100%", maxWidth: 1284, alignSelf: "center", paddingHorizontal: 2, paddingTop: wide ? 12 : 16, paddingBottom: 16, gap: 12 }}>
    <View style={row}>
      <View style={column}><NativeWorkHubToday onNavigate={navigate} inset={wide ? 30 : 0} /></View>
      <View style={column}><NativeWorkHubCommunications onNavigate={navigate} /></View>
    </View>
    <View style={row}>
      {showShifts && <View style={column}><HomeWorkforce enabled={gateEnabled} /></View>}
      <View style={column}><HomeDashboardTasks /></View>
      {wide && !showShifts && <View style={column} />}
    </View>
    <HomeCertificates viewportWidth={viewportWidth} />
  </View></StandardDashboardCompactContext.Provider>;
}
