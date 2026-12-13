import React, { useContext } from "react";
import { CompactSurfaceButtons } from "../work-hub/WorkHubMiniCardButton";
import { Text, View } from "react-native";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import { useColors } from "@/hooks/useColors";

export type GateLogView = "arrivals" | "on_site" | "departures" | "all";

const views: { key: GateLogView; label: string }[] = [
  { key: "on_site", label: "Checked In" },
  { key: "departures", label: "Checked Out" },
  { key: "all", label: "All" },
];

export default function GateLogFilterNative({ selected, onSelect }: { selected: GateLogView; onSelect: (view: GateLogView) => void }) {
  const { primary } = useColors();
  const compact = useContext(CompactSurfaceButtons);
  return <View accessibilityLabel="Gate activity filters" style={{ flexDirection: "row", gap: 8 }}>
    {views.map(view => <Pressable key={view.key} accessibilityRole="button" accessibilityState={{ selected: selected === view.key }} onPress={() => onSelect(view.key)}
      style={{ flex: 1, minHeight: compact ? 32 : 44, height: compact ? 32 : undefined, borderWidth: 1, borderColor: selected === view.key ? primary : "#626268", borderRadius: 8, backgroundColor: "#28282a", paddingHorizontal: 4, alignItems: "center", justifyContent: "center" }}>
      <Text numberOfLines={1} style={{ color: selected === view.key ? primary : "#b3b3b3", fontSize: compact ? 12 : 14, fontWeight: compact ? "400" : "600", fontFamily: compact ? "Inter_400Regular" : undefined }}>{view.label}</Text>
    </Pressable>)}
  </View>;
}
