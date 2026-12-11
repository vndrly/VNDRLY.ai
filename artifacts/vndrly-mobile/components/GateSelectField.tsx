import { ModalPressable as Pressable } from "@/components/ModalDraft";
import SelectionPopup from "./SelectionPopup";
import { Feather } from "@expo/vector-icons";
import React, { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { PLATE_STATE_PICKER_VISUALS } from "@/components/PlateStatePicker";
import { useColors } from "@/hooks/useColors";

export interface GateSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

/** The website's branded select on the Gate form, as a native dropdown. */
export default function GateSelectField({
  testID,
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  testID: string;
  label: string;
  value: string;
  options: GateSelectOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value) ?? options[0];
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled, expanded: open }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        testID={testID}
        style={[
          styles.trigger,
          {
            backgroundColor: PLATE_STATE_PICKER_VISUALS.surface,
            borderColor: colors.primary,
            opacity: disabled ? 0.55 : 1,
          },
        ]}
      >
        <Text numberOfLines={1} style={[styles.triggerText, { color: colors.foreground }]}>
          {selected?.label ?? ""}
        </Text>
        <Text accessibilityElementsHidden style={[styles.chevron, { color: colors.mutedForeground }]}>
          ▾
        </Text>
      </Pressable>
      {open ? (
        <SelectionPopup visible label={label} onClose={() => setOpen(false)}>
              <ScrollView keyboardShouldPersistTaps="handled">
                {options.map((option) => {
                  const chosen = option.value === value;
                  return (
                    <Pressable
                      key={option.value}
                      testID={`${testID}-option-${option.value}`}
                      accessibilityRole="button"
                      accessibilityState={{ selected: chosen, disabled: option.disabled }}
                      disabled={option.disabled}
                      onPress={() => {
                        onChange(option.value);
                        setOpen(false);
                      }}
                      style={[
                        styles.option,
                        {
                          backgroundColor: chosen ? PLATE_STATE_PICKER_VISUALS.surface : colors.card,
                          borderColor: colors.primary,
                          opacity: option.disabled ? 0.55 : 1,
                        },
                      ]}
                    >
                      <Feather name="check" size={14} color={chosen ? colors.primary : "transparent"} />
                      <Text style={[styles.optionText, { color: chosen ? colors.primary : colors.foreground }]}>
                        {option.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
        </SelectionPopup>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  trigger: {
    alignItems: "center",
    borderRadius: PLATE_STATE_PICKER_VISUALS.pillRadius,
    borderWidth: PLATE_STATE_PICKER_VISUALS.borderWidth,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: PLATE_STATE_PICKER_VISUALS.compactHeight,
    paddingHorizontal: 14,
  },
  triggerText: { flex: 1, fontFamily: "Inter_400Regular", fontSize: 14 },
  chevron: { fontSize: 18, marginLeft: 12 },
  option: { minHeight: 32, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10 },
  optionText: { fontFamily: "Inter_400Regular", fontSize: 16 },
});
