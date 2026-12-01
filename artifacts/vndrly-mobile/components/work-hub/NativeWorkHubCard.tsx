import React, { useState } from "react";
import { Image, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SvgXml } from "react-native-svg";
import type { CardLayer, ProjectedWorkHubCard, WorkHubCardSlot } from "@/lib/work-hub-card-view";
import DismissibleModal from "@/components/DismissibleModal";
import SphereBackButton from "@/components/SphereBackButton";
import { useColors } from "@/hooks/useColors";

export default function NativeWorkHubCard({ card, slot, channel, onAction }: {
  card: ProjectedWorkHubCard;
  slot?: WorkHubCardSlot;
  channel: string;
  onAction: (id: number, revision: number, value?: string) => void;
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
        case "sphere":
          return <View key={`sphere:${layer.id}`} style={[position, { alignItems: "center", justifyContent: "center" }]}>
            <SphereBackButton size={layer.size} direction={layer.direction} accessibilityLabel={layer.label}
              onPress={() => onAction(layer.id, revision)} />
          </View>;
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
                textDecorationLine: layer.underline ? "underline" : "none", opacity: layer.opacity }}>{layer.label}</Text>
          </View>;
        }
        case "control":
          return <Pressable key={`control:${layer.id}`} accessibilityRole={layer.role ?? "button"} accessibilityLabel={layer.label}
            accessibilityState={{ expanded: layer.expanded, selected: layer.selected, checked: layer.checked, disabled: layer.disabled }}
            aria-expanded={layer.expanded} aria-pressed={layer.selected} aria-checked={layer.checked} disabled={layer.disabled} style={position}
            onPress={() => onAction(layer.id, revision)} />;
        case "field":
          return <View key={`field:${layer.id}`} style={position}>
            <ProjectedField layer={layer} onChange={value => onAction(layer.id, revision, value)} />
          </View>;
      }
  });
  return <View testID={`work-hub-native-${card}`} accessibilityLabel={title} pointerEvents={card === "calendar" ? "auto" : "box-none"}
    style={{ position: "absolute", left: rect.x, top: rect.y, width: rect.width, height: rect.height }}>
    {paint(layers)}
  </View>;
}

function ProjectedField({ layer, onChange }: { layer: Extract<CardLayer, { kind: "field" }>; onChange: (value: string) => void }) {
  const { primary } = useColors();
  const [open, setOpen] = useState(false);
  const field = { flex: 1, borderRadius: 999, borderWidth: 2, borderColor: primary, paddingHorizontal: 12, backgroundColor: "#242426", color: "#ececec", fontSize: 14 } as const;
  if (!layer.options) return <TextInput accessibilityLabel={layer.label} placeholder={layer.placeholder} placeholderTextColor="#969ba4"
    defaultValue={layer.value} editable={!layer.disabled} onChangeText={onChange} style={field} />;
  const selected = layer.options.find(option => option.value === layer.value);
  const close = () => setOpen(false);
  return <>
    <Pressable accessibilityRole="combobox" accessibilityLabel={layer.label} accessibilityState={{ expanded: open, disabled: layer.disabled }}
      disabled={layer.disabled} onPress={() => setOpen(true)}
      style={[field, { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }]}>
      <Text numberOfLines={1} style={{ color: "#ececec", fontSize: 14, flexShrink: 1 }}>{selected?.label}</Text>
      <Text style={{ color: primary }}>⌄</Text>
    </Pressable>
    {open && <DismissibleModal visible transparent dismissLabel="close" onRequestClose={close}>
      <View style={{ flex: 1, justifyContent: "center", padding: 16 }}>
        <View style={{ maxHeight: "75%", backgroundColor: "#242426", borderWidth: 2, borderColor: primary, borderRadius: 12, padding: 12 }}>
          <Text accessibilityRole="header" style={{ color: "#ececec", fontSize: 17, fontWeight: "700" }}>{layer.label}</Text>
          <ScrollView keyboardShouldPersistTaps="handled">
            {layer.options.map(option => <Pressable key={option.value} accessibilityRole="button"
              accessibilityState={{ selected: option.value === layer.value, disabled: option.disabled }} disabled={option.disabled}
              onPress={() => { onChange(option.value); close(); }} style={{ minHeight: 40, justifyContent: "center", borderTopWidth: 1, borderTopColor: "#3a3a3a" }}>
              <Text style={{ color: option.value === layer.value ? primary : "#ececec", fontSize: 14 }}>{option.label}</Text>
            </Pressable>)}
          </ScrollView>
        </View>
      </View>
    </DismissibleModal>}
  </>;
}
