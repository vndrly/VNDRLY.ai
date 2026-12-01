import React, { useEffect, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useColors } from "@/hooks/useColors";
import GateLogExportNative, { type GateLogExportFilters } from "./GateLogExportNative";
import { gateDashboardCardTitle, gateDashboardTitleIcon } from "./gate-dashboard-density";

export default function GateShiftNotesHeaderNative({ filters, search, onSearch }: {
  filters: GateLogExportFilters | null;
  search: string;
  onSearch: (search: string) => void;
}) {
  const { i18n } = useTranslation();
  const { primary } = useColors();
  const es = i18n.language?.startsWith("es");
  const [searchDraft, setSearchDraft] = useState(search);
  useEffect(() => { setSearchDraft(search); }, [search]);
  return <View style={{ gap: 12 }}>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 }}><Feather name="clipboard" size={20} color={primary} style={gateDashboardTitleIcon} /><Text accessibilityRole="header" style={gateDashboardCardTitle}>{es ? "Notas de turno" : "Shift Notes"}</Text></View>
      <GateLogExportNative filters={filters} disabled={!filters} reportKind="shift_notes" title={es ? "Notas de turno" : "Shift Notes"} />
    </View>
    <TextInput accessibilityLabel={es ? "Buscar notas" : "Search notes"} placeholder={es ? "Buscar notas" : "Search notes"} placeholderTextColor="#aaa" value={searchDraft} onChangeText={value => { setSearchDraft(value); onSearch(value); }} style={{ height: 36, borderWidth: 2, borderColor: primary, borderRadius: 18, backgroundColor: "#303236", paddingHorizontal: 12, fontSize: 14, color: "#ececec" }} />
  </View>;
}
