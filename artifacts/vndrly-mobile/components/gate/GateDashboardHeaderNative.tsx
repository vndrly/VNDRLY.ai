import React from "react";
import { Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import AskVPttButton from "@/components/AskVPttButton";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import SphereBackButton from "@/components/SphereBackButton";
import StatusShield from "@/components/StatusShield";
import { pageBack } from "@/lib/page-back";
import { iosPageLayout } from "@/lib/ios-page-layout";
import { useColors } from "@/hooks/useColors";

export function GateReportIncidentButton({ onPress }: { onPress: () => void }) {
  const { primary } = useColors();
  return <ProfileMiniCardButton inHeader numberOfLines={1} borderColor={primary} accessibilityLabel="Report incident" icon={<StatusShield status="red" label="" />} onPress={onPress}>Report incident</ProfileMiniCardButton>;
}

export default function GateDashboardHeaderNative({ title, onReport }: { title: string; onReport: () => void }) {
  const { primary } = useColors();
  return <View style={{ gap: 4 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <SphereBackButton onPress={() => pageBack()} size={40} style={iosPageLayout ? { alignSelf: "flex-start" } : undefined} />
      <Feather name="grid" color={primary} size={20} />
      <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ color: "#ececec", fontFamily: "Inter_700Bold", fontSize: 20, fontWeight: "700", flex: 1, minWidth: 0 }}>{title}</Text>
      <View style={{ flexShrink: 0 }}>{iosPageLayout ? <AskVPttButton logo testID="gate-dashboard-askv" /> : <GateReportIncidentButton onPress={onReport} />}</View>
    </View>
  </View>;
}
