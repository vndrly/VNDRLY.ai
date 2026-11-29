import { ModalPressable as Pressable } from "@/components/ModalDraft";
import DismissibleModal from "@/components/DismissibleModal";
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
        <DismissibleModal contentHasCloseControl transparent animationType="slide" onRequestClose={() => setOpen(false)} visible>
          <View style={styles.backdrop}>
            <View
              role="dialog"
              aria-label={label}
              accessibilityViewIsModal
              style={[styles.dialog, { backgroundColor: colors.card, borderColor: colors.primary }]}
            >
              <View style={styles.dialogHeader}>
                <Text style={[styles.title, { color: colors.foreground }]}>{label}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => setOpen(false)} style={styles.closeButton}>
                  <Text style={[styles.closeText, { color: colors.primary }]}>×</Text>
                </Pressable>
              </View>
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
                      <Text style={[styles.optionText, { color: chosen ? colors.primary : colors.foreground }]}>
                        {option.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          </View>
        </DismissibleModal>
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
  backdrop: { backgroundColor: "rgba(0, 0, 0, 0.55)", flex: 1, justifyContent: "flex-end" },
  dialog: { borderTopLeftRadius: 18, borderTopRightRadius: 18, borderWidth: 1, maxHeight: "85%", padding: 18 },
  dialogHeader: { alignItems: "center", flexDirection: "row", justifyContent: "space-between", marginBottom: 14 },
  title: { fontFamily: "Inter_700Bold", fontSize: 20, flexShrink: 1 },
  closeButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 6 },
  closeText: { fontFamily: "Inter_600SemiBold", fontSize: 24 },
  option: { borderBottomWidth: 1, minHeight: 44, justifyContent: "center", paddingHorizontal: 12 },
  optionText: { fontFamily: "Inter_400Regular", fontSize: 16 },
});
