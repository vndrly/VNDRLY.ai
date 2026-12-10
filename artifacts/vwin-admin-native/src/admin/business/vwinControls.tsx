import React, { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useAdmin } from "../../shared/context";
import { Icon } from "../../shared/ui";

const fieldBackground = "#293f59";
const text = "#ececec";
const menu = "#203247";

export function VwinPill({
  children,
  onPress,
  disabled = false,
  testID,
}: {
  children: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  const { appearance, brand } = useAdmin();
  const web = appearance === "web";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      testID={testID}
      onPress={onPress}
      style={[styles.pill, web && styles.webPill, { borderColor: brand.primary }, disabled && styles.disabled]}
    >
      <Text style={[styles.pillText, web && styles.webPillText]}>{children}</Text>
    </Pressable>
  );
}

export function VwinSelect({
  label,
  value,
  onChangeValue,
  options,
  testID,
}: {
  label: string;
  value: string;
  onChangeValue: (value: string) => void;
  options: { value: string; label: string }[];
  testID?: string;
}) {
  const { brand } = useAdmin();
  const [open, setOpen] = useState(false);
  const selected = options.find((option) => option.value === value)?.label ?? "";
  return (
    <View style={styles.stack}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        accessibilityRole="combobox"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        testID={testID}
        onPress={() => setOpen((current) => !current)}
        style={[styles.field, styles.combo, { borderColor: brand.primary }]}
      >
        <Text numberOfLines={1} style={styles.value}>{selected}</Text>
        <Icon name="chevron-down" size={16} color="#ffffff" />
      </Pressable>
      {open ? (
        <ScrollView style={[styles.menu, { borderColor: brand.primary }]}>
          {options.map((option) => (
            <Pressable
              key={option.value}
              accessibilityRole="button"
              onPress={() => {
                onChangeValue(option.value);
                setOpen(false);
              }}
              style={[styles.option, option.value === value && { backgroundColor: brand.primary + "2E" }]}
            >
              <Text style={styles.value}>{option.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

export function VwinField({
  label,
  value,
  onChangeText,
  placeholder,
  testID,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  testID?: string;
}) {
  const { appearance, brand } = useAdmin();
  const web = appearance === "web";
  return (
    <View style={styles.stack}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        testID={testID}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={web ? "#b3b3b3" : "#c2c9d1"}
        style={[styles.field, styles.line, web && styles.webField, { borderColor: web ? "#5b5b60" : brand.primary }]}
      />
    </View>
  );
}

export function VwinTextarea({
  label,
  value,
  onChangeText,
  placeholder,
  testID,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  testID?: string;
}) {
  const { appearance, brand } = useAdmin();
  const web = appearance === "web";
  return (
    <View style={styles.stack}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        testID={testID}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={web ? "#b3b3b3" : "#c2c9d1"}
        multiline
        textAlignVertical="top"
        style={[styles.field, styles.area, web && styles.webField, { borderColor: web ? "#5b5b60" : brand.primary }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 6, minWidth: 0, width: "100%" },
  label: { fontSize: 13, lineHeight: 18, color: text },
  field: {
    minWidth: 0,
    maxWidth: "100%",
    borderWidth: 1,
    backgroundColor: fieldBackground,
    color: text,
    fontSize: 14,
    lineHeight: 20,
  },
  combo: {
    height: 30,
    minHeight: 30,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  line: { height: 30, minHeight: 30, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 4 },
  area: { minHeight: 80, height: undefined, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  value: { flexShrink: 1, color: text, fontSize: 14, lineHeight: 20 },
  menu: { backgroundColor: menu, borderWidth: 1, borderRadius: 12, padding: 6, maxHeight: 280 },
  option: { minHeight: 30, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 6, justifyContent: "center" },
  pill: {
    alignSelf: "flex-start",
    height: 30,
    minHeight: 30,
    paddingHorizontal: 12,
    paddingVertical: 0,
    borderWidth: 1,
    borderRadius: 16,
    backgroundColor: fieldBackground,
    alignItems: "center",
    justifyContent: "center",
  },
  pillText: { color: "#ffffff", fontSize: 14, lineHeight: 20, textAlign: "center" },
  webPill: { height: undefined, minHeight: 32, borderRadius: 8, backgroundColor: "transparent", paddingHorizontal: 10, paddingVertical: 6 },
  webPillText: { color: "#ececec", fontSize: 12, lineHeight: 16 },
  webField: { backgroundColor: "#303034", borderRadius: 8, height: undefined, minHeight: 40 },
  disabled: { opacity: 0.5 },
});
