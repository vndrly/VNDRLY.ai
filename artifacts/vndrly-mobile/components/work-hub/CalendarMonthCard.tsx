import React, { useState, type ReactNode } from "react";
import { Feather } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import SphereBackButton from "@/components/SphereBackButton";
import { gateDashboardCardTitle } from "@/components/gate/gate-dashboard-density";
import { useColors } from "@/hooks/useColors";
import { calendarMonthRange } from "@/lib/unified-work-calendar";
import { type CalendarRecord } from "@/lib/use-calendar-page";
import type { ProjectTimelineContext } from "@/lib/calendar-project-timeline";
import { localCalendarDay } from "../../../vndrly/src/lib/calendar-day-link";
import GateSelectField from '../GateSelectField';
import {ModalTextInput as TextInput} from '../ModalDraft';
import {useGateQuery} from '@/hooks/use-gate-query';
import WorkHubIcon from "./WorkHubIcon";

type Filters = ProjectTimelineContext["filters"];
type Props = {
  month: Date; selected: string; items: CalendarRecord[]; allItems: CalendarRecord[]; filters: Filters;
  onFilters: (filters: Filters) => void; onMonth: (month: Date) => void; onDay: (day: string) => void; actions: ReactNode; nextScheduled?: ReactNode; expanded?: boolean;personal?:boolean;
};
const option = (value: string, label = value) => ({ value, label });
const recordDay = (item: CalendarRecord) => item.startsAt ? localCalendarDay(new Date(item.startsAt)) : "";

export default function CalendarMonthCard({ month, selected, items, allItems, filters, onFilters, onMonth, onDay, actions, nextScheduled, expanded,personal=false }: Props) {
  const { primary } = useColors();
  const { width } = useWindowDimensions();
  const [filterOpen, setFilterOpen] = useState(false);
  const [filterGridWidth,setFilterGridWidth]=useState(width-24);
  const people=useGateQuery<{id:number;displayName?:string;name?:string;email?:string}[]>('/api/work-hub/people',filterOpen);
  const range = calendarMonthRange(month);
  const first = new Date(range.start);
  const cells = Array.from({ length: 42 }, (_, index) => {
    const day = new Date(first);
    day.setDate(first.getDate() + index);
    return day;
  });
  const counts = new Map<string, number>();
  for(const day of cells){const key=localCalendarDay(day),begin=new Date(day.getFullYear(),day.getMonth(),day.getDate()),end=new Date(begin);end.setDate(end.getDate()+1);counts.set(key,items.filter(item=>{if(!personal)return recordDay(item)===key;const starts=new Date(item.startsAt??""),ends=item.endsAt?new Date(item.endsAt):starts;return starts<end&&(ends>begin||starts.getTime()===ends.getTime()&&starts>=begin);}).length);}
  const sites = [...new Set(allItems.map(item => item.siteName ?? item.locationName).filter((site): site is string => Boolean(site)))].sort();
  const statuses = [...new Set(allItems.flatMap(item => [item.scheduleStatus ?? item.status ?? item.milestoneStatus,...(item.assignmentStatuses??[])]).filter((status): status is string => Boolean(status)))].sort();
  const employees=[...new Map([...(people.data??[]).map(person=>({userId:person.id,name:person.displayName??person.name??person.email})),...allItems.flatMap(item=>item.assignees??(item.assigneeUserId&&item.employeeName?[{userId:item.assigneeUserId,name:item.employeeName}]:[]))].filter(person=>person.userId&&person.name).map(person=>[String(person.userId),person])).values()].sort((a,b)=>String(a.name).localeCompare(String(b.name)));
  const filterWidth=width>430?(filterGridWidth-8)/2:'100%';
  return <View testID="native-calendar-month" style={[styles.card, { borderColor: primary }, expanded && { flex: 1 }]}>
    <View style={styles.heading}>
      <View style={styles.title}><WorkHubIcon name="calendar-days" color={primary} />
        <Text accessibilityRole="header" style={gateDashboardCardTitle}>{personal?"Personal calendar":"Work calendar"}</Text>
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
            onPress={() => onDay(key)} style={[styles.day, { minHeight:width<=600?54:58, borderColor: active ? primary : "#3a3a3a" }]}>
            <Text style={[styles.text, day.getMonth() !== month.getMonth() && { opacity: 0.5 }]}>{day.getDate()}</Text>
            {count > 0 && <Text style={[styles.count, { color: primary }]}>{count} •</Text>}
          </Pressable>;
        })}
      </View>)}
    </View>
    {nextScheduled}
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: filterOpen }} onPress={() => setFilterOpen(value => !value)} style={[styles.filters,personal&&{display:"none"}]}>
      <Text style={{color:"#ececec",fontFamily:"Inter_400Regular",fontSize:12,lineHeight:20}}><Text>{filterOpen ? "▾" : "▸"}</Text> Filter schedules</Text>
    </Pressable>
    {!personal&&filterOpen && <View onLayout={event=>setFilterGridWidth(event.nativeEvent.layout.width)} style={{flexDirection:'row',flexWrap:'wrap',gap:8,paddingHorizontal:12,paddingBottom:12}}>
      <View style={{width:'100%',paddingVertical:12}}><Text accessibilityRole="header" style={gateDashboardCardTitle}>Filter schedules</Text></View>
      <View style={{width:filterWidth}}><TextInput accessibilityLabel="Filter employees, crews, or subcontractors" placeholder="Employee, crew, or subcontractor" value={filters.search} onChangeText={search=>onFilters({...filters,search})} style={{height:36,minHeight:36,borderWidth:1,borderColor:primary,borderRadius:999,paddingHorizontal:12,backgroundColor:'#303034',color:'#ececec',fontFamily:'Inter_400Regular',fontSize:14}}/></View>
      <View style={{width:filterWidth}}><GateSelectField testID="calendar-filter-employee" label="Filter by employee" value={filters.employee??'all'} onChange={employee=>onFilters({...filters,employee})} options={[option('all','All employees'),...employees.map(person=>option(String(person.userId),String(person.name)))]}/></View>
      <View style={{width:filterWidth}}><GateSelectField testID="calendar-filter-site" label="Filter by site" value={filters.site} onChange={site=>onFilters({...filters,site})} options={[option('all','All sites'),...sites.map(site=>option(site))]}/></View>
      <View style={{width:filterWidth}}><GateSelectField testID="calendar-filter-kind" label="Filter by calendar item type" value={filters.kind} onChange={kind=>onFilters({...filters,kind})} options={[option('all','All work'),option('Shift','Shifts'),option('Meeting','Meetings'),option('Task','Tasks'),option('Field Ticket','Field Tickets'),option('Fleet Run','Fleet Runs')]}/></View>
      <View style={{width:filterWidth}}><GateSelectField testID="calendar-filter-status" label="Filter by status" value={filters.status} onChange={status=>onFilters({...filters,status})} options={[option('all','All statuses'),...statuses.map(status=>option(status,status.replaceAll('_',' ')))]}/></View>
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  card: { borderWidth: 2, borderRadius: 14, padding: 12, gap: 12, backgroundColor: "#242426" },
  heading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
  title: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 32 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  month: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  monthTitle: { fontFamily:"Inter_700Bold",fontSize:17,lineHeight:22, fontWeight: "700", color: "#ececec", flex: 1, textAlign: "center" },
  grid: { gap: 2 },
  week: { flexDirection: "row", gap: 2 },
  day: { flex: 1, minWidth: 0, minHeight: 58, padding: 5, borderWidth: 2, borderRadius: 8, gap: 3 },
  text: { color: "#ececec",fontFamily:"Inter_400Regular", fontSize: 13 },
  count: {fontFamily:"Inter_600SemiBold", fontSize: 12, fontWeight: "600" },
  filters: { borderTopWidth: 1, borderTopColor: "#3a3a3a", flexDirection: "row", alignItems: "center", minHeight: 32, gap: 6 },
  filterFields: { gap: 12 },
});
