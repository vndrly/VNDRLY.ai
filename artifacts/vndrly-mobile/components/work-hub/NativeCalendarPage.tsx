import React, { useState } from "react";
import { Feather } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import AskVPttButton from "@/components/AskVPttButton";
import DismissibleModal from "@/components/DismissibleModal";
import GateStaffingCalendarShift from "@/components/GateStaffingCalendarShift";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import ShiftScheduling from "@/components/ShiftScheduling";
import WorkdayControls from "@/components/WorkdayControls";
import { gateDashboardCardTitle } from "@/components/gate/gate-dashboard-density";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { parseGateStaffingCalendarParams } from "@/lib/gate-staffing-calendar";
import { calendarMonthRange } from "@/lib/unified-work-calendar";
import { calendarKinds, defaultCalendarFilters, filterCalendarRecords, type CalendarKind, type CalendarRecord, useCalendarPage } from "@/lib/use-calendar-page";
import { calendarDayFromSearch, calendarWorkerFromSearch, localCalendarDay } from "../../../vndrly/src/lib/calendar-day-link";
import { formatRecordedHours } from "../../../vndrly/src/lib/dashboard-shift-hours";
import CalendarAtAGlance from "./CalendarAtAGlance";
import CalendarAwayRepliesCard from "./CalendarAwayRepliesCard";
import CalendarCoverageCard from "./CalendarCoverageCard";
import { CalendarCoverageAcknowledgments, CalendarRequestShiftOff } from "./CalendarCoverageActions";
import CalendarCreationForm from "./CalendarCreationForm";
import CalendarGateDefinitions from "./CalendarGateDefinitions";
import CalendarMonthCard from "./CalendarMonthCard";
import CalendarNextScheduled from "./CalendarNextScheduled";
import WorkHubIcon from "./WorkHubIcon";
import SphereBackButton from "@/components/SphereBackButton";
import { useWorkHubFullscreen } from "./WorkHubFullscreen";
import FullscreenAssistant from "./FullscreenAssistant";
import CalendarPageBack from "./CalendarPageBack";
import CalendarProjectTimelineCard from "./CalendarProjectTimelineCard";
import CalendarStaffingCard from "./CalendarStaffingCard";
import { StaffingCheck, StaffingNote } from "./CalendarStaffingControls";
import { WorkspaceRow } from "./WorkspacePanel";

type Parameters = { siteId?: string; stationId?: string; shiftId?: string; day?: string; date?: string; worker?: string | string[]; employee?: string; shift?: string };
const noLayout = () => {};
const dayDate = (value: string) => new Date(`${value}T12:00:00`);
const formatDate = (value?: string | null) => value ? new Date(value).toLocaleString() : "No date";
const colors = { text: "#ececec", background: "#3a3d42" };

export default function NativeCalendarPage({ dashboard = false }: { dashboard?: boolean } = {}) {
  const params = useLocalSearchParams<Parameters>();
  const { user, activeMembershipId } = useAuth();
  const linked = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "string") linked.set(key, value);
    else if (Array.isArray(value)) for (const item of value) linked.append(key, item);
  }
  return <CalendarPage key={JSON.stringify([user?.id, activeMembershipId, linked.toString()])} params={params} linked={linked.toString()} dashboard={dashboard} />;
}

function CalendarContainer({ dashboard, expanded, children }: React.PropsWithChildren<{ dashboard: boolean; expanded: boolean }>) {
  return dashboard ? <View testID="native-work-hub-calendar" style={expanded ? { flex: 1 } : undefined}>{children}</View> : <ScrollView testID="native-work-hub-calendar" style={{ flex: 1, backgroundColor: colors.background }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 2, paddingTop: 12, paddingBottom: 12 }}>{children}</ScrollView>;
}

function CalendarPage({ params, linked, dashboard }: { params: Parameters; linked: string; dashboard: boolean }) {
  const { primary } = useColors();
  const frame = useWorkHubFullscreen();
  const expanded = dashboard && frame?.active === "calendar";
  const { user } = useAuth();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { width: screenWidth } = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState<number>();
  const initialDay = calendarDayFromSearch(linked);
  const employee = calendarWorkerFromSearch(linked);
  const linkedStaffing = parseGateStaffingCalendarParams(params);
  const [selected, setSelected] = useState(() => initialDay ?? localCalendarDay(new Date()));
  const [month, setMonth] = useState(() => dayDate(selected));
  const [filters, setFilters] = useState(defaultCalendarFilters);
  const [agenda, setAgenda] = useState(false);
  const [kinds, setKinds] = useState<CalendarKind[]>([...calendarKinds]);
  const [focusedRecord, setFocusedRecord] = useState<CalendarRecord>();
  const [showShift, setShowShift] = useState(Boolean(params.stationId && !params.shiftId));
  const [create, setCreate] = useState<"Task" | "Event">();
  const range = calendarMonthRange(month);
  const state = useCalendarPage(range, employee.requested, employee.userId ?? undefined);
  const items = filterCalendarRecords(state.items, filters);
  const width = measuredWidth ?? Math.max(1, screenWidth - 4);
  const wide = width >= 768;
  const dayItems = items.filter(item => item.startsAt && localCalendarDay(new Date(item.startsAt)) === selected);
  const linkedRecord = state.items.find(record => params.shift && String(record.id) === params.shift && record.kind === "Shift");
  const canSchedule = !employee.requested && (state.manages || user?.vendorRole === "gate_supervisor");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["work-hub"] });

  function openDay(day: string) {
    setSelected(day);
    setMonth(dayDate(day));
    setKinds([...calendarKinds]);
    setFocusedRecord(undefined);
    setAgenda(true);
  }
  function openRecord(item: CalendarRecord) {
    if (item.route) {
      const route = item.kind === "Field Ticket" ? item.route.replace(/^\/tickets\//, "/ticket/") : item.route;
      router.push(route as never);
      return;
    }
    if (item.kind === "Task") {
      router.push({ pathname: "/work-hub/task/[taskId]", params: { taskId: String(item.id) } });
      return;
    }
    if (item.kind === "Meeting" || item.kind === "Event") {
      router.push({ pathname: "/work-hub/meeting/[occurrenceId]", params: { occurrenceId: String(item.id) } });
      return;
    }
    setFocusedRecord(item);
  }
  const focusStaffing = focusedRecord?.gateStationId && focusedRecord.siteLocationId && !focusedRecord.recorded
    ? parseGateStaffingCalendarParams({ siteId: String(focusedRecord.siteLocationId), stationId: focusedRecord.gateStationId,
      shiftId: String(focusedRecord.id), date: focusedRecord.startsAt ? localCalendarDay(new Date(focusedRecord.startsAt)) : selected })
    : null;
  const ActionContainer = expanded ? FullscreenAssistant : React.Fragment;
  return <CalendarContainer dashboard={dashboard} expanded={expanded}>
    <View style={{ gap: 12, ...(expanded ? { flex: 1 } : {}) }} onLayout={event => setMeasuredWidth(event.nativeEvent.layout.width)}>
      {!dashboard && <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <CalendarPageBack inline />
        <Feather name="calendar" size={20} color={primary} />
        <Text accessibilityRole="header" numberOfLines={1} style={{ flex: 1, color: colors.text, fontSize: 20, fontWeight: "700" }}>
          {t("tabs.calendar", { defaultValue: "Calendar" })}
        </Text>
        <View style={{ flexShrink: 0 }}><AskVPttButton logo testID="calendar-askv" /></View>
      </View>}
      {!dashboard && !employee.requested && <WorkdayControls webCard showSyncLabels={false} />}
      {linkedStaffing && !employee.requested && <GateStaffingCalendarShift context={linkedStaffing} />}
      {!dashboard && user?.id && user.vendorId && <CalendarCoverageAcknowledgments owner={{ type: "vendor", id: user.vendorId }} userId={user.id} />}
      {employee.requested && <StaffingNote error={!state.authorized && (!employee.userId || state.employee.isError)}>
        {state.employee.data?.employee.name ? `${state.employee.data.employee.name} — employee calendar`
          : state.employee.isPending && employee.userId ? "" : "Employee calendar is unavailable or your access has changed."}
      </StaffingNote>}
      {!dashboard && !employee.requested && <View style={{ flexDirection: wide ? "row" : "column", alignItems: "flex-start", gap: 12 }}>
        <View style={{ width: state.admin && wide ? (width - 12) / 2 : width }}>
          <CalendarAtAGlance items={items} channels={state.channels.data ?? []}
            scheduleUnavailable={state.calendar.isPending || state.calendar.isError} channelsUnavailable={state.channels.isPending || state.channels.isError}
            onRecord={openRecord} rowHeight={wide ? 32 : 40} />
        </View>
        {state.admin && <CalendarCoverageCard width={wide ? (width - 12) / 2 : width} compact={wide} onHeight={noLayout} />}
      </View>}
      {!dashboard && state.unavailable && <View style={{ gap: 4 }}>
        <StaffingNote error>Some schedules could not load. Counts reflect available records.</StaffingNote>
        <ProfileMiniCardButton borderColor={primary} onPress={() => void refresh()}>Retry</ProfileMiniCardButton>
      </View>}
      <CalendarMonthCard expanded={expanded} month={month} selected={selected} items={items} allItems={state.items} filters={filters}
        nextScheduled={dashboard ? <CalendarNextScheduled items={items} unavailable={state.calendar.isPending || state.calendar.isError} /> : undefined}
        onFilters={setFilters} onMonth={next => { setMonth(next); setSelected(localCalendarDay(next)); }} onDay={openDay}
        actions={<ActionContainer>
          {!employee.requested && state.owner && state.manages && <SphereBackButton size={33} accessibilityLabel="Add Task" overlay={<WorkHubIcon name="square-check" color="#fff" />} onPress={() => setCreate("Task")} />}
          {canSchedule && state.owner && <SphereBackButton size={33} accessibilityLabel="Shift scheduler" overlay={<WorkHubIcon name="eye" color="#fff" />} onPress={() => setShowShift(true)} />}
          {!employee.requested && state.owner && <SphereBackButton size={33} accessibilityLabel="Add Event" overlay={<WorkHubIcon name="calendar-plus" color="#fff" />} onPress={() => setCreate("Event")} />}
          {dashboard && frame && <SphereBackButton size={33} accessibilityLabel={expanded ? "Exit Calendar full screen" : "Expand Calendar to full screen"} accessibilityState={{ selected: expanded }} overlay={<WorkHubIcon name={expanded ? "minimize-2" : "maximize-2"} color="#fff" />} onPress={() => frame.setActive(expanded ? null : "calendar")} />}
        </ActionContainer>} />
      {(employee.requested || !dashboard && state.personal || initialDay || linkedRecord) && <View style={{ gap: 8 }}>
        <StaffingNote>{dayDate(selected).toLocaleDateString(undefined, { dateStyle: "full" })} · {dayItems.length} scheduled records</StaffingNote>
        {!employee.requested && state.personal && user?.id && user.vendorId &&
          <CalendarRequestShiftOff key={selected} day={selected} owner={{ type: "vendor", id: user.vendorId }} userId={user.id} />}
        {dayItems.map(record => <WorkspaceRow key={`${record.kind}:${record.id}`} icon="calendar"
          label={record.title ?? record.kind} value={record.kind} onPress={() => openRecord(record)} />)}
      </View>}
      {!dashboard && !employee.requested && <CalendarAwayRepliesCard width={width} onHeight={noLayout} />}
      {!dashboard && !employee.requested && <CalendarProjectTimelineCard width={width}
        context={{ ...range, filters, workerUserId: state.workerId }} onHeight={noLayout} onCreated={() => void refresh()} />}
      {!dashboard && !employee.requested && state.admin && <CalendarStaffingCard width={width} onHeight={noLayout}
        context={{ gateOnly: state.gateOnly, siteId: params.siteId, shiftId: params.shiftId, day: initialDay ?? undefined, employee: params.employee }} />}
    </View>
    {create && state.owner && <CalendarCreationForm kind={create} owner={state.owner} selectedDay={selected}
      onClose={() => setCreate(undefined)} onSaved={() => void refresh()} />}
    {showShift && canSchedule && <DismissibleModal visible transparent onRequestClose={() => setShowShift(false)}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={gateDashboardCardTitle}>Add/Edit Shifts</Text>
        {state.gateOnly && state.owner?.type === "vendor" ? <CalendarGateDefinitions owner={state.owner} day={selected}
          stationId={params.stationId} onDay={day => { setShowShift(false); openDay(day); }}
          onSaved={() => { setShowShift(false); void refresh(); }} /> : <ShiftScheduling onSaved={refresh} />}
      </ScrollView>
    </DismissibleModal>}
    {(agenda || focusedRecord) && <DismissibleModal visible transparent dismissLabel="close"
      onRequestClose={() => { if (focusedRecord) setFocusedRecord(undefined); else setAgenda(false); }}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
        <Text accessibilityRole="header" style={gateDashboardCardTitle}>{focusedRecord?.title ?? dayDate(selected).toLocaleDateString(undefined, { dateStyle: "full" })}</Text>
        {focusedRecord ? <>
          <StaffingNote>{formatDate(focusedRecord.startsAt)}{focusedRecord.endsAt ? ` – ${formatDate(focusedRecord.endsAt)}` : ""}</StaffingNote>
          <StaffingNote>{[focusedRecord.siteName, focusedRecord.timezone, focusedRecord.status?.replaceAll("_", " ")].filter(Boolean).join(" · ")}</StaffingNote>
          {focusedRecord.milliseconds !== undefined && <StaffingNote>Recorded hours: {formatRecordedHours(focusedRecord.milliseconds)}</StaffingNote>}
          {!!(focusedRecord.instructions ?? focusedRecord.description) && <StaffingNote>{focusedRecord.instructions ?? focusedRecord.description}</StaffingNote>}
          {focusStaffing && <GateStaffingCalendarShift context={focusStaffing} />}
        </> : <>
          <StaffingNote>Include in this day</StaffingNote>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
            {calendarKinds.map(kind => <StaffingCheck key={kind} label={kind} caption={kind} checked={kinds.includes(kind)}
              onPress={() => setKinds(current => current.includes(kind) ? current.filter(value => value !== kind) : [...current, kind])} />)}
          </View>
          {dayItems.filter(item => kinds.includes(item.kind)).map(item => <WorkspaceRow key={`${item.kind}:${item.id}`} icon="calendar"
            label={item.title ?? item.kind} detail={`${item.kind} · ${formatDate(item.startsAt)}`} onPress={() => openRecord(item)} />)}
          {!dayItems.some(item => kinds.includes(item.kind)) && <StaffingNote>No scheduled records for this day.</StaffingNote>}
        </>}
      </ScrollView>
    </DismissibleModal>}
  </CalendarContainer>;
}
