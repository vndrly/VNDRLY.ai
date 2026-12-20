import React, { type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
export type StaffingSummary = { id: string | number; name: string; email?: string | null; phone?: string | null; role: string; enrollment: ReactNode; remove?: ReactNode; action?: ReactNode; onOpen: () => void };
/** The web roster's <=900px layout, including its labeled fields. */
export default function StaffingSummaryList({ people, emptyText = "No employees added yet" }: { people: StaffingSummary[]; emptyText?: string; showEmptyColumns?: boolean }) {
  if (!people.length) return <Text style={styles.empty}>{emptyText}</Text>;
  return <View accessibilityLabel="Staffing summaries">{people.map((person, index) => <View key={person.id} style={[styles.row, index < people.length - 1 && styles.border]}>
    <View style={styles.nameRow}><Pressable accessibilityRole="button" onPress={person.onOpen} style={styles.nameButton}><Text style={styles.name}>{person.name}</Text></Pressable>{person.remove}</View>
    <Text style={styles.text}><Text style={styles.label}>Email: </Text>{person.email || "—"}</Text>
    <View style={styles.fields}><Text style={[styles.text, styles.half]}><Text style={styles.label}>Phone: </Text>{person.phone || "—"}</Text><View style={styles.half}><Text style={styles.text}><Text style={styles.label}>Role: </Text>{person.role}</Text>{person.action}</View></View>
    <View style={styles.invite}><Text style={styles.label}>Sent Invite: </Text>{person.enrollment}</View>
  </View>)}</View>;
}
const styles = StyleSheet.create({
  row: { paddingVertical: 10, gap: 4 }, border: { borderBottomWidth: 1, borderBottomColor: "#3a3a3a" },
  text: { fontFamily: "Inter_400Regular", color: "#ececec", fontSize: 14, lineHeight: 20 }, label: { fontFamily: "Inter_400Regular", color: "#b3b3b3", fontSize: 11 },
  empty: { fontFamily: "Inter_400Regular", color: "#b3b3b3", fontSize: 12, paddingVertical: 12 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 10 }, nameButton: { flex: 1, minHeight: 32, justifyContent: "center" },
  name: { fontFamily: "Inter_400Regular", color: "#ececec", fontSize: 12, fontWeight: "400" },
  fields: { flexDirection: "row", gap: 10 }, half: { flex: 1 }, invite: { flexDirection: "row", alignItems: "center", flexWrap: "wrap" },
});
