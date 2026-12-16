import React from "react";
import { Text, View, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import { useColors } from "@/hooks/useColors";

export default function LibraryMiniCardButton({
  children,
  onPress,
  disabled = false,
  solid = false,
  accessibilityLabel,
  testID,
  style,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  solid?: boolean;
  color?: "brand" | "blue" | "green" | "red";
  accessibilityLabel?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: solid, disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => ({
        height: 32,
        minHeight: 32,
        maxHeight: 32,
        minWidth: 0,
        maxWidth: "100%",
        paddingHorizontal: 12,
        paddingVertical: 0,
        alignSelf: "flex-start",
        alignItems: "center",
        justifyContent: "center",
        flexDirection: "row",
        borderWidth: 1,
        borderColor: colors.primary,
        borderRadius: 8,
        backgroundColor: pressed || solid ? "#3a3d42" : "#2b2b2f",
        opacity: disabled ? 0.5 : 1,
        ...StyleSheet.flatten(style),
      })}
    >
      <View style={{ minWidth: 0 }}><Text style={{ color: solid ? colors.primary : "#ececec", fontFamily: "Inter_400Regular", fontSize: 12, fontWeight: "400" }}>{children}</Text></View>
    </Pressable>
  );
}
