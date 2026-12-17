import React, { useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { StandardDashboardCompactContext } from "@/components/gate/gate-dashboard-density";
import { CommunicationsOverview } from "./NativeCommunicationsWorkspace";
import NativeSiteAwarenessCard from "./NativeSiteAwarenessCard";
import NativeCalendarPage from "./NativeCalendarPage";
import { useWorkHubFullscreen } from "./WorkHubFullscreen";

export default function NativeWorkHubDashboard() {
  const fullscreen = useWorkHubFullscreen();
  const { width } = useWindowDimensions();
  const [viewportWidth, setViewportWidth] = useState<number>();
  const wide = (viewportWidth ?? width) >= 768;
  const column = wide || fullscreen?.active ? { flex: 1, minWidth: 0 } : undefined;
  const row = { flexDirection: wide ? "row" : "column", gap: 12 } as const;

  return <StandardDashboardCompactContext.Provider value={true}><View testID="work-hub-native-dashboard" onLayout={event => setViewportWidth(event.nativeEvent.layout.width)}
    style={{ width: "100%", maxWidth: fullscreen?.active ? undefined : 1284, alignSelf: "center", paddingHorizontal: 8, paddingTop: fullscreen?.active ? 0 : 12, paddingBottom: fullscreen?.active ? 0 : 8, gap: 12 }}>
    <View style={[row, fullscreen?.active && { display: fullscreen.active === "awareness" ? "flex" : "none", height: fullscreen.height }]}><View style={column}><NativeSiteAwarenessCard /></View></View>
    <View style={[row, fullscreen?.active && { display: fullscreen.active === "comms" ? "flex" : "none", height: fullscreen.height }]}>
      <View style={column}><CommunicationsOverview inline /></View>
    </View>
    <View style={[row, fullscreen?.active && { display: fullscreen.active === "calendar" ? "flex" : "none", height: fullscreen.height }]}>
      <View style={column}><NativeCalendarPage dashboard /></View>
    </View>
  </View></StandardDashboardCompactContext.Provider>;
}
