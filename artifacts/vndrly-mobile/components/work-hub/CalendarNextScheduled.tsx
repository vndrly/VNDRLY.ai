import React from "react";
import { Text, View } from "react-native";
import WorkHubIcon from './WorkHubIcon';
import { useColors } from "@/hooks/useColors";
import type { CalendarRecord } from "@/lib/use-calendar-page";

export default function CalendarNextScheduled({ items, unavailable }: { items: CalendarRecord[]; unavailable: boolean }) {
  const { primary } = useColors(), now = Date.now();
  return <View>{([ ["Shift", "eye", "SiteCom - Next scheduled watch", "calendar-next-watch"], ["Meeting", "briefcase-business", "Next scheduled meeting", "calendar-next-meeting"] ] as const).map(([kind, icon, title, testID]) => {
    const next = items.filter(item => item.kind === kind && item.startsAt && Date.parse(item.startsAt) >= now).sort((a, b) => String(a.startsAt).localeCompare(String(b.startsAt)))[0];
    return <View key={kind} testID={testID} style={{ minHeight: 32, flexDirection: "row", alignItems: "center", gap: 8, borderBottomWidth: 1, borderBottomColor: "#3a3a3a" }}>
      <WorkHubIcon name={icon} size={20} color={primary} />
      <Text style={{ flex: 1, minWidth: 0, color: "#ececec", fontFamily: "Inter_700Bold", fontSize: 13 }}>{title}</Text>
      <Text style={{ color: "#b3b3b3", fontFamily: "Inter_400Regular", fontSize: 12, textAlign: "right", maxWidth: "48%" }}>{unavailable ? "Unavailable" : next?.startsAt ? new Date(next.startsAt).toLocaleString() : "Nothing scheduled"}</Text>
    </View>;
  })}</View>;
}
