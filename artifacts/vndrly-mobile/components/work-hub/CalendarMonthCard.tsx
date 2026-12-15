import React, { useState, type ReactNode } from "react";
import { Feather } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import SphereBackButton from "@/components/SphereBackButton";
import { gateDashboardCardTitle } from "@/components/gate/gate-dashboard-density";
import { useColors } from "@/hooks/useColors";
import { calendarMonthRange } from "@/lib/unified-work-calendar";
import { calendarKinds, type CalendarRecord } from "@/lib/use-calendar-page";
import type { ProjectTimelineContext } from "@/lib/calendar-project-timeline";
import { localCalendarDay } from "../../../vndrly/src/lib/calendar-day-link";
import { StaffingInput, StaffingSelect } from "./CalendarStaffingControls";
import WorkHubIcon from "./WorkHubIcon";

type Filters = ProjectTimelineContext["filters"];
type Props = {
  month: Date; selected: string; items: CalendarRecord[]; allItems: CalendarRecord[]; filters: Filters;
  onFilters: (filters: Filters) => void; onMonth: (month: Date) => void; onDay: (day: string) => void; actions: ReactNode; nextScheduled?: ReactNode; expanded?: boolean;
};
const option = (value: string, label = value) => ({ value, label });
const recordDay = (item: CalendarRecord) => item.startsAt ? localCalendarDay(new Date(item.startsAt)) : "";

export default function CalendarMonthCard({ month, selected, items, allItems, filters, onFilters, onMonth, onDay, actions, nextScheduled, expanded }: Props) {
  const { primary } = useColors();
  const [filterOpen, setFilterOpen] = useState(false);
  const range = calendarMonthRange(month);
  const first = new Date(range.start);
  const cells = Array.from({ length: 42 }, (_, index) => {
    const day = new Date(first);
    day.setDate(first.getDate() + index);
    return day;
  });
  const counts = new Map<string, number>();
  for (const item of items) {
    const key = recordDay(item);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const sites = [...new Set(allItems.map(item => item.siteName ?? item.locationName).filter((site): site is string => Boolean(site)))].sort();
  const statuses = [...new Set(allItems.map(item => item.milestoneStatus ?? item.status).filter((status): status is string => Boolean(status)))].sort();
  return <View testID="native-calendar-month" style={[styles.card, { borderColor: primary }, expanded && { flex: 1 }]}>
    <View style={styles.heading}>
      <View style={styles.title}><WorkHubIcon name="calendar-days" color={primary} />
        <Text accessibilityRole="header" style={gateDashboardCardTitle}>Work calendar</Text>
      </View>
      <View style={styles.actions}>{actions}</View>
    </View>
    <View style={styles.month}>
      <SphereBackButton size={33} overlay={<WorkHubIcon name="chevron-left" color="#fff" />} accessibilityLabel="Previous month" onPress={() => onMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} />
      <Text accessibilityRole="header" style={styles.monthTitle}>{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</Text>
      <SphereBackButton size={33} overlay={<WorkHubIcon name="chevron-right" color="#fff" />} direction="right" accessibilityLabel="Next month" onPress={() => onMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} />
    </View>
    <View style={[styles.grid, expanded && { flex: 1 }]} accessibilityLabel="Calendar days">
      {Array.from({ length: 6 }, (_, week) => <View style={[styles.week, expanded && { flex: 1 }]} key={week}>
        {cells.slice(week * 7, week * 7 + 7).map(day => {
          const key = localCalendarDay(day), count = counts.get(key) ?? 0, active = key === selected;
          return <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: active }}
            accessibilityLabel={`${day.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}, ${count} scheduled records`}
            onPress={() => onDay(key)} style={[styles.day, { borderColor: active ? primary : "#3a3a3a" }]}>
            <Text style={[styles.text, day.getMonth() !== month.getMonth() && { opacity: 0.5 }]}>{day.getDate()}</Text>
            {count > 0 && <Text style={[styles.count, { color: primary }]}>{count} •</Text>}
          </Pressable>;
        })}
      </View>)}
    </View>
    {nextScheduled}
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: filterOpen }} onPress={() => setFilterOpen(value => !value)} style={styles.filters}>
      <Text style={styles.text}>Filter schedules</Text><Feather name={filterOpen ? "chevron-down" : "chevron-right"} size={16} color="#b3b3b3" />
    </Pressable>
    {filterOpen && <View style={styles.filterFields}>
      <StaffingInput label="Filter employees, crews, or subcontractors" value={filters.search} onChange={search => onFilters({ ...filters, search })} />
      <StaffingSelect label="Filter by site" value={filters.site} onChange={site => onFilters({ ...filters, site })}
        options={[option("all", "All sites"), ...sites.map(site => option(site))]} />
      <StaffingSelect label="Filter by calendar item type" value={filters.kind} onChange={kind => onFilters({ ...filters, kind })}
        options={[option("all", "All work"), ...calendarKinds.map(kind => option(kind))]} />
      <StaffingSelect label="Filter by status" value={filters.status} onChange={status => onFilters({ ...filters, status })}
        options={[option("all", "All statuses"), ...statuses.map(status => option(status, status.replaceAll("_", " ")))]} />
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  card: { borderWidth: 2, borderRadius: 16, padding: 16, gap: 12, backgroundColor: "#242426" },
  heading: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
  title: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 32 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  month: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  monthTitle: { fontSize: 20, fontWeight: "700", color: "#ececec", flex: 1, textAlign: "center" },
  grid: { gap: 2 },
  week: { flexDirection: "row", gap: 2 },
  day: { flex: 1, minWidth: 0, minHeight: 56, padding: 5, borderWidth: 2, borderRadius: 8, gap: 4 },
  text: { color: "#ececec", fontSize: 13 },
  count: { fontSize: 12, fontWeight: "600" },
  filters: { borderTopWidth: 1, borderTopColor: "#3a3a3a", flexDirection: "row", alignItems: "center", minHeight: 32, gap: 6 },
  filterFields: { gap: 12 },
});
