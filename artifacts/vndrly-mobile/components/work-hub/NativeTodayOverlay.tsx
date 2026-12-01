import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TodaySlot } from "@/lib/work-hub-today";
import HomeTodayCard from "./HomeTodayCard";

export default function NativeTodayOverlay({ slot, channel, onHeight, onNavigate }: { slot?: TodaySlot; channel: string; onHeight: (height: number) => void; onNavigate: (href: string) => void }) {
  const [viewportWidth, setViewportWidth] = useState(0);
  const { i18n } = useTranslation();
  const es = i18n.language?.startsWith("es");
  const wide = viewportWidth >= 768;
  const contentWidth = Math.min(Math.max(0, viewportWidth - 32), 1280);
  const measured = slot?.channel === channel ? slot : undefined;
  const rect = measured?.rect ?? {
    left: (viewportWidth - contentWidth) / 2,
    top: wide ? 12 : 16,
    width: wide ? (contentWidth - 12) / 2 : contentWidth,
    inset: wide ? 30 : 0,
  };
  const data = measured?.data;
  return <View pointerEvents="box-none" style={StyleSheet.absoluteFill} onLayout={event => setViewportWidth(event.nativeEvent.layout.width)}>
    {rect.width > 0 && <View style={{ position: "absolute", left: rect.left, top: rect.top, width: rect.width }}>
      <HomeTodayCard title={data?.title ?? (es ? "Hoy" : "Today")}
        subtitle={data?.subtitle ?? (es ? "Su horario, trabajo y prioridades" : "Your schedule, work, and priorities")}
        height={measured?.rect?.height} inset={rect.inset} onHeight={measured?.rect ? onHeight : undefined}
        rows={data ? data.rows.map(row => ({ ...row, items: row.items.map(item => ({ ...item, onPress: item.href ? () => onNavigate(item.href!) : undefined })) })) : [
          { key: "calendar", label: es ? "Calendario" : "Calendar", value: "", items: [] },
          { key: "work", label: es ? "Mi trabajo" : "My Work", value: "", items: [] },
          { key: "attention", label: es ? "Requiere atención" : "Needs Attention", value: "", items: [] },
          { key: "safety", label: es ? "Seguridad" : "Safety", value: "", items: [] },
          { key: "tasks", label: es ? "Tareas y cuadrillas" : "Tasks & Crews", value: "", items: [] },
        ]} />
    </View>}
  </View>;
}
