import React, { useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { useAuth } from "@/hooks/use-auth";
import { useQueryClient } from "@tanstack/react-query";
import { StandardDashboardCompactContext } from "@/components/gate/gate-dashboard-density";
import { CommunicationsOverview } from "./NativeCommunicationsWorkspace";
import HomeDashboardTasks from "./HomeDashboardTasks";
import CreateTaskButton from "./CreateTaskButton";
import MyTasksCard from "./MyTasksCard";
import NativeCalendarPage from "./NativeCalendarPage";
import { useWorkHubFullscreen } from "./WorkHubFullscreen";
import { WorkHubProfileCard } from "@/app/(tabs)/profile";

export default function NativeWorkHubDashboard() {
  const { user } = useAuth();
  const fullscreen = useWorkHubFullscreen();
  const member = user?.availableMemberships?.find(m => m.id === user.activeMembershipId);
  const canManage = !user?.managedSubcontractor && (user?.role === "admin" || member?.role === "admin" || user?.vendorRole === "office" || user?.vendorRole === "both");
  const cache = useQueryClient();
  const { width } = useWindowDimensions();
  const [viewportWidth, setViewportWidth] = useState<number>();
  const wide = (viewportWidth ?? width) >= 768;
  const column = wide || fullscreen?.active ? { flex: 1, minWidth: 0 } : undefined;
  const row = { flexDirection: wide ? "row" : "column", gap: 12 } as const;

  return <StandardDashboardCompactContext.Provider value={true}><View testID="work-hub-native-dashboard" onLayout={event => setViewportWidth(event.nativeEvent.layout.width)}
    style={{ width: "100%", maxWidth: fullscreen?.active ? undefined : 1284, alignSelf: "center", paddingHorizontal: 2, paddingTop: fullscreen?.active ? 0 : wide ? 12 : 16, paddingBottom: fullscreen?.active ? 0 : 16, gap: 12 }}>
    <View style={fullscreen?.active ? { display: "none" } : undefined}><WorkHubProfileCard /></View>
    <View style={[row, fullscreen?.active && { display: fullscreen.active === "comms" ? "flex" : "none", height: fullscreen.height }]}>
      <View style={column}><CommunicationsOverview inline /></View>
    </View>
    <View style={[row, fullscreen?.active && { display: fullscreen.active === "calendar" ? "flex" : "none", height: fullscreen.height }]}>
      <View style={column}><NativeCalendarPage dashboard /></View>
    </View>
    <View style={[row, fullscreen?.active && { display: "none" }]}>
      <View style={column}><MyTasksCard /></View>
    </View>
    <View style={[row, fullscreen?.active && { display: "none" }]}>
      <View style={column}><HomeDashboardTasks webCard action={canManage?<CreateTaskButton onSaved={()=>cache.invalidateQueries({queryKey:["work-hub"]})}/>:undefined}/></View>
    </View>
  </View></StandardDashboardCompactContext.Provider>;
}
