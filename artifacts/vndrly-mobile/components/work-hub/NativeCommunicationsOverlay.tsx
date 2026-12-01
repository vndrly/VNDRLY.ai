import React from "react";
import { View } from "react-native";
import HomeCommunicationsCard from "./HomeCommunicationsCard";
import type { CommunicationsSlot } from "@/lib/work-hub-communications";

export default function NativeCommunicationsOverlay({ slot, channel, onHeight, onNavigate }: {
  slot?: CommunicationsSlot;
  channel: string;
  onHeight: (height: number) => void;
  onNavigate: (href: string) => void;
}) {
  if (slot?.channel !== channel || !slot.rect || !slot.data) return null;
  const { rect, data } = slot;
  return <View style={{ position: "absolute", left: rect.left, top: rect.top, width: rect.width }}>
    <HomeCommunicationsCard title={data.title} subtitle={data.subtitle} height={rect.height} onHeight={onHeight}
      rows={data.rows.map(({ href, items, ...row }) => ({
        ...row,
        onPress: row.provider && href ? () => onNavigate(href) : undefined,
        onViewAll: !row.provider && href ? () => onNavigate(href) : undefined,
        items: items?.map(item => ({ ...item, onPress: () => onNavigate(item.href) })),
      }))} />
  </View>;
}
