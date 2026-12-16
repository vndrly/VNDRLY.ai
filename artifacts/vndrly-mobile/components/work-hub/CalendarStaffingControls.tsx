import React, { useState, type ReactNode } from "react";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Feather } from "@expo/vector-icons";
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from "react-native";
import DismissibleModal from "@/components/DismissibleModal";
import GateSelectField from "@/components/GateSelectField";
import { BrandedCheckboxMark } from "@/components/BrandedCheckbox";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import { gateDashboardRowTitle } from "@/components/gate/gate-dashboard-density";
import { useColors } from "@/hooks/useColors";
import { localCalendarDay } from "../../../vndrly/src/lib/calendar-day-link";

export const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function StaffingPanel({ title, icon, children, grow = false }: {
  title: string; icon: React.ComponentProps<typeof Feather>["name"]; children: ReactNode; grow?: boolean;
}) {
  const { primary } = useColors();
  return <View style={[styles.panel, { borderColor: primary }, grow && { flex: 1 }]}>
    <View style={styles.heading}>
      <Feather name={icon} size={20} color={primary} />
      <Text accessibilityRole="header" style={styles.headingText}>{title}</Text>
    </View>
    {children}
  </View>;
}

export function StaffingNote({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <Text accessibilityRole={error ? "alert" : undefined} style={[styles.note, error && styles.error]}>{children}</Text>;
}

export function StaffingSelect({ label, options, value, onChange, disabled, compact=false }: {
  label: string; options: { value: string; label: string }[]; value: string; onChange: (value: string) => void; disabled?: boolean; compact?:boolean;multilineHeight?:number;
}) {
  const { width } = useWindowDimensions();
  return <View style={styles.field}>
    <Text style={[gateDashboardRowTitle,compact&&{fontFamily:'Inter_400Regular',fontWeight:'400',fontSize:14,lineHeight:20}]}>{label}</Text>
    <GateSelectField label={label} testID={`staffing-${label.toLowerCase().replaceAll(" ", "-")}`} value={value}
      options={options} onChange={onChange} disabled={disabled} fontSize={14} />
  </View>;
}

export function StaffingInput({ label, caption = label, value, onChange, disabled, numeric, maxLength, multiline, compact=false,multilineHeight=72,labelGap=6 }: {
  label: string; caption?: string; value: string; onChange: (value: string) => void; disabled?: boolean; numeric?: boolean; maxLength?: number; multiline?: boolean;compact?:boolean;multilineHeight?:number;labelGap?:number;
}) {
  const { primary } = useColors();
  const { width } = useWindowDimensions();
  return <View style={[styles.field,compact&&{gap:labelGap}]}>
    <Text style={[gateDashboardRowTitle,compact&&{fontFamily:'Inter_400Regular',fontWeight:'400',fontSize:14,lineHeight:20}]}>{caption}</Text>
    <TextInput accessibilityLabel={label} value={value} onChangeText={onChange}
      editable={!disabled} multiline={multiline} maxLength={maxLength} keyboardType={numeric ? "number-pad" : "default"}
      style={[styles.input, multiline && { minHeight: 64, textAlignVertical: "top", borderRadius: 12 },compact&&{minHeight:multiline?multilineHeight:36,height:multiline?undefined:36,borderWidth:1,paddingVertical:multiline?8:4,fontFamily:'Inter_400Regular',fontSize:14,lineHeight:20,backgroundColor:'#303034'}, { borderColor: primary, opacity: disabled ? 0.55 : 1 }]} />
  </View>;
}

export function StaffingDateField({ label, caption, value, onChange, mode, disabled }: {
  label: string; caption: string; value: string; onChange: (value: string) => void; mode: "date" | "time"; disabled?: boolean;
}) {
  const { primary } = useColors();
  const [draft, setDraft] = useState<Date>();
  if (Platform.OS !== "ios") return <StaffingInput label={label} caption={caption} value={value} onChange={onChange} disabled={disabled} />;
  const pick = () => {
    const date = new Date(mode === "date" ? `${value}T12:00:00` : `2000-01-01T${value}:00`);
    setDraft(Number.isFinite(date.getTime()) ? date : new Date());
  };
  return <View style={styles.field}>
    <Text style={gateDashboardRowTitle}>{caption}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={pick}
      style={[styles.input, styles.trigger, { borderColor: primary, opacity: disabled ? 0.55 : 1 }]}>
      <Text style={styles.inputText}>{value}</Text>
      <Feather name={mode === "date" ? "calendar" : "clock"} size={18} color={primary} />
    </Pressable>
    {draft && <DismissibleModal visible transparent onRequestClose={() => setDraft(undefined)}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.picker}>
        <Text accessibilityRole="header" style={styles.headingText}>{caption}</Text>
        <DateTimePicker mode={mode} display="spinner" themeVariant="dark" value={draft}
          onChange={(_, date) => { if (date) setDraft(date); }} />
        <ProfileMiniCardButton borderColor={primary} onPress={() => {
          onChange(mode === "date" ? localCalendarDay(draft) : [draft.getHours(), draft.getMinutes()].map(n => String(n).padStart(2, "0")).join(":"));
          setDraft(undefined);
        }}>Done</ProfileMiniCardButton>
      </ScrollView>
    </DismissibleModal>}
  </View>;
}

export function StaffingCheck({ label, caption, checked, disabled, onPress }: {
  label: string; caption?: string; checked: boolean; disabled?: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked, disabled }}
    disabled={disabled} onPress={onPress} style={[styles.check, { opacity: disabled ? 0.45 : 1 }]}>
    <BrandedCheckboxMark checked={checked} />
    {caption && <Text style={styles.inputText}>{caption}</Text>}
  </Pressable>;
}

const styles = StyleSheet.create({
  panel: { borderWidth: 2, borderRadius: 16, padding: 16, minWidth: 0, gap: 12, backgroundColor: "#242426" },
  heading: { flexDirection: "row", alignItems: "center", gap: 8 },
  headingText: { color: "#ececec",fontFamily:"Inter_700Bold", fontSize:17,lineHeight:22,fontWeight:"700" },
  note: { fontFamily:"Inter_400Regular", color: "#b3b3b3", fontSize: 12, lineHeight: 18 },
  error: { color: "#ff8989" },
  field: { gap: 6, minWidth: 0 },
  input: { minHeight: 44, borderRadius: 20, borderWidth: 2, backgroundColor: "#242426", color: "#ececec", paddingHorizontal: 12, paddingVertical: 10, fontSize: 16 },
  inputText: { fontFamily:"Inter_400Regular", color: "#ececec", fontSize: 14 },
  trigger: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  picker: { padding: 16, flexGrow: 1, justifyContent: "center" },
  check: { minWidth: 30, minHeight: 32, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
});
