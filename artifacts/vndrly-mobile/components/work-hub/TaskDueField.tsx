import React, { useEffect, useState } from "react";
import { Platform, Text, View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import DismissibleModal from "@/components/DismissibleModal";
import { useColors } from "@/hooks/useColors";
import WorkHubIcon from "./WorkHubIcon";
import WorkHubMiniCardButton from "./WorkHubMiniCardButton";

/** Native conversion of TicketDateInput: blank until chosen, with a calendar icon. */
export default function TaskDueField({ value, onChange, disabled, label='Due (optional)', controlHeight=36, blankWhenEmpty=true }: { value: string; onChange: (value: string) => void; disabled?: boolean;label?:string;controlHeight?:number;blankWhenEmpty?:boolean }) {
  const { primary } = useColors(), [draft, setDraft] = useState<Date>();
  useEffect(() => {
    if (Platform.OS !== "web" || document.getElementById("task-due-blank")) return;
    const css = document.createElement("style"); css.id = "task-due-blank";
    css.textContent = 'input[data-task-due-empty="true"]::-webkit-datetime-edit{color:transparent}input[data-task-due]::-webkit-calendar-picker-indicator{opacity:0;position:absolute;inset:0;width:100%;height:100%;cursor:pointer}';
    document.head.appendChild(css);
  }, []);
  const choose = () => { const date = new Date(value); setDraft(Number.isFinite(date.getTime()) ? date : new Date()); };
  const format = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  return <View style={{ gap: 6, flex: 1, minWidth: 0 }}><Text style={{ color: "#ececec", fontFamily: "Inter_400Regular", fontSize: 14, lineHeight: 20 }}>{label}</Text>
    {Platform.OS === "web" ? <View style={{ position: "relative", minHeight: controlHeight }}>
      {React.createElement("input", { type: "datetime-local", "aria-label": label, "data-task-due": "1", "data-task-due-empty": blankWhenEmpty&&!value, value, disabled,
        onChange: (event: React.ChangeEvent<HTMLInputElement>) => onChange(event.target.value), style: { boxSizing: "border-box", width: "100%", height: controlHeight, padding: "0 36px 0 12px", border: `1px solid ${primary}`, borderRadius: 22, color: "#ececec", backgroundColor: "#303034", colorScheme: "dark", fontFamily: "Inter, sans-serif", fontSize: 14 } })}
      <View pointerEvents="none" style={{ position: "absolute", right: 12, top: (controlHeight-20)/2 }}><WorkHubIcon name="calendar-days" color={primary} /></View>
    </View> : <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={choose} style={{ height: controlHeight,backgroundColor:"#303034", borderWidth: 1, borderColor: primary, borderRadius: 22, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 8 }}><Text style={{ flex: 1, color: "#ececec", fontFamily: "Inter_400Regular", fontSize: 14 }}>{value ? new Date(value).toLocaleString() : blankWhenEmpty?'':'MM/DD/YYYY, --:-- --'}</Text><WorkHubIcon name="calendar-days" color={primary} /></Pressable>}
    {draft && <DismissibleModal visible transparent onRequestClose={() => setDraft(undefined)}><View style={{ flex: 1, justifyContent: "center", padding: 16, backgroundColor: "#0008" }}><View style={{ backgroundColor: "#242426", borderWidth: 1, borderColor: primary, borderRadius: 14, padding: 12, gap: 12 }}>
      <DateTimePicker mode={Platform.OS === "ios" ? "datetime" : "date"} display="spinner" themeVariant="dark" value={draft} onChange={(_, date) => { if (date) setDraft(date); }} />
      <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}><WorkHubMiniCardButton onPress={() => { onChange(format(draft)); setDraft(undefined); }}>Done</WorkHubMiniCardButton><WorkHubMiniCardButton onPress={() => setDraft(undefined)}>Cancel</WorkHubMiniCardButton></View>
    </View></View></DismissibleModal>}
  </View>;
}
