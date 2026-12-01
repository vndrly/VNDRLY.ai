import React, { useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import DismissibleModal from "@/components/DismissibleModal";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import { gateDashboardRowTitle } from "@/components/gate/gate-dashboard-density";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { captureAuthScope } from "@/lib/auth";
import { mobileCommandEnvelope, type mobileOwner } from "@/lib/work-hub-mobile";
import { localCalendarDay } from "../../../vndrly/src/lib/calendar-day-link";
import { assignedWeekdayCells, assignmentConflicts, patternKey, shiftCell, type ScheduleData } from "../../../vndrly/src/components/work-hub/shift-assignment-model";
import { StaffingCheck, StaffingDateField, StaffingNote, StaffingPanel, StaffingSelect, weekdays } from "./CalendarStaffingControls";

const duration = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && localCalendarDay(new Date(`${date}T12:00:00`)) === date;
const endOfWeek = () => { const date = new Date(); date.setDate(date.getDate() + 6); return localCalendarDay(date); };
type Owner = NonNullable<ReturnType<typeof mobileOwner>>;
export type StaffingProof = { siteId: number; shiftId: string };

export default function CalendarStaffingAssignments({ owner, siteId, account, wide, day, worker, shiftId, sitePanel, onSaved }: {
  owner: Owner; siteId: number; account: string; wide: boolean; day?: string; worker?: string; shiftId?: string;
  sitePanel: ReactNode; onSaved: (proof?: StaffingProof) => void;
}) {
  const { primary } = useColors();
  const cache = useQueryClient();
  const scope = captureAuthScope();
  const [from, setFrom] = useState(() => day ?? localCalendarDay(new Date()));
  const [through, setThrough] = useState(() => day ?? endOfWeek());
  const [employee, setEmployee] = useState(worker ?? "");
  const [cells, setCells] = useState<string[]>([]);
  const [removals, setRemovals] = useState<string[]>([]);
  const [replacement, setReplacement] = useState("");
  const [transferring, setTransferring] = useState<string>();
  const [choices, setChoices] = useState<Record<string, number>>({});
  const [confirmed, setConfirmed] = useState<Record<string, number>>({});
  const [review, setReview] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const [pending, setPending] = useState<ReturnType<typeof mobileCommandEnvelope>>();
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const validRange = duration(from) && duration(through) && through >= from && (Date.parse(through) - Date.parse(from)) / 86_400_000 < 93;
  const path = `/api/work-hub/site-shift-plans/${siteId}`;
  const query = useQuery({
    queryKey: ["calendar-staffing-schedule", account, owner.type, owner.id, siteId, from, through],
    queryFn: ({ signal }) => apiFetch<ScheduleData>(`${path}/schedule?type=${owner.type}&id=${owner.id}&from=${from}&through=${through}`, { signal }, scope),
    enabled: validRange, retry: false, refetchOnWindowFocus: false,
  });
  const data = validRange ? query.data : undefined;
  const available = (data?.shifts ?? []).filter(shift => !shiftId || shift.id === shiftId);
  const employeeId = Number(employee);
  const assignedCells = assignedWeekdayCells(available, employeeId);
  const patterns = [...new Map(available.map(shift => [patternKey(shift), shift])).values()];
  const requested = available.filter(shift => cells.includes(shiftCell(shift)));
  const selected = requested.filter(shift => !shift.assignees.includes(employeeId));
  const removed = available.filter(shift => removals.includes(shiftCell(shift)) && shift.assignees.includes(employeeId));
  const replacementId = Number(replacement);
  const transfers = replacementId ? removed.filter(shift => !shift.assignees.includes(replacementId)) : [];
  const busy = data?.busy ?? [];
  const conflicts = [
    ...assignmentConflicts(selected, employeeId, busy.filter(block => !(block.userId === employeeId && removed.some(shift => shift.id === block.shiftId)))),
    ...assignmentConflicts(transfers, replacementId, busy),
  ];
  const full = selected.filter(shift => shift.assignees.length >= shift.required && !shift.assignees.includes(confirmed[shift.id]));
  const changes = [
    ...selected.map(shift => ({ id: shift.id, version: shift.version, addUserId: employeeId,
      ...(confirmed[shift.id] ? { removeUserId: confirmed[shift.id] } : {}) })),
    ...removed.map(shift => ({ id: shift.id, version: shift.version, removeUserId: employeeId,
      ...(replacementId && !shift.assignees.includes(replacementId) ? { addUserId: replacementId } : {}) })),
  ];
  const canReview = Boolean(employeeId && data?.people.some(person => person.id === employeeId) && changes.length
    && !conflicts.length && !full.length && !query.isFetching && !query.isError);
  const locked = saving || Boolean(pending);
  const occupied = available.filter(shift => shiftCell(shift) === transferring && !shift.assignees.includes(employeeId) && shift.assignees.length);
  const employeeName = (id: number) => data?.people.find(person => person.id === id)?.name
    ?? available.find(shift => shift.assigneeNames?.[id])?.assigneeNames?.[id] ?? `Gatekeeper ${id}`;
  const people = (data?.people ?? []).map(person => ({ value: String(person.id), label: person.name }));

  function resetReview() { setReview(false); setNotice(undefined); }
  function clearDraft() {
    setCells([]); setRemovals([]); setReplacement(""); setTransferring(undefined); setChoices({}); setConfirmed({}); resetReview();
  }
  function choose(cell: string) {
    resetReview();
    if (assignedCells.has(cell)) {
      setRemovals(current => current.includes(cell) ? current.filter(value => value !== cell) : [...current, cell]);
      return;
    }
    if (cells.includes(cell)) {
      setCells(current => current.filter(value => value !== cell));
      setConfirmed(current => Object.fromEntries(Object.entries(current).filter(([id]) =>
        !available.some(shift => shift.id === id && shiftCell(shift) === cell))));
      return;
    }
    const occupiedDates = available.filter(shift => shiftCell(shift) === cell && !shift.assignees.includes(employeeId) && shift.assignees.length);
    if (!occupiedDates.length) { setCells(current => [...current, cell]); return; }
    setChoices(Object.fromEntries(occupiedDates.filter(shift => shift.assignees.length === 1).map(shift => [shift.id, shift.assignees[0]])));
    setTransferring(cell);
  }
  async function save() {
    if ((!canReview && !pending) || data?.readOnly !== false || inFlight.current || !review) return;
    const command = pending ?? mobileCommandEnvelope(owner, { changes }, undefined, { kind: "organization", id: owner.id }, randomUUID());
    inFlight.current = true;
    setPending(command);
    setSaving(true);
    try {
      await apiFetch(`${path}/assign`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command) }, scope);
      clearDraft();
      setPending(undefined);
      setNotice({ text: "Assignments saved." });
      const verified = await query.refetch();
      const saved = !verified.isError && verified.data?.shifts.find(shift => changes.some(change => change.id === shift.id) && shift.assignees.length > 0);
      void cache.invalidateQueries({ queryKey: ["account-next-steps"] });
      onSaved(saved ? { siteId, shiftId: saved.id } : undefined);
    } catch (error) {
      if ([400, 403, 409, 422].includes((error as { status?: number }).status ?? 0)) {
        setPending(undefined);
        clearDraft();
        await query.refetch();
      }
      setNotice({ text: error instanceof Error ? error.message : "Assignment was not confirmed.", error: true });
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return <>
    <View style={wide ? styles.columns : styles.stack}>
      {sitePanel}
      <StaffingPanel title="Recurring assignments" icon="calendar" grow={wide}>
        <View style={styles.columns}>
          <View style={styles.column}><StaffingDateField label="Schedule from" caption="From" mode="date" value={from} disabled={locked}
            onChange={value => { setFrom(value); clearDraft(); }} /></View>
          <View style={styles.column}><StaffingDateField label="Schedule through" caption="Through" mode="date" value={through} disabled={locked}
            onChange={value => { setThrough(value); clearDraft(); }} /></View>
        </View>
        <StaffingSelect label="Gatekeeper" value={employee} options={[{ value: "", label: "Select a gatekeeper" }, ...people]}
          disabled={locked} onChange={value => { setEmployee(value); clearDraft(); }} />
        {removed.length > 0 && <StaffingSelect label="Assign unchecked shifts to" value={replacement}
          options={[{ value: "", label: "Leave unassigned" }, ...people.filter(person => person.value !== employee)]} disabled={locked}
          onChange={value => { setReplacement(value); resetReview(); }} />}
        <StaffingNote>Select shifts for Sunday–Saturday. The selection repeats across the scheduled dates in this range. Times follow each site’s saved time zone.</StaffingNote>
        <StaffingNote>Only existing scheduled shifts are assigned. Dates without a scheduled shift are not generated by this form.</StaffingNote>
        {!validRange && <StaffingNote error>Choose an ordered date range of up to 93 days.</StaffingNote>}
        {query.isError && <StaffingNote error>Schedule could not load.</StaffingNote>}
        {query.isError && <ProfileMiniCardButton borderColor={primary} onPress={() => void query.refetch()}>Retry</ProfileMiniCardButton>}
        {data && !people.length && <StaffingNote>No active gatekeepers with access to this site were found.</StaffingNote>}
        {data?.readOnly && <StaffingNote>Local preview: review assignments here. Saving is disabled to protect the existing schedule.</StaffingNote>}
      </StaffingPanel>
    </View>
    {data && <StaffingPanel title="Weekly responsibilities" icon="users">
      <StaffingNote>Checked days show saved assignments. Uncheck a day to remove it or transfer it to another gatekeeper. Changes are reviewed before saving.</StaffingNote>
      <ScrollView horizontal keyboardShouldPersistTaps="handled">
        <View>
          <View style={styles.gridRow}><Text style={[gateDashboardRowTitle, styles.pattern]}>Shift</Text>
            {weekdays.map(dayName => <Text key={dayName} style={[gateDashboardRowTitle, styles.day]}>{dayName}</Text>)}
          </View>
          {patterns.map(pattern => <View key={patternKey(pattern)} style={styles.gridRow}>
            <View style={styles.pattern}><Text style={gateDashboardRowTitle}>{pattern.pattern}</Text>
              <StaffingNote>{pattern.starts}–{pattern.ends} · {pattern.timezone}</StaffingNote></View>
            {weekdays.map((dayName, weekday) => {
              const cell = `${patternKey(pattern)}|${weekday}`;
              return <View key={dayName} style={styles.day}><StaffingCheck label={`${pattern.pattern} ${dayName}`}
                checked={assignedCells.has(cell) ? !removals.includes(cell) : cells.includes(cell)}
                disabled={locked || !employeeId || !available.some(shift => shiftCell(shift) === cell)} onPress={() => choose(cell)} /></View>;
            })}
          </View>)}
        </View>
      </ScrollView>
      {!available.length && <StaffingNote>No scheduled shifts exist in this date range.</StaffingNote>}
      {!!conflicts.length && <StaffingNote error>Double-booking prevented: {conflicts.length} selected shift(s) overlap this gatekeeper’s schedule or each other.</StaffingNote>}
      {!!full.length && <StaffingNote error>{full.length} selected shift(s) are already fully staffed. Unselect those days or narrow the dates.</StaffingNote>}
      {!!requested.length && <StaffingNote>{selected.length} new assignment(s); {requested.length - selected.length} already assigned to this gatekeeper.</StaffingNote>}
      {!!removed.length && <StaffingNote>{removed.length} assignment(s) will be {replacementId ? `transferred to ${employeeName(replacementId)}` : "removed, leaving coverage gaps"} after review and save.</StaffingNote>}
      {!review ? <ProfileMiniCardButton borderColor={primary} disabled={!canReview} onPress={() => setReview(true)}>Review assignments</ProfileMiniCardButton>
        : <View style={styles.stack}>
          <Text accessibilityRole="header" style={gateDashboardRowTitle}>Review assignment changes</Text>
          {selected.map(shift => <StaffingNote key={shift.id}>{confirmed[shift.id]
            ? `Transfer ${employeeName(confirmed[shift.id])} → ${employeeName(employeeId)}` : `Assign ${employeeName(employeeId)}`}: {shift.date} · {shift.pattern} · {shift.starts}–{shift.ends}</StaffingNote>)}
          {removed.map(shift => <StaffingNote key={shift.id}>{replacementId
            ? `Transfer ${employeeName(employeeId)} → ${employeeName(replacementId)}` : `Remove ${employeeName(employeeId)} — leave unassigned`}: {shift.date} · {shift.pattern} · {shift.starts}–{shift.ends}</StaffingNote>)}
          <StaffingNote>Site access, availability, qualifications and schedule conflicts are checked again before saving. All changes succeed together or none are saved.</StaffingNote>
          <View style={styles.actions}>
            <ProfileMiniCardButton borderColor={primary} disabled={locked} onPress={() => setReview(false)}>Back to editing</ProfileMiniCardButton>
            <ProfileMiniCardButton borderColor={primary} loading={saving} disabled={(!canReview && !pending) || data.readOnly}
              onPress={() => void save()}>{pending ? "Retry same assignment" : "Save assignments"}</ProfileMiniCardButton>
          </View>
        </View>}
      {notice && <StaffingNote error={notice.error}>{notice.text}</StaffingNote>}
    </StaffingPanel>}
    {transferring && <DismissibleModal visible transparent onRequestClose={() => setTransferring(undefined)}>
      <ScrollView contentContainerStyle={styles.modal}>
        <StaffingPanel title="Reassign shift?" icon="users">
          <StaffingNote>This shift is already assigned to {Array.from(new Set(occupied.flatMap(shift => shift.assignees.map(employeeName)))).join(", ")}. Transfer responsibility to {employeeName(employeeId)}?</StaffingNote>
          {occupied.map(shift => <View key={shift.id} style={styles.stack}>
            <StaffingNote>{shift.date} · {shift.pattern} · {shift.starts}–{shift.ends}</StaffingNote>
            {shift.assignees.length > 1 && <StaffingSelect label={`Gatekeeper to replace ${shift.date}`} value={String(choices[shift.id] ?? "")}
              options={[{ value: "", label: "Choose a gatekeeper" }, ...shift.assignees.map(id => ({ value: String(id), label: employeeName(id) }))]}
              onChange={value => setChoices(current => ({ ...current, [shift.id]: Number(value) }))} />}
          </View>)}
          <StaffingNote>This stages the transfer for review. Nothing changes until you save.</StaffingNote>
          <ProfileMiniCardButton borderColor={primary} disabled={!occupied.length || occupied.some(shift => !shift.assignees.includes(choices[shift.id]))}
            onPress={() => { setConfirmed(current => ({ ...current, ...choices })); setCells(current => [...current, transferring]); setTransferring(undefined); }}>
            Yes Reassign Shift
          </ProfileMiniCardButton>
        </StaffingPanel>
      </ScrollView>
    </DismissibleModal>}
  </>;
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  columns: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  column: { flex: 1, minWidth: 0 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  gridRow: { flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: "#57595e", paddingVertical: 8 },
  pattern: { width: 200, paddingRight: 12 },
  day: { width: 42, textAlign: "center" },
  modal: { padding: 16, justifyContent: "center", flexGrow: 1 },
});
