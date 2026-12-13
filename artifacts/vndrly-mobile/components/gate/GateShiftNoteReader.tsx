import React, { useState } from "react";
import { Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import { changeOverRequest } from "@/lib/change-over-api";
import GateFormNotice from "./GateFormNotice";
import { gateDashboardRowTitle } from "./gate-dashboard-density";

export type GateWatchNote = { id: string; version?: string; text: string; createdAt: string; authorName: string; photoPaths: string[] };

export function fetchGateWatchNotes(stationId: string, watchId: string) {
  return changeOverRequest<{ notes: GateWatchNote[] }>(`/${stationId}/notes/watch?watchId=${encodeURIComponent(watchId)}`);
}

export type GateShiftNoteReadRow = {
  id: string;
  title: string;
  subtitle: string;
  tone?: "own" | "viewed" | "unread";
  detail?: React.ReactNode;
  onOpen?: () => void;
};

const toneColor = { own: "#4ade80", viewed: "#a3a3a3", unread: "#ececec" };

export function GateShiftNoteRow({ title, subtitle, tone = "unread", detail, onOpen }: Omit<GateShiftNoteReadRow, "id">) {
  const [open, setOpen] = useState(false);
  const color = toneColor[tone];
  const toggle = () => {
    setOpen(value => {
      if (!value) onOpen?.();
      return !value;
    });
  };
  return <View style={{ borderTopWidth: 1, borderTopColor: "#3a3a3a" }}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={toggle} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 7 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[gateDashboardRowTitle, { color }]}>{title}</Text>
        {!!subtitle && <Text style={{ color, fontSize: 12 }}>{subtitle}</Text>}
      </View>
      <Feather name={open ? "chevron-down" : "chevron-right"} size={18} color="#b3b3b3" />
    </Pressable>
    {open && detail ? <View style={{ gap: 9, paddingBottom: 12 }}>{detail}</View> : null}
  </View>;
}

export default function GateShiftNoteReader({ rows, loading, error, onRetry, empty }: {
  rows: GateShiftNoteReadRow[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  empty?: string | null;
}) {
  const { i18n } = useTranslation();
  const retry = i18n.language?.startsWith("es") ? "Reintentar" : "Try again";
  if (loading) return <></>;
  if (error) return <View style={{ gap: 6 }}>
    <GateFormNotice message={error} />
    {onRetry ? <Pressable accessibilityRole="button" onPress={onRetry} style={{ minHeight: 44, justifyContent: "center" }}><Text style={{ color: "#08b5d5" }}>{retry}</Text></Pressable> : null}
  </View>;
  if (!rows.length) return empty ? <Text style={{ color: "#b3b3b3", fontSize: 13 }}>{empty}</Text> : <></>;
  return <View>
    {rows.map(row => <GateShiftNoteRow key={row.id} title={row.title} subtitle={row.subtitle} tone={row.tone} detail={row.detail} onOpen={row.onOpen} />)}
  </View>;
}
