import React from "react";
import { router } from "expo-router";
import { Pressable } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { useColors } from "@/hooks/useColors";

export default function CalendarPageBack({ inline = false }: { inline?: boolean } = {}) {
  const { primary } = useColors();
  return <Pressable testID="calendar-page-back" accessibilityRole="button" accessibilityLabel="Back"
    onPress={() => {
      if (router.canGoBack()) router.back();
      else router.replace("/work-hub");
    }}
    style={[{ width: 40, height: 40 }, !inline && { position: "absolute", top: 12, left: 2, backgroundColor: "#3a3d42" }]}>
    <Svg width={40} height={40} viewBox="0 0 40 40">
      <Circle cx={20} cy={20} r={18} fill={primary} />
      <Path d="M2 20a18 18 0 0 1 36 0Z" fill="#fff" opacity={0.24} />
      <Path d="M23 10 12 20l11 10M12 20h18" stroke="#fff" strokeWidth={4.5}
        strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  </Pressable>;
}
