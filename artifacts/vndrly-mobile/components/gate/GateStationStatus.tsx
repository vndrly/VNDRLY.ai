import React, { useState } from "react";
import { View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Crypto from "expo-crypto";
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
  const [, setPromptSign] = useState(false);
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
  const refresh = async () => {
    await Promise.all(["change-over-state", "gate-watch-own-duty", "gate-watch-timeline", "gate-active-watches", "gate-native-watches"].map(key => cache.invalidateQueries({ queryKey: [key] })));
    await state.refetch();
  };
  const press = async () => {
    if (!stationId || !current || busy) return;
    if (ownWatch && current.shift && !signed) { setPromptSign(true); onOpenHandoff?.(); return; }
    setBusy(true);
    try {
      if (ownWatch && current.shift) {
        await changeOverRequest(`/${stationId}/watch/release`, { expectedShiftId: current.shift.id, notes: current.preparation?.notes ?? "" });
        setPromptSign(false);
      } else {
        const watch = current.shift ?? current.releasedWatch;
        const prep = current.preparation;
        await changeOverRequest(`/${stationId}/watch/assume`, {
          operationId: Crypto.randomUUID(),
          source: "ios",
          expectedWatchId: watch?.id ?? null,
          preparationId: prep?.id ?? null,
          reviewedRevision: current.snapshot?.revision,
          acknowledged: true,
          allowUnprepared: !prep,
        });
      }
      await refresh();
    } finally { setBusy(false); }
  };
  return <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
    <WorkHubMiniCardButton testID="gate-entry-watch" onPress={() => void press()} disabled={!stationId || !current || busy}>
      {ownWatch ? c("Release Watch", "Liberar guardia") : c("Assume Watch", "Asumir guardia")}
    </WorkHubMiniCardButton>
    <WorkHubMiniCardButton testID="gate-entry-open-handoff" onPress={() => onOpenHandoff?.()} disabled={busy} accessibilityLabel={c("Sign Handoff", "Firmar relevo")}>
      {c("Sign Handoff", "Firmar relevo")}
    </WorkHubMiniCardButton>
  </View>;
}

/** Watch status and handoff for the gate the station page already has selected. */
export default function GateStationStatus({ stationId, handoff = false, onCloseHandoff }: { stationId?: string; handoff?: boolean; onCloseHandoff?: () => void }) {
  const { user, activeMembershipId } = useAuth();
  const cache = useQueryClient();
  const [assumeOpen, setAssumeOpen] = useState(false);
  const [pendingWatch, setPendingWatch] = useState(false);
  const [busy, setBusy] = useState(false);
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
  const ownShift = current?.shift?.operator_id === user?.id;
  const refresh = async () => {
    await Promise.all(["gate-watch-own-duty", "gate-watch-timeline", "gate-active-watches", "gate-native-watches"].map(key => cache.invalidateQueries({ queryKey: [key] })));
    await state.refetch();
  };
  const releaseWatch = async () => {
    if (!current?.shift || !ownShift || busy) return;
    setBusy(true);
    try {
      await changeOverRequest(`/${stationId}/watch/release`, { expectedShiftId: current.shift.id, notes: current.preparation?.notes ?? "" });
      await refresh();
    } finally { setBusy(false); }
  };
  const handoffCard = <View testID="gate-station-handoff">
    <GateDashboardHandoffNative stationId={stationId} current={shown} gatekeeperOnDuty={user?.vendorRole === "gatekeeper" || user?.vendorRole === "gate_supervisor" || user?.role === "admin"} online={!!current} readError={state.isError} pendingWatch={pendingWatch} onWebAction={() => setAssumeOpen(true)} onChanged={() => void refresh()} onClose={onCloseHandoff} />
  </View>;
  if (handoff) return <View testID="gate-anchored-handoff" style={{ gap: 12 }}>{handoffCard}<GateDashboardAssumeWatchFlow stationId={stationId} open={assumeOpen} onClose={() => setAssumeOpen(false)} onSaved={refresh} onPendingChange={setPendingWatch} /></View>;
  return <View testID="gate-station-status" style={{ gap: 12 }}>
    <GateDashboardAssumeWatchFlow stationId={stationId} open={assumeOpen} onClose={() => setAssumeOpen(false)} onSaved={refresh} onPendingChange={setPendingWatch} />
  </View>;
}
