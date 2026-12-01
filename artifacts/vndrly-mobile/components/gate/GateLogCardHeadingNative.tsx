import React from "react";
import { Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { gateDashboardCardTitle, gateDashboardTitleIcon } from "./gate-dashboard-density";

export default function GateLogCardHeadingNative({ title }: { title: string }) {
  const { primary } = useColors();
  return <View style={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: 4, flexDirection: "row", alignItems: "center", gap: 8 }}>
    <Feather name="map-pin" color={primary} size={20} style={gateDashboardTitleIcon} />
    <Text accessibilityRole="header" style={gateDashboardCardTitle}>{title}</Text>
  </View>;
}
