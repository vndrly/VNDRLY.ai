import React, { useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { router } from "expo-router";
import { embeddedPageRoute } from "@/lib/embedded-page-route";
import { useAuth } from "@/hooks/use-auth";
import { useQueryClient } from "@tanstack/react-query";
import { StandardDashboardCompactContext } from "@/components/gate/gate-dashboard-density";
import NativeWorkHubCommunications from "./NativeWorkHubCommunications";
import HomeDashboardTasks from "./HomeDashboardTasks";
import TaskAssignment from "./TaskAssignment";

function navigate(href: string) {
  if (!href.startsWith("/") || href.startsWith("//") || href.includes("\\")) return;
  const url = new URL(href, "https://work-hub.invalid");
  if (url.pathname === "/work-hub/tasks") url.pathname = "/work-hub/managed-crews";
  const safety = /^\/safety\/(\d+)$/.exec(url.pathname);
  const route = safety ? `/safety-event/${safety[1]}` : embeddedPageRoute(url.pathname + url.search + url.hash);
  if (route) router.push(route as never);
}

export default function NativeWorkHubDashboard() {
  const { user } = useAuth();
  const member = user?.availableMemberships?.find(m => m.id === user.activeMembershipId);
  const canManage = !user?.managedSubcontractor && (user?.role === "admin" || member?.role === "admin" || user?.vendorRole === "office" || user?.vendorRole === "both");
  const cache = useQueryClient();
  const { width } = useWindowDimensions();
  const [viewportWidth, setViewportWidth] = useState<number>();
  const wide = (viewportWidth ?? width) >= 768;
  const column = wide ? { flex: 1, minWidth: 0 } : undefined;
  const row = { flexDirection: wide ? "row" : "column", gap: 12 } as const;

  return <StandardDashboardCompactContext.Provider value={wide}><View testID="work-hub-native-dashboard" onLayout={event => setViewportWidth(event.nativeEvent.layout.width)}
    style={{ width: "100%", maxWidth: 1284, alignSelf: "center", paddingHorizontal: 2, paddingTop: wide ? 12 : 16, paddingBottom: 16, gap: 12 }}>
    <View style={row}>
      <View style={column}><NativeWorkHubCommunications onNavigate={navigate} /></View>
    </View>
    <View style={row}>
      <View style={column}><HomeDashboardTasks webCard action={canManage?<TaskAssignment tasksOnly miniCardTrigger onSaved={()=>cache.invalidateQueries({queryKey:["work-hub"]})}/>:undefined}/></View>
    </View>
  </View></StandardDashboardCompactContext.Provider>;
}
