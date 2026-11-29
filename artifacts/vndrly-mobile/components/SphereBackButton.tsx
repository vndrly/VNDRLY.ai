import { ModalPressable as Pressable } from "@/components/ModalDraft";
import React from "react";
import { Image, View, type ViewStyle } from "react-native";

import { useColors } from "@/hooks/useColors";

const baseSphere = require("../assets/buttons/sphere-back-base.png");
const glossSphere = require("../assets/buttons/sphere-back-gloss.png");
const arrowIcon = require("../assets/buttons/sphere-back-arrow.png");

interface Props {
  size?: number;
  direction?: "left" | "right" | "up" | "down";
  disabled?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: ViewStyle;
  testID?: string;
  /** Drawn in place of the arrow, as on the website's card swap button. */
  overlay?: React.ReactNode;
}

export default function SphereBackButton({
  size = 40,
  direction = "left",
  onPress,
  disabled,
  accessibilityLabel = "Back",
  style,
  testID,
  overlay,
}: Props) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress} disabled={disabled} accessibilityState={{ disabled }}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={8}
      testID={testID ?? "sphere-back-button"}
      style={({ pressed }) => [
        { width: size, height: size, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
        style,
      ]}
    >
      {({ pressed }) => (
        <View style={{ width: size, height: size }}>
          <Image
            source={baseSphere}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: size,
              height: size,
              tintColor: colors.primary,
            }}
            resizeMode="contain"
          />
          <Image
            source={glossSphere}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: size,
              height: size,
              opacity: pressed ? 1 : 0,
            }}
            resizeMode="contain"
          />
          {overlay ? (
            <View style={{ position: "absolute", top: 0, left: 0, width: size, height: size, alignItems: "center", justifyContent: "center" }}>
              {overlay}
            </View>
          ) : <Image
            source={arrowIcon}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: size,
              height: size,
              tintColor: "#ffffff",
              transform: [{ rotate: direction === "up" ? "90deg" : direction === "down" ? "270deg" : direction === "right" ? "180deg" : "0deg" }],
            }}
            resizeMode="contain"
          />}
        </View>
      )}
    </Pressable>
  );
}
