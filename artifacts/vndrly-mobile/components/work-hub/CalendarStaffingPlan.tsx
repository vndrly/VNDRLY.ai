import React, { useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { StyleSheet, Text, View } from "react-native";
import { siteShiftPlanSchema, shiftMinutes, type SiteShiftPlan, type SiteShiftRow } from "@workspace/api-zod";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import { gateDashboardRowTitle } from "@/components/gate/gate-dashboard-density";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { captureAuthScope } from "@/lib/auth";
import { mobileCommandEnvelope, type mobileOwner } from "@/lib/work-hub-mobile";
import { StaffingCheck, StaffingDateField, StaffingInput, StaffingNote, StaffingPanel, StaffingSelect, weekdays } from "./CalendarStaffingControls";

type Owner = NonNullable<ReturnType<typeof mobileOwner>>;
type SavedPlan = SiteShiftPlan & { revision: string };
const initialRow = (): SiteShiftRow => ({ startsAtLocal: "08:00", endsAtLocal: "16:00", requiredCount: 1, weekdays: [1, 2, 3, 4, 5] });
const initialPlan = (): SiteShiftPlan => ({ mode: "part_time", shifts: [initialRow()] });
const clock = (minutes: number) => [Math.floor(minutes / 60) % 24, minutes % 60].map(value => String(value).padStart(2, "0")).join(":");

export default function CalendarStaffingPlan({ owner, siteId, account, wide, sitePanel, onSaved }: {
  owner: Owner; siteId: number; account: string; wide: boolean; sitePanel: ReactNode; onSaved: () => void;
}) {
  const { primary } = useColors();
  const [draft, setDraft] = useState<SavedPlan>();
  const [focusRow, setFocusRow] = useState("");
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const [pending, setPending] = useState<ReturnType<typeof mobileCommandEnvelope>>();
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const scope = captureAuthScope();
  const path = `/api/work-hub/site-shift-plans/${siteId}`;
  const query = useQuery({
    queryKey: ["calendar-staffing-plan", account, owner.type, owner.id, siteId],
    queryFn: ({ signal }) => apiFetch<SavedPlan>(`${path}?type=${owner.type}&id=${owner.id}`, { signal }, scope),
    retry: false, refetchOnWindowFocus: false,
  });
  const loaded = draft ?? query.data;
  const plan = loaded?.shifts.length ? loaded : initialPlan();
  const validation = siteShiftPlanSchema.safeParse(plan);
  const locked = saving || Boolean(pending);

  function edit(next: SiteShiftPlan) {
    if (!loaded || locked) return;
    setDraft({ ...next, revision: loaded.revision });
    setNotice(undefined);
  }
  function update(index: number, patch: Partial<SiteShiftRow>) {
    edit({ ...plan, shifts: plan.shifts.map((row, i) => i === index ? { ...row, ...patch } : row) });
  }
  function distribute(count: number) {
    const [hours, minutes] = plan.shifts[0].startsAtLocal.split(":").map(Number);
    const start = Number.isFinite(hours + minutes) ? hours * 60 + minutes : 8 * 60;
    const first = plan.shifts[0];
    edit({ mode: "24_hour", shifts: Array.from({ length: count }, (_, index) => ({
      startsAtLocal: clock(start + Math.round(index * 1440 / count)),
      endsAtLocal: clock(start + Math.round((index + 1) * 1440 / count)),
      requiredCount: first.requiredCount, weekdays: [...first.weekdays],
    })) });
  }
  async function save() {
    if (!loaded || !validation.success || inFlight.current) return;
    const command = pending ?? mobileCommandEnvelope(owner, { revision: loaded.revision, plan: validation.data },
      undefined, { kind: "organization", id: owner.id }, randomUUID());
    inFlight.current = true;
    setPending(command);
    setSaving(true);
    setNotice(undefined);
    try {
      const { resource } = await apiFetch<{ resource: SavedPlan }>(path,
        { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command) }, scope);
      setDraft(resource);
      setPending(undefined);
      setNotice({ text: "Weekly shift definitions saved." });
      onSaved();
    } catch (error) {
      if ((error as { status?: number }).status === 409) {
        await query.refetch();
        setPending(undefined);
        setDraft(undefined);
      }
      setNotice({ text: error instanceof Error ? error.message : "Save was not confirmed. Retry the same save.", error: true });
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const definitionDisabled = locked || !loaded;
  const namedOptions = plan.shifts.flatMap((row, index) => row.patternName ? [{ value: String(index), label: row.patternName }] : []);
  return <>
    <View style={wide ? styles.columns : styles.fields}>
    {sitePanel}
    <StaffingPanel title="Coverage pattern" icon="clock" grow={wide}>
      {namedOptions.length > 0 && <StaffingSelect label="Saved shift patterns" value={focusRow}
        options={[{ value: "", label: "Choose a saved pattern" }, ...namedOptions]} onChange={setFocusRow} disabled={locked} />}
      {query.isError && <StaffingNote error>Saved shift definitions are unavailable.</StaffingNote>}
      {query.isError && <ProfileMiniCardButton borderColor={primary} onPress={() => void query.refetch()}>Retry</ProfileMiniCardButton>}
      <StaffingSelect label="Coverage" value={plan.mode} disabled={definitionDisabled}
        options={[{ value: "part_time", label: "Part-time / selected hours" }, { value: "24_hour", label: "24-hour staffing" }]}
        onChange={value => value === "24_hour" ? distribute(3) : edit({ ...plan, mode: "part_time" })} />
      {plan.mode === "24_hour" && <StaffingSelect label="Shifts per coverage day" value={String(plan.shifts.length)} disabled={definitionDisabled}
        options={["1", "2", "3", "4"].map(value => ({ value, label: value }))} onChange={value => distribute(Number(value))} />}
      <StaffingNote>{plan.mode === "24_hour"
        ? "Changing the shift count splits 24 hours evenly from the first start time. Adjust each shift below."
        : "Add the time windows and number of people needed at this site."}</StaffingNote>
    </StaffingPanel>
    </View>
    <StaffingPanel title="Shift definitions" icon="users">
      {plan.shifts.map((row, index) => <View key={index} style={[styles.row, focusRow === String(index) && { borderColor: primary }]}>
        <View style={styles.title}>
          <Text style={gateDashboardRowTitle}>{row.patternName || `Shift ${index + 1}`}</Text>
          <StaffingNote>{shiftMinutes(row) / 60} hrs{row.endsAtLocal <= row.startsAtLocal ? " · ends next day" : ""}</StaffingNote>
        </View>
        <StaffingInput label={`Shift ${index + 1} pattern name`} caption="Pattern name" maxLength={200} value={row.patternName ?? ""}
          onChange={value => update(index, { patternName: value || undefined })} disabled={definitionDisabled} />
        {!!row.timezone && <StaffingNote>Timezone: {row.timezone}</StaffingNote>}
        <View style={wide ? styles.columns : styles.fields}>
          <View style={styles.column}><StaffingDateField label={`Shift ${index + 1} start time`} caption="Start time" mode="time"
            value={row.startsAtLocal} disabled={definitionDisabled} onChange={value => update(index, { startsAtLocal: value })} /></View>
          <View style={styles.column}><StaffingDateField label={`Shift ${index + 1} end time`} caption="End time" mode="time"
            value={row.endsAtLocal} disabled={definitionDisabled} onChange={value => update(index, { endsAtLocal: value })} /></View>
          <View style={styles.column}><StaffingInput label={`Shift ${index + 1} people needed`} caption="People needed" numeric
            value={row.requiredCount ? String(row.requiredCount) : ""} disabled={definitionDisabled} onChange={value => update(index, { requiredCount: Number(value) })} /></View>
        </View>
        <View style={styles.days}>{weekdays.map((day, weekday) => <StaffingCheck key={day} caption={day}
          label={`Shift ${index + 1} ${day}`} checked={row.weekdays.includes(weekday)} disabled={definitionDisabled}
          onPress={() => update(index, { weekdays: row.weekdays.includes(weekday)
            ? row.weekdays.filter(value => value !== weekday) : [...row.weekdays, weekday].sort() })} />)}</View>
        {plan.mode === "part_time" && plan.shifts.length > 1 && <ProfileMiniCardButton borderColor={primary}
          disabled={definitionDisabled} onPress={() => edit({ ...plan, shifts: plan.shifts.filter((_, i) => i !== index) })}>
          {`Remove shift ${index + 1}`}
        </ProfileMiniCardButton>}
      </View>)}
      {plan.mode === "part_time" && <ProfileMiniCardButton borderColor={primary} disabled={definitionDisabled || plan.shifts.length >= 24}
        onPress={() => edit({ ...plan, shifts: [...plan.shifts, initialRow()] })}>Add shift</ProfileMiniCardButton>}
      {!validation.success && <StaffingNote error>{validation.error.issues[0].message}</StaffingNote>}
      <StaffingNote>Repeats weekly. Saves staffing requirements only. Employees are assigned separately.</StaffingNote>
      <ProfileMiniCardButton borderColor={primary} loading={saving} disabled={!loaded || !validation.success}
        onPress={() => void save()}>{pending ? "Retry same save" : "Save weekly shifts"}</ProfileMiniCardButton>
      {notice && <StaffingNote error={notice.error}>{notice.text}</StaffingNote>}
    </StaffingPanel>
  </>;
}

const styles = StyleSheet.create({
  row: { paddingVertical: 12, borderTopWidth: 1, borderColor: "#3a3a3a", gap: 12 },
  title: { flexDirection: "row", gap: 8, alignItems: "center" },
  columns: { flexDirection: "row", gap: 12 },
  column: { flex: 1, minWidth: 0 },
  fields: { gap: 12 },
  days: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
});
