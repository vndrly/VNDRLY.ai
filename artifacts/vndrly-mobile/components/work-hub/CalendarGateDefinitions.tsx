import React, { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { fleetWallTimeToInstant, fleetInstantToWallTime } from "@workspace/api-zod";
import { View } from "react-native";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { captureAuthScope } from "@/lib/auth";
import { mobileCommandEnvelope, type mobileOwner } from "@/lib/work-hub-mobile";
import { StaffingCheck, StaffingDateField, StaffingInput, StaffingNote, StaffingSelect, weekdays } from "./CalendarStaffingControls";

type Owner = NonNullable<ReturnType<typeof mobileOwner>>;
type Gate = { id: string; name: string; siteId: number; siteName: string };
type Definition = { id: string; version: number; stationId: string; startsAtLocal: string; endsAtLocal: string; weekdays: number[];
  timezone: string; requiredCount: number; notes?: string; watches: { id: string; startsAt: string; people: { id: number; name: string }[] }[] };
const path = "/api/work-hub/gate-shift-definitions";
const toggle = <T,>(values: T[], value: T) => values.includes(value) ? values.filter(item => item !== value) : [...values, value];
const fresh = (stationId?: string) => ({ stationIds: stationId ? [stationId] : [], startsAtLocal: "06:00", endsAtLocal: "18:00",
  weekdays: [0, 1, 2, 3, 4, 5, 6], requiredCount: 1, timezone: "America/Chicago", notes: "", userIds: [] as number[], crewIds: [] as string[] });
const gateLabel = (gate: Gate) => `${gate.siteName} | ${gate.name}`;

export default function CalendarGateDefinitions({ owner, stationId, day, onSaved, onDay }: {
  owner: Owner; stationId?: string; day: string; onSaved: () => void; onDay: (day: string) => void;
}) {
  const { primary } = useColors();
  const scope = useRef(captureAuthScope()).current;
  const [selected, setSelected] = useState("");
  const [form, setForm] = useState(() => fresh(stationId));
  const [single, setSingle] = useState(false);
  const [shiftDay, setShiftDay] = useState(day);
  const [retire, setRetire] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showWatches, setShowWatches] = useState(false);
  const [message, setMessage] = useState("");
  const attempt = useRef<{ endpoint: string; command: ReturnType<typeof mobileCommandEnvelope> } | undefined>(undefined);
  const inFlight = useRef(false);
  const options = useQuery({
    queryKey: ["work-hub", "calendar-gate-definitions", scope.generation, owner.id], retry: false,
    queryFn: ({ signal }) => apiFetch<{ gates: Gate[]; definitions: Definition[] }>(`${path}?vendorId=${owner.id}`, { signal }, scope),
  });
  const people = useQuery({
    queryKey: ["work-hub", "calendar-gate-people", scope.generation, owner.id], retry: false,
    queryFn: ({ signal }) => apiFetch<{ id: number; displayName: string }[]>("/api/work-hub/people", { signal }, scope),
  });
  const crews = useQuery({
    queryKey: ["work-hub", "calendar-gate-crews", scope.generation, owner.id], retry: false,
    queryFn: ({ signal }) => apiFetch<{ id: string; name: string }[]>("/api/work-hub/crews", { signal }, scope),
  });
  const gates = options.data?.gates ?? [];
  const saved = options.data?.definitions.find(item => item.id === selected);
  function edit(patch: Partial<typeof form>) {
    if (inFlight.current || attempt.current) return;
    setForm(current => ({ ...current, ...patch }));
    setMessage("");
  }
  function choose(id: string) {
    const definition = options.data?.definitions.find(item => item.id === id);
    setSelected(id); setSingle(false); setRetire(false); setShowWatches(false); setMessage("");
    setForm(definition ? { ...fresh(definition.stationId), startsAtLocal: definition.startsAtLocal, endsAtLocal: definition.endsAtLocal,
      timezone: definition.timezone, weekdays: definition.weekdays, requiredCount: definition.requiredCount, notes: definition.notes ?? "" } : fresh(stationId));
  }
  async function save(deleting = false) {
    if (inFlight.current || options.isError || !options.data) return;
    setBusy(true); setMessage(""); inFlight.current = true;
    try {
      if (!attempt.current) {
        let endpoint = path;
        let context: { kind: "organization" | "gate"; id: number } = { kind: "organization", id: owner.id };
        let payload: unknown = { ...form, ...(saved ? { id: saved.id, version: saved.version } : {}) };
        if (deleting && saved) {
          endpoint += "/retire";
          payload = { id: saved.id, version: saved.version };
        } else if (single) {
          const gate = gates.find(item => item.id === form.stationIds[0]);
          if (!gate || form.stationIds.length !== 1) throw new Error("Choose one gate and a date.");
          const endDay = new Date(`${shiftDay}T00:00:00Z`);
          if (!Number.isFinite(endDay.getTime())) throw new Error("Choose a valid date.");
          if (form.endsAtLocal <= form.startsAtLocal) endDay.setUTCDate(endDay.getUTCDate() + 1);
          const start = fleetWallTimeToInstant(`${shiftDay}T${form.startsAtLocal}`, form.timezone);
          const end = fleetWallTimeToInstant(`${endDay.toISOString().slice(0, 10)}T${form.endsAtLocal}`, form.timezone);
          if (start.status !== "resolved" || end.status !== "resolved") throw new Error("Choose times that resolve in the site’s timezone.");
          const members = await Promise.all(form.crewIds.map(id => apiFetch<{ userId: number }[]>(`/api/work-hub/crews/${encodeURIComponent(id)}/members`, {}, scope)));
          endpoint = "/api/work-hub/shifts";
          context = { kind: "gate", id: gate.siteId };
          payload = { title: `${gateLabel(gate)} — ${form.startsAtLocal}–${form.endsAtLocal}`, startsAt: start.instant, endsAt: end.instant,
            timezone: form.timezone, siteLocationId: gate.siteId, gateStationId: gate.id, requiredStaffCount: form.requiredCount,
            workStartPolicy: "on_site", instructions: form.notes, assigneeUserIds: [...new Set([...form.userIds, ...members.flat().map(item => item.userId).filter(Boolean)])] };
        }
        attempt.current = { endpoint, command: mobileCommandEnvelope(owner, payload, undefined, context, randomUUID()) };
      }
      await apiFetch(attempt.current.endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(attempt.current.command) }, scope);
      attempt.current = undefined;
      onSaved();
    } catch (error) {
      if ([400, 403, 409, 422].includes((error as { status?: number }).status ?? 0)) {
        attempt.current = undefined;
        void options.refetch();
      }
      setMessage(error instanceof Error ? error.message : "Save could not be confirmed.");
    } finally { setBusy(false); inFlight.current = false; }
  }
  const locked = busy || Boolean(attempt.current);
  const canSave = form.stationIds.every(id => gates.some(gate => gate.id === id))
    && (single ? form.stationIds.length === 1 && Boolean(shiftDay) : Boolean(form.stationIds.length && form.weekdays.length))
    && Number.isInteger(form.requiredCount) && form.requiredCount >= 1 && form.requiredCount <= 20;
  return <>
    <StaffingSelect label="Shift" value={selected} disabled={locked || !options.isSuccess} onChange={choose}
      options={[{ value: "", label: "Create New Shift" }, ...(options.data?.definitions ?? []).map(row => ({
        value: row.id, label: `${gates.find(gate => gate.id === row.stationId)?.name ?? "Gate"} · ${row.startsAtLocal}–${row.endsAtLocal}`,
      }))]} />
    {options.isError && <><StaffingNote error>Shift definitions could not load.</StaffingNote>
      <ProfileMiniCardButton borderColor={primary} onPress={() => void options.refetch()}>Retry</ProfileMiniCardButton></>}
    <StaffingNote>Gates</StaffingNote>
    {gates.map(gate => <StaffingCheck key={gate.id} label={gateLabel(gate)} caption={gateLabel(gate)}
      checked={form.stationIds.includes(gate.id)} disabled={locked || Boolean(saved)} onPress={() => edit({ stationIds: toggle(form.stationIds, gate.id) })} />)}
    <View style={{ flexDirection: "row", gap: 12 }}>
      <View style={{ flex: 1 }}><StaffingDateField label="Starts" caption="Starts" mode="time" value={form.startsAtLocal}
        disabled={locked} onChange={startsAtLocal => edit({ startsAtLocal })} /></View>
      <View style={{ flex: 1 }}><StaffingDateField label="Ends" caption="Ends" mode="time" value={form.endsAtLocal}
        disabled={locked} onChange={endsAtLocal => edit({ endsAtLocal })} /></View>
    </View>
    <StaffingNote>{form.endsAtLocal <= form.startsAtLocal ? "Ends the following day. " : ""}Times use {form.timezone}.</StaffingNote>
    {!saved && <StaffingCheck label="Single shift" caption="Single shift (one-time assignment)" checked={single}
      disabled={locked} onPress={() => setSingle(value => !value)} />}
    {single ? <StaffingDateField label="Shift date" caption="Shift date" mode="date" value={shiftDay} disabled={locked} onChange={setShiftDay} />
      : <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{weekdays.map((label, index) => <StaffingCheck key={label} label={label}
        caption={label} checked={form.weekdays.includes(index)} disabled={locked} onPress={() => edit({ weekdays: toggle(form.weekdays, index) })} />)}</View>}
    <StaffingInput label="Gatekeepers required" value={String(form.requiredCount || "")} numeric disabled={locked}
      onChange={value => edit({ requiredCount: Number(value) })} />
    <StaffingNote>Assignment is optional.</StaffingNote>
    {people.data?.map(person => <StaffingCheck key={person.id} label={person.displayName} caption={person.displayName} checked={form.userIds.includes(person.id)}
      disabled={locked} onPress={() => edit({ userIds: toggle(form.userIds, person.id) })} />)}
    {crews.data?.map(crew => <StaffingCheck key={crew.id} label={crew.name} caption={crew.name} checked={form.crewIds.includes(crew.id)}
      disabled={locked} onPress={() => edit({ crewIds: toggle(form.crewIds, crew.id) })} />)}
    <StaffingInput label="Notes" value={form.notes} disabled={locked} onChange={notes => edit({ notes })} />
    {saved && <ProfileMiniCardButton borderColor={primary} onPress={() => setShowWatches(value => !value)}>
      {`Scheduled watches · ${saved.watches.length}`}
    </ProfileMiniCardButton>}
    {saved && showWatches && saved.watches.map(watch => <ProfileMiniCardButton key={watch.id} borderColor={primary}
      onPress={() => { const day = fleetInstantToWallTime(watch.startsAt, saved.timezone)?.slice(0, 10); if (day) onDay(day); }}>
      {`${new Date(watch.startsAt).toLocaleString(undefined, { timeZone: saved.timezone })} · ${watch.people.map(person => person.name).join(", ") || "Unassigned"}`}
    </ProfileMiniCardButton>)}
    {!!message && <StaffingNote error>{message}</StaffingNote>}
    <ProfileMiniCardButton borderColor={primary} disabled={!canSave || !options.isSuccess || retire} loading={busy}
      onPress={() => void save()}>{attempt.current ? "Retry save" : saved ? "Save Shift" : single ? "Create Single Shift" : "Create Shift"}</ProfileMiniCardButton>
    {saved && !retire && <ProfileMiniCardButton borderColor={primary} disabled={locked} onPress={() => setRetire(true)}>Delete Shift</ProfileMiniCardButton>}
    {retire && <>
      <StaffingNote>Delete Shift stops this repeating definition. Existing scheduled watches and history are kept.</StaffingNote>
      <ProfileMiniCardButton borderColor={primary} disabled={locked} onPress={() => setRetire(false)}>Keep Shift</ProfileMiniCardButton>
      <ProfileMiniCardButton borderColor={primary} loading={busy} onPress={() => void save(true)}>{attempt.current ? "Retry delete" : "Delete Shift"}</ProfileMiniCardButton>
    </>}
  </>;
}
