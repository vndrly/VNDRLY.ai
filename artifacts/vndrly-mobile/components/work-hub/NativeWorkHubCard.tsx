import React from "react";
import { Image, Pressable, ScrollView, Text, View } from "react-native";
import { SvgXml } from "react-native-svg";
import type { CardLayer, ProjectedWorkHubCard, WorkHubCardSlot } from "@/lib/work-hub-card-view";

export default function NativeWorkHubCard({ card, slot, channel, onAction }: {
  card: ProjectedWorkHubCard;
  slot?: WorkHubCardSlot;
  channel: string;
  onAction: (id: number, revision: number) => void;
}) {
  if (slot?.channel !== channel || slot.view.modal) return null;
  const { rect, title, layers, revision } = slot.view;
  const paint = (entries: CardLayer[]): React.ReactNode => entries.map((layer, index) => {
      const position = { position: "absolute", left: layer.x, top: layer.y, width: layer.width, height: layer.height } as const;
      switch (layer.kind) {
        case "surface":
          return <View key={index} pointerEvents="none" style={{ ...position, backgroundColor: layer.background,
            borderColor: layer.border, borderBottomColor: layer.bottomColor, borderTopWidth: layer.top,
            borderBottomWidth: layer.bottom, borderLeftWidth: layer.sides, borderRightWidth: layer.sides, borderRadius: layer.radius }} />;
        case "icon":
          return <View key={index} pointerEvents="none" style={{ ...position, transform: layer.rotated ? [{ rotate: "90deg" }] : undefined }}>
            <SvgXml xml={layer.xml} width={layer.width} height={layer.height} />
          </View>;
        case "image":
          return <Image key={index} style={position} source={{ uri: layer.src }} resizeMode="contain"
            accessible={Boolean(layer.alt)} accessibilityLabel={layer.alt} />;
        case "scroll":
          return <ScrollView key={index} style={position} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            <View style={{ height: layer.contentHeight }}>{paint(layer.layers)}</View>
          </ScrollView>;
        case "text": {
          const weight = layer.weight >= 700 ? "700" : layer.weight >= 600 ? "600" : "400";
          const font = weight === "700" ? "Inter_700Bold" : weight === "600" ? "Inter_600SemiBold" : "Inter_400Regular";
          return <View key={index} pointerEvents="none" style={{ ...position, width: layer.width + 3 }}>
            <Text accessibilityRole={layer.heading ? "header" : undefined} aria-hidden={!layer.heading}
              style={{ color: layer.color, fontSize: layer.fontSize, lineHeight: layer.lineHeight, fontWeight: weight, fontFamily: font,
                textDecorationLine: layer.underline ? "underline" : "none" }}>{layer.label}</Text>
          </View>;
        }
        case "control":
          return <Pressable key={`control:${layer.id}`} accessibilityRole={layer.role ?? "button"} accessibilityLabel={layer.label}
            accessibilityState={{ expanded: layer.expanded, selected: layer.selected, checked: layer.checked, disabled: layer.disabled }}
            aria-expanded={layer.expanded} aria-pressed={layer.selected} aria-checked={layer.checked} disabled={layer.disabled} style={position}
            onPress={() => onAction(layer.id, revision)} />;
      }
  });
  return <View testID={`work-hub-native-${card}`} accessibilityLabel={title} pointerEvents="box-none"
    style={{ position: "absolute", left: rect.x, top: rect.y, width: rect.width, height: rect.height }}>
    {paint(layers)}
  </View>;
}
