import { Feather } from "@expo/vector-icons";
import { useQuery } from "@tanstack/react-query";
import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import DismissibleModal from "@/components/DismissibleModal";
import { gateDashboardCardTitle } from "@/components/gate/gate-dashboard-density";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { captureAuthScope } from "@/lib/auth";
import { readProjectMilestones, type ProjectMilestone, type ProjectTimelineContext } from "@/lib/calendar-project-timeline";
import { mobileOwner } from "@/lib/work-hub-mobile";
import CreateProjectModal from "./CreateProjectModal";

const ranges = [30, 60, 90];
const dateRange = (item: ProjectMilestone) => `${new Date(item.startsAt).toLocaleString()} – ${new Date(item.endsAt).toLocaleString()}`;
const status = (item: ProjectMilestone) => (item.milestoneStatus ?? "upcoming").replaceAll("_", " ");
const dollars = (value: string | number | null | undefined) => value == null ? null
  : new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(Number(value));

export default function CalendarProjectTimelineCard({ context, width, onHeight, onCreated }: {
  context: ProjectTimelineContext; width: number; onHeight: (height: number) => void; onCreated: () => void;
}) {
  const { primary } = useColors();
  const { user, activeMembershipId } = useAuth();
  const owner = mobileOwner(user);
  const membershipRole = user?.availableMemberships?.find(membership => membership.id === activeMembershipId)?.role;
  const canManage = user && !user.managedSubcontractor
    && (user.role === "admin" || membershipRole === "admin" || user.vendorRole === "office" || user.vendorRole === "both");
  const [days, setDays] = useState(90);
  const [rangeOpen, setRangeOpen] = useState(false);
  const [hovered, setHovered] = useState<string>();
  const [focused, setFocused] = useState<string>();
  const [preview, setPreview] = useState<ProjectMilestone>();
  const [creating, setCreating] = useState(false);
  const query = useQuery({
    queryKey: ["work-hub", "project-timeline", user?.id, activeMembershipId, user?.vendorId, user?.partnerId, context.start, context.end, context.workerUserId],
    enabled: Boolean(user),
    queryFn: ({ signal }) => apiFetch(
      `/api/work-hub/calendar?start=${context.start}&end=${context.end}${context.workerUserId ? `&workerUserId=${context.workerUserId}` : ""}`,
      { signal }, captureAuthScope(),
    ),
    select: data => readProjectMilestones(data, context),
  });
  const through = Date.now() + days * 86_400_000;
  const projects = query.data?.filter(item => Date.parse(item.startsAt) <= through) ?? [];
  const closeRange = () => setRangeOpen(false);
  return <View testID="native-calendar-project-timeline" onLayout={event => onHeight(Math.ceil(event.nativeEvent.layout.height))}
    style={[styles.card, { width, borderColor: primary }]}>
    <View style={[styles.header, width < 380 && { paddingHorizontal: 8, gap: 6 }]}>
      <Feather name="check-square" size={20} color={primary} />
      <Text accessibilityRole="header" numberOfLines={1} style={gateDashboardCardTitle}>Project timeline</Text>
      <Pressable accessibilityRole="combobox" accessibilityLabel="Project timeline range"
        accessibilityValue={{ text: `${days} days` }} accessibilityState={{ expanded: rangeOpen }}
        onPress={() => setRangeOpen(true)} style={[styles.range, { borderColor: primary }]}>
        <Text style={styles.text}>{days} days</Text>
        <Feather name="chevron-down" size={16} color={primary} />
      </Pressable>
      {canManage && <View style={styles.create}>
        <View style={{ maxWidth: "100%" }}>
          <ProfileMiniCardButton inHeader borderColor={primary} icon={<Feather name="plus" size={16} color="#ececec" />}
            onPress={() => setCreating(true)}>Create Project</ProfileMiniCardButton>
        </View>
      </View>}
    </View>
    <View style={styles.content}>
      {projects.map(item => {
        const previewing = hovered === item.id || focused === item.id;
        const progress = Math.max(0, Math.min(100, Number(item.percentComplete))) || 0;
        return <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Preview ${item.title}`}
          onPress={() => { setHovered(undefined); setFocused(undefined); setPreview(item); }}
          onHoverIn={() => setHovered(item.id)} onHoverOut={() => setHovered(undefined)}
          onFocus={() => setFocused(item.id)} onBlur={() => setFocused(undefined)}
          style={[styles.milestone, { borderColor: primary, zIndex: previewing ? 1 : 0 }]}>
          <View style={styles.milestoneHeading}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.small, { color: "#b3b3b3", textTransform: "uppercase" }]}>{item.projectName} · {status(item)}</Text>
              <Text style={[styles.text, { fontSize: 16, fontWeight: "600", lineHeight: 24 }]}>{item.title}</Text>
              <Text style={styles.small}>{dateRange(item)}</Text>
            </View>
            <Text style={[styles.text, { fontSize: 16, fontWeight: "700" }]}>{item.percentComplete ?? 0}%</Text>
          </View>
          <View style={styles.track}><View style={{ width: `${progress}%`, height: 8, backgroundColor: primary }} /></View>
          {previewing && <View pointerEvents="none" style={[styles.preview, { borderColor: primary }]}>
            <Text style={[styles.small, { fontWeight: "700" }]}>{item.ownerDisplayName ?? "Unassigned owner"}</Text>
            {!!item.instructions && <Text style={styles.small}>{item.instructions}</Text>}
            {!!item.dependencyTitle && <Text style={styles.small}>Handoff: {item.dependencyTitle}</Text>}
            <Text style={[styles.small, { color: "#b3b3b3" }]}>Click for the full milestone.</Text>
          </View>}
        </Pressable>;
      })}
      {(query.isError || !projects.length) && <Text style={styles.empty}>{query.isPending ? "\u00a0" : query.isError
        ? "Project schedule unavailable. Try again when connected." : "No shared project milestones in this range."}</Text>}
    </View>
    {rangeOpen && <DismissibleModal visible transparent dismissLabel="close" onRequestClose={closeRange}>
      <View style={styles.modal}>
        <View style={[styles.options, { borderColor: primary }]}>
          <Text accessibilityRole="header" style={gateDashboardCardTitle}>Project timeline range</Text>
          {ranges.map(range => <Pressable key={range} accessibilityRole="button" accessibilityState={{ selected: range === days }}
            onPress={() => { setDays(range); closeRange(); }} style={styles.option}>
            <Text style={[styles.text, range === days && { color: primary }]}>{range} days</Text>
          </Pressable>)}
        </View>
      </View>
    </DismissibleModal>}
    {preview && <MilestoneDetails item={preview} onClose={() => setPreview(undefined)} />}
    {creating && canManage && <CreateProjectModal owner={owner} gateSupervisor={user.vendorRole === "gate_supervisor"}
      onClose={() => setCreating(false)} onCreated={() => {
        setCreating(false);
        void query.refetch();
        onCreated();
      }} />}
  </View>;
}

function MilestoneDetails({ item, onClose }: { item: ProjectMilestone; onClose: () => void }) {
  const { primary } = useColors();
  const fields = [
    ["Dates", dateRange(item)], ["Status", status(item)], ["Completion", `${item.percentComplete ?? 0}%`],
    ["Owner", item.ownerDisplayName ?? "Unassigned"], ["Location", item.siteName], ["Instructions", item.instructions],
    ["Related handoff", item.dependencyTitle], ["Blockers", item.blockers], ["Ticket", item.ticketNumber],
    ["AFE", item.afeCode], ["Budget", dollars(item.budgetAmount)], ["Budget used", dollars(item.budgetUsedAmount)],
    ["Invoiced", dollars(item.invoicedAmount)], ["Invoice", item.invoiceReference],
  ];
  return <DismissibleModal visible transparent dismissLabel="close" onRequestClose={onClose}>
    <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 16 }}>
      <View style={[styles.options, { borderColor: primary, gap: 12 }]}>
        <View>
          <Text accessibilityRole="header" style={gateDashboardCardTitle}>{item.title}</Text>
          <Text style={styles.small}>{item.projectName ?? "Project milestone"}</Text>
        </View>
        {fields.filter(([, value]) => value).map(([label, value]) => <View key={label}>
          <Text style={[styles.small, { color: "#b3b3b3" }]}>{label}</Text>
          <Text style={styles.text}>{value}</Text>
        </View>)}
      </View>
    </ScrollView>
  </DismissibleModal>;
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#242426", borderWidth: 2, borderRadius: 16 },
  header: { flexDirection: "row", alignItems: "center", gap: 8, padding: 16, minHeight: 68 },
  range: { width: 90, height: 36, borderRadius: 999, borderWidth: 2, paddingHorizontal: 10,
    flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  create: { flex: 1, minWidth: 0, alignItems: "flex-end" },
  content: { paddingHorizontal: 16, paddingBottom: 24, gap: 12 },
  milestone: { padding: 16, borderWidth: 2, borderRadius: 16 },
  milestoneHeading: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  track: { height: 8, borderRadius: 4, backgroundColor: "#3a3a3a", marginTop: 12, overflow: "hidden" },
  preview: { position: "absolute", top: "100%", marginTop: 8, left: 16, right: 16, borderWidth: 2, borderRadius: 16,
    backgroundColor: "#242426", padding: 12 },
  text: { color: "#ececec", fontSize: 14 },
  small: { color: "#ececec", fontSize: 12, lineHeight: 16 },
  empty: { color: "#b3b3b3", fontSize: 14, lineHeight: 21, textAlign: "center", paddingVertical: 24 },
  modal: { flex: 1, justifyContent: "center", padding: 16 },
  options: { backgroundColor: "#242426", borderRadius: 12, borderWidth: 2, padding: 12 },
  option: { borderTopWidth: 1, borderColor: "#3a3a3a", minHeight: 40, justifyContent: "center" },
});
