import { ModalPressable as Pressable } from "@/components/ModalDraft";
import React from "react";
import { Image, View, type ViewStyle, type AccessibilityState } from "react-native";

import { useBrand } from "@/hooks/use-brand";
import { useColors } from "@/hooks/useColors";

const baseSphere = require("../assets/buttons/sphere-back-base.png");
const askvSphere = require("../assets/buttons/askv-voice-sphere-mask.png");
const glossSphere = require("../assets/buttons/sphere-back-gloss.png");
const arrowIcon = require("../assets/buttons/sphere-back-arrow.png");

interface Props {
  size?: number;
  color?: string;
  direction?: "left" | "right" | "up" | "down";
  disabled?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityState?: AccessibilityState;
  style?: ViewStyle;
  testID?: string;
  /** Drawn in place of the arrow, as on the website's card swap button. */
  overlay?: React.ReactNode;
  /** Ask V sphere. The control keeps the size it is given. */
  appearance?: "standard" | "askv";
}

export default function SphereBackButton({
  size = 40,
  color,
  direction = "left",
  onPress,
  disabled,
  accessibilityLabel = "Back",
  accessibilityState,
  style,
  testID,
  overlay,
  appearance = "standard",
}: Props) {
  const colors = useColors();
  const brand = useBrand();
  return (
    <Pressable
      onPress={onPress} disabled={disabled} accessibilityState={{ ...accessibilityState, disabled }}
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
            source={appearance === "askv" ? askvSphere : baseSphere}
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              width: size,
              height: size,
              tintColor: color ?? (appearance === "askv" ? brand.primary : colors.primary),
            }}
            resizeMode="contain"
          />
          <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, width: size, height: size, borderRadius: size / 2, overflow: "hidden" }}>
            <View style={{ position: "absolute", top: 0, left: 0, width: size, height: size / 2, backgroundColor: "rgba(255,255,255,0.5)" }} />
          </View>
          {appearance === "askv" ? null : <Image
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
          />}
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
