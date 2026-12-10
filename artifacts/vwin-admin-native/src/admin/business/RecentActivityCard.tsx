import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAdmin } from "../../shared/context";
import { useRemote } from "../../shared/data";
import { Card, Notice, useCardSurfaces } from "../../shared/ui";

type Activity = {
  id: number;
  ticketId: number;
  action?: string;
  siteName?: string | null;
  vendorName?: string | null;
  workTypeName?: string | null;
  timestamp?: string;
  needsAttention?: boolean;
  lifecycleState?: string | null;
};

const statusLabel: Record<string, string> = {
  draft: "Draft",
  initiated: "Initiated",
  in_progress: "In Progress",
  pending_review: "Pending Review",
  completed: "Completed",
  submitted: "Submitted",
  kicked_back: "Kicked Back",
  approved: "Approved",
  awaiting_payment: "Approval 2",
  funds_dispersed: "Approval 3",
  awaiting_acceptance: "Awaiting Acceptance",
  denied: "Denied",
  cancelled: "Cancelled",
};

const statusColor: Record<string, string> = {
  awaiting_acceptance: "#F59E0B",
  draft: "#9CA3AF",
  initiated: "#38BDF8",
  in_progress: "#3260CD",
  pending_review: "#F59E0B",
  completed: "#9CA3AF",
  submitted: "#65A30D",
  approved: "#15803D",
  awaiting_payment: "#15803D",
  funds_dispersed: "#166534",
  denied: "#DC2626",
  kicked_back: "#DC2626",
  cancelled: "#DC2626",
};

const lifecycleLabel: Record<string, string> = {
  pending_arrival: "Pending Arrival",
  en_route: "En Route",
  on_location: "On Location",
  on_site: "On Site",
  off_site: "Off Site",
};

function rowsOf(value: unknown): Activity[] {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object" && Array.isArray((value as { items?: Activity[] }).items)) return (value as { items: Activity[] }).items;
  return [];
}

export default function RecentActivityCard() {
  const { api, appearance, contextKey, navigate, brand } = useAdmin();
  const surfaces = useCardSurfaces();
  const activity = useRemote<unknown>(`recent-activity:${contextKey}`, () => api.get("/api/dashboard/recent-activity"));
  const rows = rowsOf(activity.data)
    .slice()
    .sort((left, right) => Date.parse(String(right.timestamp ?? "")) - Date.parse(String(left.timestamp ?? "")))
    .slice(0, 25);
  return (
    <Card title="Recent Activity" icon="clock" testID="dashboard-recent-activity" style={styles.card} titleAccessory={<View style={styles.pulse} />}>
      {activity.error && !activity.data ? <Notice>Unable to load recent activity.</Notice> : null}
      {activity.data && rows.length === 0 ? <Text style={styles.empty}>No recent activity</Text> : null}
      <View style={styles.list}>
        {rows.map((row) => {
          const status = String(row.action ?? "");
          const phase = row.lifecycleState ? lifecycleLabel[row.lifecycleState] ?? row.lifecycleState.replaceAll("_", " ") : "";
          return (
            <Pressable
              key={row.id}
              accessibilityRole="link"
              testID={`activity-item-${row.id}`}
              onPress={() => navigate(`/tickets/${row.ticketId}`)}
              style={[styles.item, { borderColor: brand.primary, backgroundColor: surfaces.record }, appearance === "web" && styles.webItem]}
            >
              <View style={styles.copy}>
                <View style={styles.heading}>
                  <Text style={styles.tracking}>{`Tracking #${row.ticketId}`}</Text>
                  <Text style={styles.time}>{row.timestamp ? new Date(row.timestamp).toLocaleString() : ""}</Text>
                </View>
                <Text style={[styles.place, { color: brand.primary }]}>{`${row.siteName || "—"} | ${row.vendorName || "—"}`}</Text>
                <Text style={styles.service}>{row.workTypeName || "—"}</Text>
                {row.needsAttention ? <Text style={styles.attention}>Needs attention</Text> : null}
              </View>
              <View style={styles.status}>
                <Text style={[styles.statusText, { color: statusColor[status] ?? "#ececec" }]}>{statusLabel[status] ?? status.replaceAll("_", " ")}</Text>
                {phase ? <Text style={styles.phase}>{phase}</Text> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 12 },
  pulse: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#ffffff" },
  list: { gap: 8 },
  item: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    padding: 12,
    borderWidth: 2,
    borderRadius: 12,
    backgroundColor: "rgba(39,70,95,0.5)",
  },
  webItem: { backgroundColor: "#242426" },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  heading: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", gap: 8 },
  tracking: { color: "#ececec", fontSize: 14, lineHeight: 20, fontWeight: "600" },
  time: { color: "#bdc7d2", fontSize: 12, lineHeight: 18 },
  place: { fontSize: 12, lineHeight: 18 },
  service: { color: "#bdc7d2", fontSize: 12, lineHeight: 18 },
  attention: { color: "#fbbf24", fontSize: 12, lineHeight: 18 },
  status: { alignItems: "flex-end", maxWidth: 160, gap: 4 },
  statusText: { fontSize: 12, lineHeight: 18, fontWeight: "600", textAlign: "right" },
  phase: { color: "#bdc7d2", fontSize: 12, lineHeight: 18, textAlign: "right" },
  empty: { color: "#bdc7d2", fontSize: 14, lineHeight: 20, textAlign: "center", paddingVertical: 24 },
});
