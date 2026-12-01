import React, { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import AuthedImage from "@/components/AuthedImage";
import DismissibleModal from "@/components/DismissibleModal";
import GateSelectField from "@/components/GateSelectField";
import TogglePillButton from "@/components/TogglePillButton";
import { gateDashboardCardTitle, gateDashboardRowTitle, gateDashboardTitleIcon } from "@/components/gate/gate-dashboard-density";
import { useAuth } from "@/hooks/use-auth";
import { useBrand } from "@/hooks/use-brand";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { mobileOwner } from "@/lib/work-hub-mobile";
import { coverageCategories } from "../../../vndrly/src/components/work-hub/coverage-gap-model";
import { gapSummary, useCalendarCoverage } from "./useCalendarCoverage";

type Owner = NonNullable<ReturnType<typeof mobileOwner>>;
const muted = { color: "#b3b3b3", fontSize: 12, lineHeight: 18 } as const;
const body = { color: "#ececec", fontSize: 12, lineHeight: 18 } as const;
const actionRow = { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 } as const;

export default function CalendarCoverageCard({ width, compact, onHeight }: {
  width: number; compact: boolean; onHeight: (height: number) => void;
}) {
  const { user, activeMembershipId } = useAuth();
  const { primary } = useColors();
  const identity = JSON.stringify([user?.id, activeMembershipId, user?.vendorId, user?.partnerId]);
  const owner = mobileOwner(user);
  const minHeight = compact ? 32 : 40;
  return <View testID="native-calendar-coverage" accessibilityLabel="Coverage Gaps"
    onLayout={event => onHeight(Math.ceil(event.nativeEvent.layout.height))}
    style={{ width, backgroundColor: "#242426", borderColor: primary, borderWidth: 2, borderRadius: 16, paddingTop: 16, paddingHorizontal: 16 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Feather name="alert-triangle" size={20} color={primary} style={gateDashboardTitleIcon} />
      <Text accessibilityRole="header" style={gateDashboardCardTitle}>Coverage Gaps</Text>
    </View>
    <Text style={[muted, { color: "#a3a3a3", marginLeft: 28, marginTop: 2, marginBottom: 8 }]}>Unfilled shifts and coverage requests across all sites</Text>
    {owner ? <CoverageRows key={identity} owner={owner} identity={identity} rowHeight={minHeight} />
      : user?.role === "admin" ? <CompanyCoverage key={identity} identity={identity} rowHeight={minHeight} />
      : <Text style={body}>Select a company workspace to review coverage.</Text>}
  </View>;
}

function CompanyCoverage({ identity, rowHeight }: { identity: string; rowHeight: number }) {
  const [selection, setSelection] = useState("");
  const companies = useQuery({
    queryKey: ["native-coverage-companies", identity],
    queryFn: async ({ signal }) => {
      const [partners, vendors] = await Promise.all([
        apiFetch<{ id: number; name: string }[]>("/api/partners", { signal }),
        apiFetch<{ id: number; name: string }[]>("/api/vendors", { signal }),
      ]);
      return [...partners.map(company => ({ value: `partner:${company.id}`, label: `Partner · ${company.name}` })),
        ...vendors.map(company => ({ value: `vendor:${company.id}`, label: `Vendor · ${company.name}` }))];
    },
  });
  const [type, id] = selection.split(":");
  return <View style={{ paddingBottom: 16, gap: 12 }}>
    <Text style={gateDashboardRowTitle}>Company</Text>
    <GateSelectField testID="coverage-company" label="Company" value={selection} onChange={setSelection}
      options={[{ value: "", label: "Select a company" }, ...(companies.data ?? [])]} />
    {!!id && (type === "partner" || type === "vendor") && <CoverageRows key={selection} owner={{ type, id: Number(id) }} identity={identity} rowHeight={rowHeight} />}
  </View>;
}

function CoverageRows({ owner, identity, rowHeight }: { owner: Owner; identity: string; rowHeight: number }) {
  const { primary } = useColors();
  const state = useCalendarCoverage(owner, identity);
  const { query, category, saving, pending } = state;
  return <>
    <Text style={[muted, { marginBottom: 8 }]}>Next 7 Days</Text>
    {query.isError && <Pressable accessibilityRole="button" accessibilityLabel="Retry coverage" onPress={() => void query.refetch()}>
      <Text accessibilityRole="alert" style={[body, { color: "#fca5a5", marginBottom: 8 }]}>Coverage could not load completely. Retry</Text>
    </Pressable>}
    <ScrollView style={{ maxHeight: 640 }} nestedScrollEnabled>
      {coverageCategories.map(label => {
        const rows = query.data?.gaps.filter(gap => gap.category === label) ?? [];
        const expanded = category === label;
        const value = query.isError ? "Unavailable" : query.data ? `${rows.length} total` : undefined;
        return <View key={label}>
          <Pressable accessibilityRole="button" accessibilityLabel={[label, value].filter(Boolean).join(" ")}
            accessibilityState={{ expanded, disabled: saving }} disabled={saving}
            onPress={() => { if (!pending) state.setCategory(expanded ? null : label); }}
            style={({ pressed }) => ({ minHeight: rowHeight, paddingBottom: 1, borderTopWidth: 1, borderTopColor: "#3a3a3a",
              flexDirection: "row", alignItems: "center", gap: 11, backgroundColor: expanded || pressed ? `${primary}14` : undefined })}>
            <Feather name="calendar" size={19} color={primary} />
            <Text style={[gateDashboardRowTitle, { flex: 1, lineHeight: 17 }]}>{label}</Text>
            {value && <Text style={[muted, { fontSize: 13, lineHeight: 15 }]}>{value}</Text>}
            <Feather name="chevron-right" size={18} color="#a3a3a3" style={expanded ? { transform: [{ rotate: "90deg" }] } : undefined} />
          </Pressable>
          {expanded && <View accessibilityLabel={`${label} details`} style={{ paddingLeft: 30, paddingBottom: 12 }}>
            {query.isSuccess && !rows.length && <Text style={body}>No recorded gaps in this category.</Text>}
            {rows.map(gap => {
              const disabled = saving || (pending && state.chosen?.id !== gap.id);
              const onPress = () => state.openGap(gap);
              return <View key={gap.id} style={{ borderWidth: 1, borderColor: "#57595e", borderRadius: 12, padding: 12, marginTop: 8, gap: 6 }}>
                <View style={{ flexDirection: "row", alignItems: "center", minHeight: rowHeight, gap: 12 }}>
                  <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={[gateDashboardRowTitle, { lineHeight: 17 }]}>{gap.title}</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}><Text style={muted}>(Re)Assign</Text></Pressable>
                </View>
                <Text numberOfLines={1} style={muted}>{gapSummary(gap)}</Text>
              </View>;
            })}
          </View>}
        </View>;
      })}
    </ScrollView>
    {query.data?.readOnly && <Text style={body}>Read-only preview: assignments are not saved.</Text>}
    {!!state.message && <Text accessibilityLiveRegion="polite" style={body}>{state.message}</Text>}
    {state.chosen && state.open && <CoverageAssignment state={state} />}
  </>;
}

function CoverageAssignment({ state }: { state: ReturnType<typeof useCalendarCoverage> }) {
  const { primary } = useColors();
  const brand = useBrand();
  const gap = state.chosen!;
  const readOnly = state.query.data?.readOnly;
  const canAssign = Boolean(gap.shift && gap.requestStatus !== "pending" && (!gap.awaitingAcknowledgment || state.reassigning));
  const submitDisabled = !state.canReview || readOnly || state.saving;
  const originalName = gap.shift?.assigneeNames?.[String(gap.originalUserId)] ?? state.schedule?.people.find(person => person.id === gap.originalUserId)?.name ?? "another gatekeeper";
  const logo = brand.logoSquareUrl || brand.logoUrl;
  return <DismissibleModal visible transparent contentHasCloseControl dismissDisabled={state.saving} animationType="fade" onRequestClose={state.close}>
    <View style={{ flex: 1, backgroundColor: "#0008", justifyContent: "center", alignItems: "center", padding: 12 }}>
      <View role="dialog" accessibilityLabel="(Re)Assign Coverage"
        style={{ width: "100%", maxWidth: 640, maxHeight: "93%", gap: 12, padding: 16, backgroundColor: "#242426", borderWidth: 2, borderColor: primary, borderRadius: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", minHeight: 48, gap: 10 }}>
          {logo && <AuthedImage uri={logo} accessibilityLabel={brand.name ?? undefined} style={{ width: 40, height: 40 }} resizeMode="contain" />}
          <Text accessibilityRole="header" style={[gateDashboardCardTitle, { flex: 1 }]}>(Re)Assign Coverage</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close (re)assign coverage" disabled={state.saving} onPress={state.close}>
            <Feather name="x" size={18} color={primary} />
          </Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingHorizontal: 4 }}>
          <Text accessibilityRole="header" style={gateDashboardCardTitle}>{gap.title}</Text>
          {gap.shift ? <Text style={muted}>{gapSummary(gap)} · {gap.shift.timezone}</Text>
            : <Text style={muted}>Use Set/Edit a recurring shift to define this gate’s staffing first.</Text>}
          {gap.requestStatus === "pending" && <View style={actionRow}>
            <TogglePillButton disabled={readOnly || state.saving || state.decisionAttempt?.decision === "declined"} onPress={() => void state.decide("approved")}>{state.decisionAttempt?.decision === "approved" ? "Retry approval" : "Approve"}</TogglePillButton>
            <TogglePillButton disabled={readOnly || state.saving || state.decisionAttempt?.decision === "approved"} onPress={() => void state.decide("declined")}>{state.decisionAttempt?.decision === "declined" ? "Retry decline" : "Decline"}</TogglePillButton>
          </View>}
          {gap.awaitingAcknowledgment && <View style={actionRow}>
            <TogglePillButton onPress={() => { state.close(); router.push(`/work-hub/chat?view=calls&person=${gap.originalUserId}` as never); }}>Call</TogglePillButton>
            <TogglePillButton onPress={() => { state.close(); router.push(`/work-hub/chat?person=${gap.originalUserId}` as never); }}>Chat</TogglePillButton>
            <TogglePillButton disabled={state.pending || state.saving} onPress={() => state.setReassigning(!state.reassigning)}>{state.reassigning ? "Cancel" : "Reassign"}</TogglePillButton>
          </View>}
          {canAssign && <>
            <View accessibilityLabel="Coverage replacement type" style={actionRow}>
              <Pressable accessibilityRole="button" accessibilityState={{ selected: state.kind === "temporary" }} disabled={state.pending || state.saving} onPress={() => state.chooseKind("temporary")}>
                <Text style={[gateDashboardRowTitle, state.kind === "temporary" && { color: primary }]}>TEMP</Text>
              </Pressable>
              <Pressable accessibilityRole="switch" accessibilityLabel="TEMP / PERM" accessibilityState={{ checked: state.kind === "permanent" }} disabled={state.pending || state.saving}
                onPress={() => state.chooseKind(state.kind === "temporary" ? "permanent" : "temporary")}
                style={{ width: 44, height: 24, borderRadius: 12, padding: 3, backgroundColor: state.kind === "permanent" ? primary : "#6b7280", alignItems: state.kind === "permanent" ? "flex-end" : "flex-start" }}>
                <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: "#fff" }} />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityState={{ selected: state.kind === "permanent" }} disabled={state.pending || state.saving} onPress={() => state.chooseKind("permanent")}>
                <Text style={[gateDashboardRowTitle, state.kind === "permanent" && { color: primary }]}>PERM</Text>
              </Pressable>
            </View>
            <Text style={muted}>{state.kind === "temporary" ? "This shift only" : "Recurring assignment from this shift onward"}</Text>
            <Text style={gateDashboardRowTitle}>Select Gatekeeper</Text>
            <GateSelectField testID="coverage-gatekeeper" label="Coverage replacement gatekeeper" value={state.selection ? String(state.selection.id) : ""}
              onChange={value => state.chooseWorker(value ? Number(value) : undefined)}
              disabled={Boolean(state.attempt) || state.candidates.isFetching || !state.candidates.isSuccess || state.saving}
              options={[{ value: "", label: "Select a gatekeeper" }, ...state.people.map(person => ({ value: String(person.id),
                label: person.name + (person.scheduleConflict ? " — scheduled elsewhere" : "") }))]} />
            {state.candidates.isError && <Pressable accessibilityRole="button" onPress={() => void state.candidates.refetch()}><Text accessibilityRole="alert" style={body}>Gatekeepers could not load. Retry</Text></Pressable>}
            {state.candidates.isSuccess && !state.candidates.isFetching && !state.people.length && <Text style={body}>No gatekeepers fit this schedule.</Text>}
            {(state.conflicts.length > 0 || state.selection?.scheduleConflict) && <Text accessibilityRole="alert" style={body}>This gatekeeper has a schedule conflict.</Text>}
            {state.review && gap.originalUserId && <>
              <Text style={body}>This shift is assigned to {originalName}. Transfer responsibility to {state.selection?.name}?</Text>
              <View style={actionRow}>
                <TogglePillButton disabled={Boolean(state.attempt) || state.saving} onPress={() => state.setReview(false)}>Cancel</TogglePillButton>
                <TogglePillButton disabled={submitDisabled} onPress={() => void state.save()}>{state.saving ? "Saving…" : state.attempt ? "Retry transfer" : "Yes Reassign Shift"}</TogglePillButton>
              </View>
            </>}
          </>}
          {!!state.message && <Text accessibilityLiveRegion="polite" style={body}>{state.message}</Text>}
          {canAssign && <View style={[actionRow, { justifyContent: "flex-end", marginTop: 4 }]}>
            <TogglePillButton disabled={submitDisabled} onPress={() => gap.originalUserId ? state.setReview(true) : void state.save()}>{state.saving ? "Assigning…" : state.attempt ? "Retry (Re)Assign" : "(Re)Assign"}</TogglePillButton>
          </View>}
        </ScrollView>
        <TogglePillButton disabled={state.saving} onPress={state.close}>Close</TogglePillButton>
      </View>
    </View>
  </DismissibleModal>;
}
