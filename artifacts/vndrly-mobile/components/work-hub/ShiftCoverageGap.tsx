import React, { useState } from "react";
import { Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import {
  GateShiftStaffingCandidatesSchema,
  WorkforceOffersSchema,
  type GateShiftStaffingCandidates,
  type WorkforceOfferReceipt,
  type WorkforceRoster,
} from "@workspace/api-zod";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import { apiFetch } from "@/lib/api";
import type { ShiftOfferCommand } from "@/lib/work-hub-shift-offer";

export type ShiftGap = {
  id: string;
  shiftId: string;
  shiftTitle?: string;
  startsAt: string;
  assignedCount: number;
  requiredCount: number;
  state: string;
};
export type ShiftEmployee = Omit<WorkforceRoster["employees"][number], "vendorPeopleId"> & { vendorPeopleId: number | null };
type Candidate = GateShiftStaffingCandidates["candidates"][number];
type Copy = (en: string, es: string) => string;
const ink = "#ececec";
const muted = "#b3b3b3";

function isEligible(evidence: GateShiftStaffingCandidates, candidate: Candidate) {
  return evidence.qualificationConfiguration !== "unknown" &&
    candidate.qualificationState !== "missing_or_unverified" &&
    candidate.eligibility.allowed && !candidate.eligibility.overrideRequired &&
    candidate.requirements.every(requirement => requirement.currentRecorded && requirement.vendorVerified);
}

function offerStatus(status: WorkforceOfferReceipt["status"], c: Copy) {
  return status === "pending" ? c("Offered · Pending", "Ofrecido · Pendiente")
    : status === "accepted" ? c("Accepted", "Aceptado") : c("Declined", "Rechazado");
}

export function ShiftCoverageGap({ gap, identity, headers, staff, canOffer, disabled, onSelect, onOffer, onOpenShift, c }: {
  gap: ShiftGap; identity: string; headers: Record<string, string>; staff: ShiftEmployee[];
  canOffer: boolean; disabled: boolean; onSelect: (employee: ShiftEmployee) => void;
  onOffer: (command: ShiftOfferCommand) => Promise<void>; onOpenShift: () => void; c: Copy;
}) {
  const [open, setOpen] = useState(false);
  const base = `/api/work-hub/shifts/${encodeURIComponent(gap.shiftId)}`;
  const candidates = useQuery({
    queryKey: ["work-hub", "workforce-candidates", identity, gap.shiftId],
    queryFn: async ({ signal }) => GateShiftStaffingCandidatesSchema.parse(await apiFetch(`${base}/staffing-candidates`, { headers, signal })),
    enabled: open && canOffer,
    retry: false,
  });
  const offers = useQuery({
    queryKey: ["work-hub", "workforce-offers", identity, gap.shiftId],
    queryFn: async ({ signal }) => WorkforceOffersSchema.parse(await apiFetch(`${base}/offers`, { headers, signal })),
    enabled: open && canOffer,
    retry: false,
    refetchInterval: 15000,
  });
  const title = gap.shiftTitle ?? c("Gate shift", "Turno de acceso");
  const startsAt = Date.parse(gap.startsAt);
  const otherOffers = offers.isSuccess
    ? offers.data.offers.filter(row => !candidates.data?.candidates.some(candidate => candidate.userId === row.workerUserId))
    : [];
  return <View style={{ borderTopWidth: 1, borderTopColor: "#3a3a3a" }}>
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded: open }}
      onPress={() => setOpen(value => !value)} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 9, gap: 8 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: ink, fontSize: 14, fontWeight: "600" }}>{title}</Text>
        <Text style={{ color: muted, fontSize: 12 }}>{gap.assignedCount} / {gap.requiredCount} {c("assigned", "asignados")}{Number.isFinite(startsAt) ? ` · ${new Date(startsAt).toLocaleString()}` : ""}</Text>
      </View>
      <Feather name={open ? "chevron-down" : "chevron-right"} size={18} color="#a3a3a3" />
    </Pressable>
    {open && <View style={{ paddingLeft: 10, paddingBottom: 8, gap: 8 }}>
      {!canOffer && <Text style={{ color: muted }}>{c("Open the schedule to review coverage with your supervisor.", "Abra el calendario para revisar la cobertura con su supervisor.")}</Text>}
      {canOffer && (candidates.isPending || offers.isPending) &&
        <Text accessibilityLiveRegion="polite" style={{ color: muted }}>{c("Checking employees and saved offers…", "Consultando empleados y ofertas guardadas…")}</Text>}
      {canOffer && (candidates.isError || offers.isError) &&
        <Text accessibilityLiveRegion="polite" style={{ color: muted }}>{c("Staffing records are unavailable. Refresh before offering this shift.", "Los registros no están disponibles. Actualice antes de ofrecer este turno.")}</Text>}
      {canOffer && candidates.isSuccess && !candidates.data.candidates.length &&
        <Text style={{ color: muted }}>{c("No eligible company gatekeepers were returned.", "No se recibieron empleados de acceso elegibles.")}</Text>}
      {canOffer && candidates.isSuccess && candidates.data.candidates.map(candidate => {
        const eligible = isEligible(candidates.data, candidate);
        const prior = offers.isSuccess ? offers.data.offers.filter(row => row.workerUserId === candidate.userId).at(-1) : undefined;
        const employee: ShiftEmployee = staff.find(row => row.userId === candidate.userId) ?? {
          userId: candidate.userId, vendorPeopleId: candidate.vendorPeopleId, name: candidate.name,
          onCall: "unknown", onShift: null, shiftStartedAt: null, assignment: null, profileHref: null, canMessage: false,
        };
        const blocked = disabled || !offers.isSuccess || !eligible || offers.data.shiftVersion !== candidates.data.shiftVersion || !(startsAt > Date.now());
        const offerLabel = c("Offer Shift", "Ofrecer turno");
        return <View key={candidate.userId} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={candidate.name} onPress={() => onSelect(employee)}
            style={{ flex: 1, minHeight: 44, justifyContent: "center" }}>
            <Text style={{ color: candidate.pickupShifts?.optedIn ? "#4ade80" : ink, fontWeight: "600" }}>{candidate.name}</Text>
            {candidate.pickupShifts?.optedIn && <Text style={{ color: "#4ade80" }}>{c("Pickup Shift", "Turno extra")}</Text>}
            <Text style={{ color: muted, fontSize: 12 }}>{eligible ? c("Eligible for this shift", "Elegible para este turno") : c("Staffing eligibility needs review", "Revisar elegibilidad del personal")}</Text>
          </Pressable>
          {prior
            ? <Text style={{ color: muted, fontSize: 12 }}>{offerStatus(prior.status, c)}</Text>
            : <Pressable accessibilityRole="button" accessibilityLabel={offerLabel} disabled={blocked}
              style={{ minHeight: 44, justifyContent: "center", opacity: blocked ? 0.5 : 1 }}
              onPress={() => {
                if (!blocked && startsAt > Date.now()) void onOffer({ shiftId: gap.shiftId, expectedVersion: candidates.data.shiftVersion, workerUserId: candidate.userId });
              }}>
              <Text style={{ color: ink, fontWeight: "600" }}>{offerLabel}</Text>
            </Pressable>}
        </View>;
      })}
      {canOffer && candidates.data?.truncated &&
        <Text style={{ color: muted }}>{c("Showing the first 25 eligible records. Open the schedule to review more.", "Se muestran los primeros 25 registros. Abra el calendario para revisar más.")}</Text>}
      {canOffer && otherOffers.map(row => (
        <View key={row.id} style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
          <Text style={{ color: ink, fontWeight: "600" }}>{row.workerName}</Text>
          <Text style={{ color: muted, fontSize: 12 }}>{offerStatus(row.status, c)}</Text>
        </View>
      ))}
      <Pressable accessibilityRole="link" onPress={onOpenShift} style={{ minHeight: 44, justifyContent: "center" }}>
        <Text style={{ color: ink, textDecorationLine: "underline" }}>{c("Open shift", "Abrir turno")}</Text>
      </Pressable>
    </View>}
  </View>;
}
