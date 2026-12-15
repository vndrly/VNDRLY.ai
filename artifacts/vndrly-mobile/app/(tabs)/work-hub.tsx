import React from "react";
import { ScrollView, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import AskVPttButton from "@/components/AskVPttButton";
import GateWebPage from "@/components/GateWebPage";
import SphereBackButton from "@/components/SphereBackButton";
import WorkdayControls from "@/components/WorkdayControls";
import NativeWorkHubDashboard from "@/components/work-hub/NativeWorkHubDashboard";
import { useBrand } from "@/hooks/use-brand";
import { iosPageLayout } from "@/lib/ios-page-layout";
import { SCREEN_TOP_GAP } from "@/lib/screen-insets";
import { gateDashboardTitleIcon } from "@/components/gate/gate-dashboard-density";
import { WorkHubFullscreenProvider, useWorkHubFullscreen } from "@/components/work-hub/WorkHubFullscreen";

export default function Page() {
  if (!iosPageLayout) return <GateWebPage path="/work-hub" />;
  return <WorkHubFullscreenProvider><NativeWorkHubPage /></WorkHubFullscreenProvider>;
}

function NativeWorkHubPage() {
  const brand = useBrand();
  const { i18n } = useTranslation();
  const fullscreen = useWorkHubFullscreen()?.active;

  const es = i18n.language?.startsWith("es");
  return (
    <ScrollView testID="work-hub-page-scroll" scrollEnabled={!fullscreen} style={{ flex: 1, backgroundColor: "#3a3d42" }} keyboardShouldPersistTaps="handled">
      <View style={{ display: fullscreen ? "none" : "flex", backgroundColor: "#3a3d42", paddingHorizontal: 2, paddingTop: SCREEN_TOP_GAP, gap: 12 }}>
        <View testID="work-hub-native-header" style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}>
            <SphereBackButton size={40} accessibilityLabel={es ? "Atrás" : "Back"} onPress={() => router.canGoBack() ? router.back() : router.replace("/")} />
            <Feather name="briefcase" size={20} color={brand.primary} style={gateDashboardTitleIcon} />
            <Text accessibilityRole="header" numberOfLines={1} style={{ flexShrink: 1, color: "#ececec", fontFamily: "Inter_700Bold", fontSize: 20, fontWeight: "700" }}>Workhub Dashboard</Text>
          </View>
          <View style={{ flexShrink: 0 }}><AskVPttButton logo testID="work-hub-askv" /></View>
        </View>
        <View testID="work-hub-native-workday">
          <WorkdayControls webCard showSyncLabels={false} />
        </View>
      </View>
      <NativeWorkHubDashboard />
    </ScrollView>
  );
}
