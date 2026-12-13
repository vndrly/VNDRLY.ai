import * as Crypto from "expo-crypto";
import GatePulse from "@/components/GatePulse";
import GateFormNotice from "./GateFormNotice";
import React, { useEffect, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { ChangeOverState } from "@workspace/gate-booth";
import WorkHubMiniCardButton from "@/components/work-hub/WorkHubMiniCardButton";
import { useAuth } from "@/hooks/use-auth";
import { changeOverRequest } from "@/lib/change-over-api";
import GateDashboardAssumeWatchFlow from "./GateDashboardAssumeWatchFlow";
import GateDashboardHandoffNative from "./GateDashboardHandoffNative";
/** Assume or release the selected gate's watch. The label follows who holds it. */
export function GateEntryWatchButton({ stationId, onOpenHandoff }: { stationId?: string; onOpenHandoff?: () => void }) {
  const { user, activeMembershipId } = useAuth();
  const { i18n } = useTranslation();
  const es = (i18n.language ?? "en").startsWith("es");
  const c = (en: string, spanish: string) => es ? spanish : en;
  const cache = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [assumeOpen, setAssumeOpen] = useState(false);
  const [pendingWatch, setPendingWatch] = useState(false);
  const [error, setError] = useState("");
  const state = useQuery({
    queryKey: ["change-over-state", user?.id, activeMembershipId, user?.vendorId, user?.partnerId, stationId],
    enabled: Boolean(stationId),
    retry: false,
    refetchInterval: 5000,
    networkMode: "always",
    queryFn: () => changeOverRequest<ChangeOverState>(`/${stationId}/state`),
  });
  const current = state.data;
  const ownWatch = current?.shift?.operator_id === user?.id;
  const signed = Boolean(current?.preparation?.summary.signature);
  const [handoffRequired, setHandoffRequired] = useState(false);
  const quickSignCommand = useRef<{ operationId: string; expectedWatchId: string; expectedPreparationId: string | null; notes: string } | null>(null);
  const quickSignBusy = useRef(false);
  const needsSignature = handoffRequired && ownWatch && !signed;
  useEffect(() => { setHandoffRequired(false); quickSignCommand.current = null; }, [stationId, current?.shift?.id, user?.id, activeMembershipId]);
  const refresh = async () => {
    await Promise.all(["change-over-state", "gate-watch-own-duty", "gate-watch-timeline", "gate-active-watches", "gate-native-watches"].map(key => cache.invalidateQueries({ queryKey: [key] })));
    await state.refetch();
  };
  const press = async () => {
    if (!stationId || !current || busy || pendingWatch || state.isError) return;
    if (!ownWatch) { setAssumeOpen(true); return; }
    if (current.shift && !signed) { setHandoffRequired(true); return; }
    setBusy(true); setError("");
    try {
      if (ownWatch && current.shift) {
        await changeOverRequest(`/${stationId}/watch/release`, { expectedShiftId: current.shift.id, notes: current.preparation?.notes ?? "" });
      }
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : c("The watch change could not be confirmed.", "No se pudo confirmar el cambio de guardia.")); } finally { setBusy(false); }
  };
  return <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
    <WorkHubMiniCardButton style={{ paddingHorizontal: 4 }} testID="gate-entry-watch" onPress={() => void press()} disabled={!stationId || !current || busy || pendingWatch || state.isError}>
      {ownWatch ? c("Release Watch", "Liberar guardia") : c("Assume Watch", "Asumir guardia")}
    </WorkHubMiniCardButton>
    <GatePulse active={needsSignature} period={2000}>
    <WorkHubMiniCardButton style={{ paddingHorizontal: 4 }} testID="gate-entry-open-handoff" onPress={() => {
      if (!needsSignature) { onOpenHandoff?.(); return; }
      if (!stationId || !current?.shift || busy || quickSignBusy.current || state.isError) return;
      const notes = current.preparation?.notes ?? "";
      const previous = quickSignCommand.current;
      const command = previous?.expectedWatchId === current.shift.id && previous.expectedPreparationId === (current.preparation?.id ?? null) && previous.notes === notes ? previous : { operationId: Crypto.randomUUID(), expectedWatchId: current.shift.id, expectedPreparationId: current.preparation?.id ?? null, notes };
      quickSignCommand.current = command;
      quickSignBusy.current = true; setBusy(true); setError("");
      void (async () => {
        try {
          await changeOverRequest(`/${stationId}/handoff/sign`, command);
          quickSignCommand.current = null; setHandoffRequired(false);
          await refresh();
        } catch (cause) { setError(cause instanceof Error ? cause.message : ""); }
        finally { quickSignBusy.current = false; setBusy(false); }
      })();
    }} disabled={!stationId || busy || pendingWatch || Boolean(needsSignature && (!current || state.isError))} accessibilityLabel={needsSignature ? c("Sign Handoff", "Firmar relevo") : c("Prepare Handoff", "Preparar relevo")}>
      {needsSignature ? c("Sign Handoff", "Firmar relevo") : c("Prepare Handoff", "Preparar relevo")}
    </WorkHubMiniCardButton>
    </GatePulse>
    {!!error && <GateFormNotice message={error} />}
    {!!stationId && <GateDashboardAssumeWatchFlow key={`${user?.id}:${activeMembershipId}:${stationId}`} stationId={stationId} open={assumeOpen} onClose={() => setAssumeOpen(false)} onSaved={refresh} onPendingChange={setPendingWatch} />}
  </View>;
}

/** Watch status and handoff for the gate the station page already has selected. */
export default function GateStationStatus({ stationId, handoff = false, onCloseHandoff, cardHeight, fullscreen, onToggleFullscreen }: { stationId?: string; handoff?: boolean; onCloseHandoff?: () => void; cardHeight?: number; fullscreen?:boolean; onToggleFullscreen?:()=>void }) {
  const { user, activeMembershipId } = useAuth();
  const cache = useQueryClient();
  const [assumeOpen, setAssumeOpen] = useState(false);
  const [pendingWatch, setPendingWatch] = useState(false);
  const state = useQuery({
    queryKey: ["change-over-state", user?.id, activeMembershipId, user?.vendorId, user?.partnerId, stationId],
    enabled: Boolean(stationId),
    retry: false,
    refetchInterval: 5000,
    networkMode: "always",
    queryFn: () => changeOverRequest<ChangeOverState>(`/${stationId}/state`),
  });
  if (!stationId) return null;
  const current = state.data;
  const shown: ChangeOverState = current ?? {
    station: { id: stationId, name: "", site_id: 0 },
    site: { id: 0, name: "" },
    supervisor: false,
    shift: null,
    preparation: null,
    snapshot: null,
    stale: false,
    items: [],
  };
  const refresh = async () => {
    await Promise.all(["gate-watch-own-duty", "gate-watch-timeline", "gate-active-watches", "gate-native-watches"].map(key => cache.invalidateQueries({ queryKey: [key] })));
    await state.refetch();
  };
  const handoffCard = <View testID="gate-station-handoff" style={handoff ? { flex: 1, minHeight: 0 } : undefined}>
    <GateDashboardHandoffNative fullscreen={fullscreen} onToggleFullscreen={onToggleFullscreen} editOnOpen={handoff} stationId={stationId} current={shown} gatekeeperOnDuty={user?.vendorRole === "gatekeeper" || user?.vendorRole === "gate_supervisor" || user?.role === "admin"} online={!!current} readError={state.isError} pendingWatch={pendingWatch} onWebAction={() => setAssumeOpen(true)} onChanged={() => void refresh()} onClose={onCloseHandoff} />
  </View>;
  if (handoff) return <View testID="gate-anchored-handoff" style={{ height: cardHeight, minHeight: 0 }}>{handoffCard}<GateDashboardAssumeWatchFlow stationId={stationId} open={assumeOpen} onClose={() => setAssumeOpen(false)} onSaved={refresh} onPendingChange={setPendingWatch} /></View>;
  return <View testID="gate-station-status" style={{ gap: 12 }}>
    <GateDashboardAssumeWatchFlow stationId={stationId} open={assumeOpen} onClose={() => setAssumeOpen(false)} onSaved={refresh} onPendingChange={setPendingWatch} />
  </View>;
}
