import React from "react";
import { Text, View,type StyleProp,type TextStyle } from "react-native";
import { Feather } from "@expo/vector-icons";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import { useColors } from "@/hooks/useColors";

export function BrandedCheckboxMark({ checked }: { checked: boolean }) {
  const { primary } = useColors();
  return (
    <View
      style={{
        width: 18,
        height: 18,
        flexShrink: 0,
        borderWidth: 1.5,
        borderColor: primary,
        borderRadius: 4,
        backgroundColor: checked ? primary : "#242424",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {checked && <Feather name="check" size={16} color="#fff" />}
    </View>
  );
}

/** Native conversion of SiteCom's shared 18px checkbox. */
export default function BrandedCheckbox({
  label,
  caption = label,
  checked,
  disabled,
  onChange,vertical=false,textStyle,
}: {
  label: string;
  caption?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;vertical?:boolean;textStyle?:StyleProp<TextStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled }}
      aria-checked={checked}
      disabled={disabled}
      onPress={() => onChange(!checked)}
      style={{
        flexDirection:vertical?"column":"row",
        alignItems: "center",
        gap:vertical?4:8,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <BrandedCheckboxMark checked={checked} />
      {caption ? (
        <Text
          style={[{
            color: "#ececec",
            fontFamily: "Inter_400Regular",
            fontSize: 14,
            lineHeight: 20,
            flexShrink: 1,
          },textStyle]}
        >
          {caption}
        </Text>
      ) : null}
    </Pressable>
  );
}
