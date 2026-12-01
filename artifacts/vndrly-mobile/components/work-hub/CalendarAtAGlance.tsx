import React, { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import DismissibleModal from "@/components/DismissibleModal";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import { gateDashboardCardTitle } from "@/components/gate/gate-dashboard-density";
import { useColors } from "@/hooks/useColors";
import type { CalendarRecord, CalendarChannel } from "@/lib/use-calendar-page";
import { WorkspacePanel, WorkspaceRow } from "./WorkspacePanel";

const style = { color: "#b3b3b3", fontSize: 13, paddingVertical: 4 } as const;
type Range = "Next 10" | "This week" | "This month";
const ranges: Range[] = ["Next 10", "This week", "This month"];
const urgent = (record: CalendarRecord) => Boolean(record.urgent || record.priority === "urgent" || record.priority === "high");
const date = (value?: string | null) => value ? new Date(value).toLocaleString() : "No date";

export default function CalendarAtAGlance({ items, channels, scheduleUnavailable, channelsUnavailable, onRecord, rowHeight }: {
  items: CalendarRecord[]; channels: CalendarChannel[]; scheduleUnavailable: boolean; channelsUnavailable: boolean;
  onRecord: (record: CalendarRecord) => void;
  rowHeight: number;
}) {
  const { primary } = useColors();
  const { i18n } = useTranslation();
  const spanish = i18n.language?.startsWith("es");
  const [open, setOpen] = useState<string>();
  const [expanded, setExpanded] = useState(false);
  const [range, setRange] = useState<Record<string, Range>>({});
  const now = Date.now();
  const next = (kind: CalendarRecord["kind"]) => items.filter(item => item.kind === kind && Date.parse(item.startsAt ?? "") >= now);
  const shifts = next("Shift"), meetings = next("Meeting");
  const tasks = items.filter(item => item.kind === "Task" && item.status !== "completed")
    .sort((a, b) => Number(urgent(b)) - Number(urgent(a)) || String(a.startsAt ?? "").localeCompare(String(b.startsAt ?? "")));
  const pending = channels.filter(channel => Number(channel.unreadCount) > 0);
  const shiftTime = shifts[0]?.startsAt && new Intl.DateTimeFormat(spanish ? "es-US" : "en-US", {
    weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date(shifts[0].startsAt));
  const rows = [
    { key: "shift", label: "My next shift", icon: "users", value: shiftTime || "Nothing scheduled", records: shifts },
    { key: "meeting", label: "Next meeting", icon: "clock", value: meetings[0]?.title ?? "Nothing scheduled", records: meetings },
    { key: "task", label: "Tasks due soon", icon: "check-square", value: tasks[0]?.title ?? "No task due", records: tasks },
  ] as const;
  const active = rows.find(row => row.key === open);
  const activeRange = active ? range[active.key] ?? "Next 10" : "Next 10";
  const cutoff = activeRange === "Next 10" ? Infinity : now + (activeRange === "This week" ? 7 : 30) * 86_400_000;
  const records = active?.records.filter(record => !record.startsAt || Date.parse(record.startsAt) <= cutoff).slice(0, 10) ?? [];
  return <WorkspacePanel title={spanish ? "De un vistazo" : "At a glance"}
    subtitle={spanish ? "Turnos, reuniones, tareas y conversaciones" : "Shifts, meetings, tasks, and conversations"}
    subtitleBelowHeader icon="clock" gateDashboardHeading collapsible={false}>
    {rows.map(row => <WorkspaceRow key={row.key} label={row.label} icon={row.icon} rowHeight={rowHeight} value={scheduleUnavailable ? "Unavailable" : row.value} onPress={() => setOpen(row.key)} />)}
    <WorkspaceRow label="Unread conversations" icon="message-square" rowHeight={rowHeight} expanded={expanded} onPress={() => setExpanded(value => !value)}
      value={channelsUnavailable ? "Unavailable" : String(pending.reduce((sum, channel) => sum + Number(channel.unreadCount), 0))} />
    {expanded && (pending.length ? pending.map(channel => <WorkspaceRow key={channel.id} icon="message-square"
      label={channel.name ?? channel.channelName ?? "Conversation"} value={`${channel.unreadCount} unread`}
      onPress={() => router.push({ pathname: "/work-hub/[module]", params: { module: "chat", channel: channel.id } })} />)
      : <Text style={style}>{channelsUnavailable ? "Communications could not load." : "No unread conversations."}</Text>)}
    {active && <DismissibleModal visible transparent dismissLabel="close" onRequestClose={() => setOpen(undefined)}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
        <Text accessibilityRole="header" style={gateDashboardCardTitle}>{active.label}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {ranges.map(option => <ProfileMiniCardButton key={option} borderColor={primary} selected={activeRange === option}
            onPress={() => setRange(current => ({ ...current, [active.key]: option }))}>{option}</ProfileMiniCardButton>)}
        </View>
        {records.map(record => <WorkspaceRow key={record.id} icon={active.icon} label={record.title ?? active.label}
          detail={record.endsAt ? `${date(record.startsAt)} – ${date(record.endsAt)}` : date(record.startsAt)}
          onPress={() => { setOpen(undefined); onRecord(record); }} />)}
        {!records.length && <Text style={style}>{scheduleUnavailable ? "Schedule is unavailable." : "Nothing scheduled in this range."}</Text>}
      </ScrollView>
    </DismissibleModal>}
  </WorkspacePanel>;
}
