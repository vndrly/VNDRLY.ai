import SphereBackButton from "@/components/SphereBackButton";
import React, { useState, type ReactNode } from "react";
import StaffingIcon from './StaffingIcon';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";

export type StaffingHostPanel = { id: "hours" | "subscriptions" | "groups" | "finance" | "roles"; label: string; content: ReactNode };
export type StaffingCategory = { key: string; title: string; count: number; addLabel: string; onAdd: () => void; content: ReactNode };
const icons = { hours: "clock", subscriptions: "credit-card", groups: "users", finance: "shield", roles: "user-check" } as const;

/** Native presentation of employees.tsx's StaffingHostCard. Callers supply authorized workflows. */
export function VendorStaffingCard({ brandPrimary, panels, categories, headerActions, dialogs }: {
  brandPrimary: string; panels: StaffingHostPanel[]; categories: StaffingCategory[];
  headerActions?: ReactNode; dialogs?: ReactNode;
}) {
  const narrow=useWindowDimensions().width<768;
  const [active, setActive] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const panel = panels.find(item => item.id === active);
  return <View testID="vendor-staffing-card" style={[styles.card, { borderColor: brandPrimary }]}>
    <View style={[styles.header,narrow&&styles.headerNarrow]}>
      <View style={styles.titleRow}><StaffingIcon name="user-check" size={20} color={brandPrimary} /><Text style={styles.title}>Staffing</Text></View>
      <View style={[styles.actions,narrow&&styles.actionsNarrow]}>{headerActions}{panels.map(item => <SphereBackButton key={item.id} size={33} color={panel?.id===item.id?brandPrimary:"#70747c"} accessibilityLabel={item.label} accessibilityState={{ selected: panel?.id === item.id }} onPress={() => setActive(current => current === item.id ? null : item.id)} overlay={<StaffingIcon name={icons[item.id]} size={16.5} color="#ffffff" />} />)}</View>
    </View>
    <View accessibilityLabel={panel?.label ?? "Staffing list"}>{panel ? panel.content : categories.map(category => <View key={category.key} style={undefined}>
      <View style={[styles.categoryRow,{minHeight:narrow?40:32}]}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: !!expanded[category.key] }} onPress={() => setExpanded(current => ({ ...current, [category.key]: !current[category.key] }))} style={styles.categoryToggle}><StaffingIcon name="user-check" size={20} color={brandPrimary} /><Text style={styles.categoryTitle}>{category.title} ({category.count})</Text></Pressable>
        <SphereBackButton size={33} color={brandPrimary} accessibilityLabel={category.addLabel} onPress={category.onAdd} overlay={<StaffingIcon name="plus" size={16.5} color="#ffffff" />} />
      </View>{expanded[category.key] && category.content}
    </View>)}</View>{dialogs}
  </View>;
}
const styles = StyleSheet.create({
  card: { borderWidth: 2, borderRadius: 14, padding: 6, backgroundColor: "#242426" },
  header: { flexDirection: "row", flexWrap: "nowrap", alignItems: "center", justifyContent: "space-between", gap: 12, paddingBottom: 8 }, headerNarrow: { flexWrap: "wrap" }, titleRow: { flexDirection: "row", alignItems: "center", alignSelf: "center", flexShrink: 1, minWidth: 0, gap: 8 },
  title: { fontFamily: "Inter_700Bold", fontSize: 17, lineHeight: 22, fontWeight: "700", color: "#ececec" },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", minWidth: 0, gap: 6 }, actionsNarrow: { width: "100%", justifyContent: "flex-start" },
  button: { height: 32, width: 32, borderWidth: 1, borderColor: "#555", borderRadius: 6, alignItems: "center", justifyContent: "center", backgroundColor: "#343436" },
  divider: { borderTopWidth: 1, borderTopColor: "#3a3a3a" },
  categoryRow: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  categoryToggle: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  categoryTitle: { fontFamily: "Inter_400Regular", fontSize: 14, lineHeight: 20, fontWeight: "400", color: "#ececec" },
});
