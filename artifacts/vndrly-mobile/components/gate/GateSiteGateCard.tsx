import React, { type ReactNode } from "react";
import { View } from "react-native";
import { useColors } from "@/hooks/useColors";

export default function GateSiteGateCard({ children }: { children: ReactNode }) {
  const { primary } = useColors();
  return <View testID="gate-site-selector-card" style={{ alignItems: "center", minHeight: 84.4, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 8, borderWidth: 2, borderColor: primary, borderRadius: 12, backgroundColor: "#242426" }}>
    <View style={{ width: "100%", maxWidth: 394 }}>{children}</View>
  </View>;
}
