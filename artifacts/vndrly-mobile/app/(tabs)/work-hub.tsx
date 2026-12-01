import React, { useState } from "react";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import AuthedImage from "@/components/AuthedImage";
import GateWebPage from "@/components/GateWebPage";
import SphereBackButton from "@/components/SphereBackButton";
import WorkdayControls from "@/components/WorkdayControls";
import WorkHubHomeSearch from "@/components/work-hub/WorkHubHomeSearch";
import NativeWorkHubDashboard from "@/components/work-hub/NativeWorkHubDashboard";
import { useBrand } from "@/hooks/use-brand";
import { iosPageLayout } from "@/lib/ios-page-layout";
import { SCREEN_TOP_GAP } from "@/lib/screen-insets";
import { gateDashboardTitleIcon } from "@/components/gate/gate-dashboard-density";

export default function Page() {
  const brand = useBrand();
  const { i18n } = useTranslation();
  const { width } = useWindowDimensions();
  const [search, setSearch] = useState("");
  if (!iosPageLayout) return <GateWebPage path="/work-hub" />;

  const logo = brand.logoUrl ?? brand.logoSquareUrl;
  const es = i18n.language?.startsWith("es");
  const submitSearch = () => {
    const query = search.trim();
    if (query.length >= 2) router.push(`/work-hub/search?q=${encodeURIComponent(query)}`);
  };
  return (
    <ScrollView testID="work-hub-page-scroll" style={{ flex: 1, backgroundColor: "#3a3d42" }} keyboardShouldPersistTaps="handled">
      <View style={{ backgroundColor: "#3a3d42", paddingHorizontal: 2, paddingTop: SCREEN_TOP_GAP, gap: 12 }}>
        <View testID="work-hub-native-header" style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}>
            <SphereBackButton size={40} accessibilityLabel={es ? "Atrás" : "Back"} onPress={() => router.canGoBack() ? router.back() : router.replace("/")} />
            <Feather name="briefcase" size={20} color={brand.primary} style={gateDashboardTitleIcon} />
            <Text accessibilityRole="header" numberOfLines={1} style={{ flexShrink: 1, color: "#ececec", fontFamily: "Inter_700Bold", fontSize: 20, fontWeight: "700" }}>Work Hub</Text>
          </View>
          <WorkHubHomeSearch width={Math.min(320, Math.round(width * 0.32))} color={brand.primary}
            label={es ? "Buscar en Work Hub" : "Search Work Hub"} submitLabel={es ? "Enviar búsqueda" : "Submit search"}
            value={search} onChangeText={setSearch} onSubmit={submitSearch} />
        </View>
        <View testID="work-hub-native-workday">
          <WorkdayControls webCard showSyncLabels={false} centerControl={logo ? (
            <AuthedImage uri={logo} accessibilityLabel={brand.name ?? undefined} resizeMode="contain" style={{ width: "100%", height: 44 }} />
          ) : undefined} />
        </View>
      </View>
      <NativeWorkHubDashboard />
    </ScrollView>
  );
}
