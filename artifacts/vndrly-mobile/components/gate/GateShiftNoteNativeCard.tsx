import React from "react";
import { Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import type { ShiftNote } from "@workspace/gate-booth";
import { useColors } from "@/hooks/useColors";
import GateDashboardActivityCard from "./GateDashboardActivityCard";

const disclaimer = /\[gatego-operations-v2\]\s*Fictional GateGo test data; no real attendance, GPS proof, payroll approval or payment\.?/gi;
const clean = (value: string) => value.replace(disclaimer, "").trim();

export default function GateShiftNoteNativeCard({ note }: { note: ShiftNote }) {
  const { i18n } = useTranslation();
  const { primary } = useColors();
  const es = i18n.language?.startsWith("es");
  const c = (en: string, spanish: string) => es ? spanish : en;
  const notes = clean(note.notes ?? "");
  const date = note.filed_at ?? note.created_at ?? note.acknowledged_at;
  const muted = { color: "#b3b3b3", fontSize: 12 } as const;
  return <View accessibilityLabel={`${c("Shift note", "Nota de turno")} ${new Date(date).toLocaleString()}`} style={{ backgroundColor: "#242426", borderColor: primary, borderWidth: 2, borderRadius: 14, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12, gap: 8 }}>
    <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
      <Feather name="clipboard" size={20} color={primary} />
      <View style={{ flex: 1 }}><Text accessibilityRole="header" style={{ color: "#ececec", fontFamily:"Inter_700Bold", fontSize: 17, lineHeight:22, fontWeight: "700" }}>{new Date(date).toLocaleString()}</Text><Text style={muted}>{note.outgoing_name} → {note.incoming_name}</Text></View>
    </View>
    <GateDashboardActivityCard snapshot={note.snapshot} historyBaseHref={`/gate/history?siteId=${note.site_id ?? ""}`} showAllLogLink={false} contentOnly />
    {!!notes && <Text style={{ color: "#ececec", fontSize: 13 }}>{notes}</Text>}
  </View>;
}
