import { StyleSheet, Text, View } from "react-native";

export const operationalStatusPalette = {
  active: { backgroundColor: "#1a3d2a", borderColor: "#41b06a", color: "#86efac" },
  inactive: { backgroundColor: "#393d43", borderColor: "#777d86", color: "#d4d7dc" },
};

export function OperationalStatusPill({ active, label, testID }: {
  active: boolean;
  label: string;
  testID?: string;
}) {
  const { backgroundColor, borderColor, color } = operationalStatusPalette[active ? "active" : "inactive"];
  return (
    <View testID={testID} accessibilityRole="text" accessibilityLabel={label}
      style={[styles.pill, { backgroundColor, borderColor }]}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.label, { color }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: 5, minHeight: 23, paddingHorizontal: 10, paddingVertical: 2,
    borderWidth: 1, borderRadius: 999,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  label: { fontSize: 12, fontWeight: "700" },
});
