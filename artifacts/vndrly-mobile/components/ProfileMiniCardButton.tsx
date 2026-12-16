import { ModalPressable as Pressable } from "@/components/ModalDraft";
import React, { useContext } from "react";
import { CompactSurfaceButtons } from "@/components/work-hub/WorkHubMiniCardButton";
import { ActivityIndicator, StyleSheet, Text, type StyleProp, type ViewStyle,type AccessibilityState } from "react-native";

export default function ProfileMiniCardButton({ children, borderColor, onPress, loading = false, disabled, testID, inHeader = false, numberOfLines, accessibilityLabel, selected, icon, style,accessibilityState }: {
  children: string;
  icon?: React.ReactNode;
  style?:StyleProp<ViewStyle>;
  borderColor: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  testID?: string;
  inHeader?: boolean;
  numberOfLines?: number;
  accessibilityLabel?: string;
  selected?: boolean;
  accessibilityState?:AccessibilityState;
}) {
  const compactSurface = useContext(CompactSurfaceButtons);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? children}
      accessibilityState={{...accessibilityState, busy: loading, disabled: disabled || loading, selected }}
      aria-pressed={selected}
      disabled={disabled || loading}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.miniCardButton,
        inHeader && { marginTop: 0, alignSelf: "center" },
        { borderColor, opacity: disabled || loading ? 0.5 : 1 },
        selected && { backgroundColor: "#3a3d42" },
        pressed && { backgroundColor: "#353539" },
        compactSurface && { height: 32, minHeight: 32, maxHeight: 32, paddingVertical: 0 },
        style,
      ]}
    >
      {loading && <ActivityIndicator size="small" color={borderColor} />}
      {icon}
      <Text style={[styles.miniCardLabel, selected && { color: borderColor }, compactSurface && { fontFamily: "Inter_400Regular", fontWeight: "400", fontSize: 12 }]} numberOfLines={numberOfLines}>{children}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  miniCardButton: {
    alignSelf: "flex-start",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6,
    height: 32,
    minHeight: 32,
    maxHeight: 32,
    minWidth: 0,
    maxWidth: "100%",
    marginTop: 8,
    paddingVertical: 0,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderRadius: 8,
    backgroundColor: "#2b2b2f",
  },
  miniCardLabel: { color: "#ececec", fontFamily: "Inter_400Regular", fontSize: 12, fontWeight: "400", flexShrink: 1, minWidth: 0 },
});
