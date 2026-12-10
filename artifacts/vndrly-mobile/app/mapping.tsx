import React from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import AskVPttButton from "@/components/AskVPttButton";
import GateWebPage from "@/components/GateWebPage";
import SphereBackButton from "@/components/SphereBackButton";
import { pageBack } from "@/lib/page-back";
import { pageSideInset } from "@/lib/screen-insets";

export default function MappingScreen() {
  const { i18n } = useTranslation();
  const es = i18n.language?.startsWith("es");
  return (
    <View style={{ flex: 1, backgroundColor: "#3a3d42" }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: pageSideInset(16), paddingTop: 12, paddingBottom: 8 }}>
        <SphereBackButton size={40} onPress={() => pageBack()} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text accessibilityRole="header" style={{ color: "#ececec", fontSize: 24, lineHeight: 29, fontWeight: "700" }}>{es ? "Mapeo" : "Mapping"}</Text>
          <Text style={{ color: "#b3b3b3", fontSize: 13, lineHeight: 18 }}>{es ? "Sitios, accesos, personal y equipo." : "Sites, gates, staff, and equipment."}</Text>
        </View>
        <AskVPttButton logo testID="mapping-askv" />
      </View>
      <View style={{ flex: 1 }}>
        <GateWebPage path="/mapping" />
      </View>
    </View>
  );
}
