import React, { useEffect, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useColors } from "@/hooks/useColors";
import GateSiteGateSelect from "@/components/GateSiteGateSelect";
import GateLogExportNative, { type GateLogExportFilters } from "./GateLogExportNative";
import type { GateShiftNotesGate } from "./GateShiftNotesListNative";

export default function GateShiftNotesHeaderNative({ sites, gates, siteId, gateId, gateName, filters, search, origin, onSelect, onSearch }: {
  sites: { id: number; name: string }[];
  gates: GateShiftNotesGate[];
  siteId: number;
  gateId: string;
  gateName: string;
  filters: GateLogExportFilters | null;
  search: string;
  origin?: { latitude: number; longitude: number } | null;
  onSelect: (siteId: number, gateId: string) => void;
  onSearch: (search: string) => void;
}) {
  const { i18n } = useTranslation();
  const { primary } = useColors();
  const es = i18n.language?.startsWith("es");
  const [searchDraft, setSearchDraft] = useState(search);
  useEffect(() => { setSearchDraft(search); }, [search]);
  return <View style={{ gap: 12 }}>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 }}><Feather name="clipboard" size={20} color={primary} /><Text accessibilityRole="header" style={{ color: "#f4f4f4", fontWeight: "700", fontSize: 18 }}>{es ? "Notas de turno" : "Shift Notes"}</Text></View>
      <GateLogExportNative filters={filters} disabled={!filters} reportKind="shift_notes" title={es ? "Notas de turno" : "Shift Notes"} />
    </View>
    <View style={{ alignSelf: "center", width: "100%", maxWidth: 394 }}><GateSiteGateSelect wide sites={sites} siteId={siteId} gate={gateId ? { id: gateId, name: gateName } : undefined} allOptionLabel={es ? "Todos los accesos" : "All gates"} origin={origin} gpsLabel={!gateId ? es ? "Seleccione un acceso para comparar GPS" : "Choose a gate to compare GPS" : undefined} onChange={(nextSiteId, nextGateId) => onSelect(nextSiteId, nextGateId)} /></View>
    <TextInput accessibilityLabel={es ? "Buscar notas" : "Search notes"} placeholder={es ? "Buscar notas" : "Search notes"} placeholderTextColor="#aaa" value={searchDraft} onChangeText={value => { setSearchDraft(value); onSearch(value); }} style={{ height: 36, borderWidth: 2, borderColor: primary, borderRadius: 18, backgroundColor: "#303236", paddingHorizontal: 12, fontSize: 14, color: "#ececec" }} />
  </View>;
}
