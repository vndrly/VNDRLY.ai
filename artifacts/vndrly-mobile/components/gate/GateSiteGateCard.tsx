import GateConnectionIndicator from "./GateConnectionIndicator";
import React, { type ReactNode } from "react";
import { View } from "react-native";
import { useColors } from "@/hooks/useColors";

export default function GateSiteGateCard({ children }: { children: ReactNode }) {
  const { primary } = useColors();
  return <View testID="gate-site-selector-card" style={{ alignItems: "center", justifyContent: "center", minHeight: 84.4, paddingHorizontal: 56, paddingTop: 10, paddingBottom: 8, borderWidth: 2, borderColor: primary, borderRadius: 12, backgroundColor: "#242426" }}>
    <View testID="gate-site-selector-center" style={{ width:"100%", maxWidth:375, minWidth:0 }}>{children}</View>
    <View style={{position:"absolute",right:8,top:0,bottom:0,justifyContent:"center",width:33}}><GateConnectionIndicator /></View>
  </View>;
}
