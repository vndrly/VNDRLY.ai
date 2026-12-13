import React from "react";
import { Text, View, useWindowDimensions } from "react-native";
import SphereBackButton from "@/components/SphereBackButton";
import { useTranslation } from "react-i18next";

export type GateLogPages = { start: number; end: number; total: number; page: number; lastPage: number };

export default function GateLogPagesNative({ pages, onPrevious, onNext, exportControl }: { exportControl?: React.ReactNode; pages: GateLogPages; onPrevious: () => void; onNext: () => void }) {
  const {width}=useWindowDimensions();
  const { i18n } = useTranslation();
  const es = i18n.language.startsWith("es");
  return <View accessibilityLabel={es ? "Páginas del registro de acceso" : "Gate Log pages"} style={{ marginHorizontal: -10, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: "#3a3a3a", paddingTop: 12 }}>
    <SphereBackButton direction="left" size={32} accessibilityLabel={es ? "Registros anteriores" : "Previous records"} disabled={pages.page <= 0} onPress={onPrevious} />
    <Text accessibilityRole="text" style={{ position:"absolute", left:32, right:32, bottom:0, height:32, lineHeight:32, minWidth: 0, color: "#b3b3b3", fontFamily: "Inter_400Regular", fontSize: 12, fontWeight: "400", textAlign: "center" }}>{pages.start}–{pages.end} {es ? "de" : "of"} {pages.total}{width>=480 ? ` ${es ? "registros" : "Records"}` : ""}</Text>
    <View style={{flexDirection:"row",alignItems:"center",gap:8}}>{exportControl}<SphereBackButton direction="right" size={32} accessibilityLabel={es ? "Registros siguientes" : "Next records"} disabled={pages.page >= pages.lastPage} onPress={onNext} /></View>
  </View>;
}
