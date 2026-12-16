import {ProfileScrollHost} from '@/components/profile/ProfileScrollHost';
import React,{useRef} from "react";
import { ScrollView, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import GateWebPage from "@/components/GateWebPage";
import SphereBackButton from "@/components/SphereBackButton";
import WorkdayControls from "@/components/WorkdayControls";
import NativeWorkHubDashboard from "@/components/work-hub/NativeWorkHubDashboard";
import { useBrand } from "@/hooks/use-brand";
import { iosPageLayout } from "@/lib/ios-page-layout";
import { SCREEN_TOP_GAP } from "@/lib/screen-insets";
import { gateDashboardTitleIcon } from "@/components/gate/gate-dashboard-density";
import { WorkHubFullscreenProvider, useWorkHubFullscreen } from "@/components/work-hub/WorkHubFullscreen";
import AuthedImage from "@/components/AuthedImage";
import { useAuth } from "@/hooks/use-auth";

export default function Page() {
  const { user } = useAuth();
  if (!iosPageLayout) return <GateWebPage path="/work-hub" />;
  return <WorkHubFullscreenProvider key={JSON.stringify([user?.id,user?.activeMembershipId,user?.vendorId,user?.partnerId])}><NativeWorkHubPage /></WorkHubFullscreenProvider>;
}

function NativeWorkHubPage() {
  const pageScroll=useRef<ScrollView>(null);
  const brand = useBrand();
  const companyLogo=brand.logoUrl||brand.logoSquareUrl;
  const { i18n } = useTranslation();
  const frame = useWorkHubFullscreen(), fullscreen = frame?.active;

  const es = i18n.language?.startsWith("es");
  return (
    <ProfileScrollHost.Provider value={pageScroll}><ScrollView ref={pageScroll} testID="work-hub-page-scroll" scrollEnabled={!fullscreen} style={{ flex: 1, backgroundColor: "#3a3d42" }} keyboardShouldPersistTaps="handled">
      <View style={{ display: fullscreen ? "none" : "flex", backgroundColor: "#3a3d42", paddingHorizontal: 2, paddingTop: SCREEN_TOP_GAP, gap: 12 }}>
        <View testID="work-hub-native-header" style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}>
            <SphereBackButton size={40} accessibilityLabel={es ? "Atrás" : "Back"} onPress={() => router.canGoBack() ? router.back() : router.replace("/")} />
            <Feather name="briefcase" size={20} color={brand.primary} style={gateDashboardTitleIcon} />
            <Text accessibilityRole="header" numberOfLines={1} style={{ flexShrink: 1, color: "#ececec", fontFamily: "Inter_700Bold", fontSize: 24, lineHeight:29, letterSpacing:-0.6, fontWeight: "700" }}>Workhub Dashboard</Text>
          </View>
          <View accessibilityLiveRegion="polite" style={{flexShrink:0,flexDirection:"row",alignItems:"center",gap:6,borderWidth:2,borderColor:brand.primary,borderRadius:8,paddingHorizontal:12,minHeight:36}}><Feather name="message-square" size={16} color="#ececec"/><Text style={{color:"#ececec",fontFamily:"Inter_700Bold",fontSize:14}}>{frame?.unread ?? "…"} New Messages</Text></View>
        </View>
        <View testID="work-hub-native-workday">
          <WorkdayControls webCard showSyncLabels={false} centerControl={companyLogo ? <AuthedImage uri={companyLogo} accessibilityLabel={brand.name??""} style={{width:150,height:44}} resizeMode="contain" fallback={brand.logoSquareUrl&&brand.logoSquareUrl!==companyLogo?<AuthedImage uri={brand.logoSquareUrl} accessibilityLabel={brand.name??""} style={{width:150,height:44}} resizeMode="contain"/>:undefined} /> : undefined} />
        </View>
      </View>
      <NativeWorkHubDashboard />
    </ScrollView></ProfileScrollHost.Provider>
  );
}
