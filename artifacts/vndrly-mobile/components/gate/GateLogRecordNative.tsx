import { gateDashboardRowTitle } from "./gate-dashboard-density";
import React from "react";
import { Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { ModalPressable as Pressable } from "@/components/ModalDraft";

export type GateLogRecord = {
  id: string; location?: string;
  name: string; company?: string; plate?: string;
  description: string;
  status: string;
  overdue: boolean;
  flags: { key: string; label: string; title: string }[];
  footer: string | null;
  actionLabel: string;
  actionDisabled: boolean;
  checkedIn: string | null;
  checkedOut: string | null;
  duration: string | null;
};

export default function GateLogRecordNative({ record, onOpen, embedded = false }: { record: GateLogRecord; onOpen: () => void; onAction: () => void; embedded?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={record.name} onPress={onOpen} style={{ borderColor: record.overdue ? "#f59e0b" : "#555", borderWidth: embedded ? 0 : 1, borderRadius: embedded ? 0 : 7, backgroundColor: embedded ? "#303034" : "#242426", paddingVertical: 8, paddingHorizontal: embedded ? 12 : 8, gap: 4 }}>
    <View style={{ flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: 4 }}>
      <Text style={[gateDashboardRowTitle, { flexShrink: 1, fontSize: 14, fontWeight: "400", fontFamily: "Inter_400Regular" }]}><Text style={{fontWeight:"700",fontFamily:"Inter_700Bold"}}>{record.name}</Text>{record.company ? ` · ${record.company}` : ""}</Text>
      <View style={{ marginLeft: "auto", flexDirection: "row", alignItems: "center", gap: 6 }}><Text style={{ color: "#ececec", fontSize: 14, fontWeight: "700", fontFamily: "Inter_700Bold" }}>{record.plate}</Text>{record.flags.length > 0 && <Feather accessibilityLabel="Flagged visit" name="alert-triangle" size={14} color="#f59e0b" />}</View>
    </View>
    <View style={{ flexDirection:"row",alignItems:"baseline",gap:8 }}>
      {!!record.checkedIn && <Text style={{color:"#b3b3b3",fontSize:13,lineHeight:18,fontFamily:"Inter_400Regular",flexShrink:1}}>{record.checkedIn}</Text>}
      {!!record.duration && <Text style={{marginLeft:"auto",textAlign:"right",color:"#fff",fontSize:13,lineHeight:18,fontWeight:"700",fontFamily:"Inter_700Bold"}}>{record.duration}</Text>}
    </View>
    {(record.checkedOut || record.location) && <View style={{flexDirection:"row",alignItems:"baseline",gap:8}}>
      {!!record.checkedOut && <Text style={{color:"#b3b3b3",fontSize:13,lineHeight:18,fontFamily:"Inter_400Regular",flexShrink:1}}>{record.checkedOut}</Text>}
      {!!record.location && <Text style={{marginLeft:"auto",textAlign:"right",color:"#b3b3b3",fontSize:13,lineHeight:18,fontFamily:"Inter_400Regular",flexShrink:1}}>{record.location}</Text>}
    </View>}
    {!!record.footer && <Text style={{color:"#b3b3b3",fontSize:13,fontFamily:"Inter_400Regular"}}>{record.footer}</Text>}
  </Pressable>;
}
