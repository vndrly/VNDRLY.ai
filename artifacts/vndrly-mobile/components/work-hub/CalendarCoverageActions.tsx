import React, { useRef, useState } from "react";
import { View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { captureAuthScope } from "@/lib/auth";
import { mobileCommandEnvelope, type mobileOwner } from "@/lib/work-hub-mobile";
import { StaffingNote, StaffingPanel } from "./CalendarStaffingControls";
import { WorkspaceRow } from "./WorkspacePanel";

const base = "/api/work-hub/site-shift-plans";
type Owner = NonNullable<ReturnType<typeof mobileOwner>>;
type Notice = { id: number; title: string; startsAt: string; timezone: string };
type Shift = { id: string; version: number; title: string; startsAt: string; endsAt: string; timezone: string; requested: boolean; requestStatus?: string | null };
const when = (value: string, timezone: string) => new Date(value).toLocaleString(undefined, { timeZone: timezone });
const post = (value: unknown) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });

export function CalendarCoverageAcknowledgments({ owner, userId }: { owner: Owner; userId: number }) {
  const { primary } = useColors();
  const cache = useQueryClient();
  const scope = captureAuthScope();
  const [saving, setSaving] = useState<number>();
  const [message, setMessage] = useState("");
  const inFlight = useRef(false);
  const query = useQuery({
    queryKey: ["coverage-acknowledgments", userId, owner.type, owner.id], retry: false, refetchInterval: 15_000,
    queryFn: ({ signal }) => apiFetch<{ notices: Notice[]; readOnly: boolean }>(`${base}/my-coverage-acknowledgments`, { signal }, scope),
  });
  async function acknowledge(id: number) {
    if (inFlight.current || query.data?.readOnly !== false) return;
    inFlight.current = true;
    setSaving(id);
    setMessage("");
    try {
      await apiFetch(`${base}/acknowledge-coverage`, post({ notificationId: id }), scope);
      await query.refetch();
      void cache.invalidateQueries({ queryKey: ["native-calendar-coverage"] });
    } catch {
      setMessage("Acknowledgment not confirmed. Retry. The assignment may have changed.");
    } finally {
      inFlight.current = false;
      setSaving(undefined);
    }
  }
  if (query.isError) return <View>
    <StaffingNote error>Coverage acknowledgments could not load.</StaffingNote>
    <ProfileMiniCardButton borderColor={primary} onPress={() => void query.refetch()}>Retry</ProfileMiniCardButton>
  </View>;
  if (!query.data?.notices.length) return null;
  return <StaffingPanel title="Coverage awaiting your acknowledgment" icon="calendar">
    {query.data.notices.map(notice => <View key={notice.id}>
      <StaffingNote>{notice.title} · {when(notice.startsAt, notice.timezone)} ({notice.timezone})</StaffingNote>
      <ProfileMiniCardButton borderColor={primary} loading={saving === notice.id}
        disabled={saving !== undefined || query.data?.readOnly} onPress={() => void acknowledge(notice.id)}>Acknowledge Shift</ProfileMiniCardButton>
    </View>)}
    {!!message && <StaffingNote error>{message}</StaffingNote>}
  </StaffingPanel>;
}

export function CalendarRequestShiftOff({ owner, userId, day }: { owner: Owner; userId: number; day: string }) {
  const { primary } = useColors();
  const scope = captureAuthScope();
  const [open, setOpen] = useState<string>();
  const [selected, setSelected] = useState<Shift>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<ReturnType<typeof mobileCommandEnvelope>>();
  const inFlight = useRef(false);
  const query = useQuery({
    queryKey: ["my-shift-coverage", userId, owner.type, owner.id, day], retry: false, refetchInterval: 15_000,
    queryFn: ({ signal }) => apiFetch<{ shifts: Shift[]; readOnly: boolean }>(`${base}/my-coverage?from=${day}&through=${day}`, { signal }, scope),
  });
  async function submit() {
    if (!selected || inFlight.current || query.data?.readOnly !== false) return;
    const command = pending ?? mobileCommandEnvelope(owner, { shiftId: selected.id, expectedVersion: selected.version }, undefined,
      { kind: "organization", id: owner.id }, randomUUID());
    inFlight.current = true;
    setPending(command);
    setBusy(true);
    try {
      await apiFetch(`${base}/request-coverage`, post(command), scope);
      setPending(undefined);
      setSelected(undefined);
      setMessage("Shift off requested — awaiting approval.");
      await query.refetch();
    } catch {
      setMessage("Request not confirmed. Retry the same request.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }
  if (query.isError) return <View>
    <StaffingNote error>Your shift could not load.</StaffingNote>
    <ProfileMiniCardButton borderColor={primary} onPress={() => void query.refetch()}>Retry</ProfileMiniCardButton>
  </View>;
  if (!query.data) return null;
  return <>
    {!query.data.shifts.length && <StaffingNote>No shift today</StaffingNote>}
    {query.data.shifts.map(shift => <View key={shift.id}>
      <WorkspaceRow label={shift.title} icon="clock" expanded={open === shift.id} onPress={() => setOpen(open === shift.id ? undefined : shift.id)} />
      {open === shift.id && <View style={{ paddingHorizontal: 12 }}>
        <StaffingNote>{when(shift.startsAt, shift.timezone)} – {when(shift.endsAt, shift.timezone)} · {shift.timezone}</StaffingNote>
        {shift.requested ? <StaffingNote>{shift.requestStatus === "approved" ? "Shift off approved — awaiting replacement" : "Shift off requested — awaiting approval"}</StaffingNote>
          : <>
            {shift.requestStatus === "declined" && <StaffingNote>Your previous request was declined.</StaffingNote>}
            {Date.parse(shift.startsAt) > Date.now() && selected?.id !== shift.id && <ProfileMiniCardButton borderColor={primary}
              disabled={busy || Boolean(pending) || query.data?.readOnly} onPress={() => { setSelected(shift); setMessage(""); }}>Request shift off</ProfileMiniCardButton>}
          </>}
        {selected?.id === shift.id && <>
          <StaffingNote>Request this shift off? You remain assigned until a replacement is assigned.</StaffingNote>
          <ProfileMiniCardButton borderColor={primary} disabled={busy || Boolean(pending)} onPress={() => setSelected(undefined)}>Cancel</ProfileMiniCardButton>
          <ProfileMiniCardButton borderColor={primary} loading={busy} disabled={query.data?.readOnly} onPress={() => void submit()}>
            {pending ? "Retry request" : "Submit request"}
          </ProfileMiniCardButton>
        </>}
      </View>}
    </View>)}
    {!!message && <StaffingNote>{message}</StaffingNote>}
  </>;
}
