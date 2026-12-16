import { ModalPressable as Pressable } from "@/components/ModalDraft";
import {Feather} from "@expo/vector-icons";
import SelectionPopup, { type SelectionAnchor } from "./SelectionPopup";
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ScrollView,
  TextInput,
  StyleSheet,
  Text,
  View,
} from "react-native";

import {
  normalizePlateState,
  orderPlateStates,
  US_PLATE_STATES,
  type PlateStateCode,
} from "@workspace/plate-state";
import { useTranslation } from "react-i18next";

import { useColors } from "@/hooks/useColors";
import { brandFocusRing } from "@/lib/brand-focus-ring";

export const PLATE_STATE_PICKER_VISUALS = { compactHeight: 36, pillRadius: 999, borderWidth: 1, surface: "#303034" } as const;

export interface PlateStatePickerProps {
  value: PlateStateCode | null;
  onChange: (state: PlateStateCode) => void;
  preferredStates: readonly (PlateStateCode | string | null | undefined)[];
  disabled?: boolean;
  error?: string;
  emptyLabel?: string;
}

export function PlateStatePicker({
  value,
  onChange,
  preferredStates,
  disabled = false,
  error,
  emptyLabel,
}: PlateStatePickerProps) {
  const { t } = useTranslation();
  const colors = useColors();
  const errorId = useId();
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<SelectionAnchor | null>(null);
  const triggerRef = useRef<View>(null);
  const [query, setQuery] = useState("");
  const selectedState = useMemo(
    () => US_PLATE_STATES.find((state) => state.code === value) ?? null,
    [value],
  );
  const states = useMemo(
    () => orderPlateStates(preferredStates, query),
    [preferredStates, query],
  );
  const preferredCodes = useMemo(() => {
    const codes = new Set<PlateStateCode>();
    for (const candidate of preferredStates) {
      const code = normalizePlateState(candidate);
      if (code) codes.add(code);
    }
    return codes;
  }, [preferredStates]);
  const preferredOptions = states.filter((state) => preferredCodes.has(state.code));
  const remainingOptions = states.filter((state) => !preferredCodes.has(state.code));
  const selectLabel = t("plateStatePicker.select");
  const triggerLabel = selectedState
    ? t("plateStatePicker.selected", {
        state: selectedState.name,
        code: selectedState.code,
      })
    : selectLabel;

  useEffect(() => {
    if (disabled) {
      setOpen(false);
      setQuery("");
    }
  }, [disabled]);

  const close = () => {
    setOpen(false);
    setQuery("");
  };

  const selectState = (state: PlateStateCode) => {
    if (disabled) return;
    onChange(state);
    close();
  };

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={triggerLabel}
        accessibilityHint={error
          ? t("plateStatePicker.errorHint", { error })
          : t("plateStatePicker.openHint")}
        accessibilityState={{ disabled, expanded: open }}
        disabled={disabled}
        onPress={() => {
          if (!disabled) triggerRef.current?.measureInWindow((x, y, width, height) => {
            setAnchor({ x, y, width, height }); setOpen(true);
          });
        }}
        testID="plate-state-picker-trigger"
        ref={triggerRef}
        style={[
          styles.trigger,
          {
            backgroundColor: PLATE_STATE_PICKER_VISUALS.surface,
            borderColor: error ? colors.destructive : colors.primary,
            opacity: disabled ? 0.55 : 1,
          },
        ]}
      >
        <Text style={[styles.triggerText, { color: selectedState ? colors.foreground : colors.mutedForeground }]}>
          {selectedState
            ? `${selectedState.name} (${selectedState.code})`
            : emptyLabel ?? selectLabel}
        </Text>
        <Feather name="chevron-down" size={16} color={colors.primary} />
      </Pressable>
      {error ? (
        <Text
          nativeID={errorId}
          accessibilityRole="alert"
          style={[styles.error, { color: colors.destructive }]}
        >
          {error}
        </Text>
      ) : null}

      {open ? (
        <SelectionPopup visible label={t("plateStatePicker.label")} anchor={anchor} onClose={close}>
              <TextInput
                role="searchbox"
                accessibilityLabel={t("plateStatePicker.search")}
                autoCapitalize="none"
                autoCorrect={false}
                onChangeText={setQuery}
                placeholder={t("plateStatePicker.search")}
                placeholderTextColor={colors.mutedForeground}
                style={[
                  styles.search,
                  { borderColor: colors.primary, color: colors.foreground, backgroundColor: PLATE_STATE_PICKER_VISUALS.surface },
                  brandFocusRing(colors.primary),
                ]}
                value={query}
              />
              <ScrollView
                accessibilityLabel={t("plateStatePicker.options")}
                keyboardShouldPersistTaps="handled"
                style={styles.options}
              >
                {states.length === 0 ? (
                  <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
                    {t("plateStatePicker.noResults")}
                  </Text>
                ) : null}
                {preferredOptions.length > 0 ? (
                  <View>
                    <Text style={[styles.groupLabel, { color: colors.mutedForeground }]}>
                      {t("plateStatePicker.preferred")}
                    </Text>
                    {preferredOptions.map((state) => {
                      const isSelected = state.code === value;
                      return (
                        <Pressable
                          key={state.code}
                          accessibilityRole="button"
                          accessibilityLabel={t("plateStatePicker.option", {
                            state: state.name,
                            code: state.code,
                          })}
                          accessibilityState={{ selected: isSelected }}
                          onPress={() => selectState(state.code)}
                          style={[
                            styles.option,
                            {
                              backgroundColor: isSelected ? PLATE_STATE_PICKER_VISUALS.surface : colors.card,
                            },
                          ]}
                        >
                          <Feather name="check" size={14} color={isSelected ? colors.primary : "transparent"} />
                          <Text style={[styles.optionText, { color: isSelected ? colors.primary : colors.foreground }]}>
                            {state.name} ({state.code})
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
                {remainingOptions.length > 0 ? (
                  <View>
                    <Text style={[styles.groupLabel, { color: colors.mutedForeground }]}>
                      {t("plateStatePicker.all")}
                    </Text>
                    {remainingOptions.map((state) => {
                      const isSelected = state.code === value;
                      return (
                        <Pressable
                          key={state.code}
                          accessibilityRole="button"
                          accessibilityLabel={t("plateStatePicker.option", {
                            state: state.name,
                            code: state.code,
                          })}
                          accessibilityState={{ selected: isSelected }}
                          onPress={() => selectState(state.code)}
                          style={[
                            styles.option,
                            {
                              backgroundColor: isSelected ? PLATE_STATE_PICKER_VISUALS.surface : colors.card,
                            },
                          ]}
                        >
                          <Feather name="check" size={14} color={isSelected ? colors.primary : "transparent"} />
                          <Text style={[styles.optionText, { color: isSelected ? colors.primary : colors.foreground }]}>
                            {state.name} ({state.code})
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </ScrollView>
        </SelectionPopup>
      ) : null}
    </View>
  );
}

export default PlateStatePicker;

const styles = StyleSheet.create({
  container: { gap: 6 },
  trigger: {
    alignItems: "center",
    borderRadius: PLATE_STATE_PICKER_VISUALS.pillRadius,
    borderWidth: PLATE_STATE_PICKER_VISUALS.borderWidth,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: PLATE_STATE_PICKER_VISUALS.compactHeight,
    paddingHorizontal: 12,
    gap: 8,
  },
  triggerText: { flex: 1, fontFamily: "Inter_400Regular", fontSize: 14, lineHeight: 20 },
  error: { fontFamily: "Inter_400Regular", fontSize: 13, lineHeight: 18 },
  emptyText: { fontFamily: "Inter_400Regular", fontSize: 15, paddingVertical: 18, textAlign: "center" },
  groupLabel: { fontFamily: "Inter_600SemiBold", fontSize: 13, paddingHorizontal: 12, paddingVertical: 8 },
  search: {
    borderRadius: 999,
    borderWidth: 2,
    fontFamily: "Inter_400Regular",
    fontSize: 16,
    minHeight: 46,
    paddingHorizontal: 12,
  },
  options: { marginTop: 12 },
  option: {
    minHeight: 32,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  optionText: { fontFamily: "Inter_400Regular", fontSize: 15 },
});
