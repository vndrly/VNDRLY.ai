import DateTimePicker from "@react-native-community/datetimepicker";
import { randomUUID } from "expo-crypto";
import React, { useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type TextInputProps } from "react-native";
import DismissibleModal from "@/components/DismissibleModal";
import { ModalTextInput } from "@/components/ModalDraft";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import { gateDashboardCardTitle, gateDashboardRowTitle } from "@/components/gate/gate-dashboard-density";
import { useColors } from "@/hooks/useColors";
import { apiFetch } from "@/lib/api";
import { captureAuthScope } from "@/lib/auth";
import { initialProject, projectCommand, projectStatuses, type ProjectDraft } from "@/lib/calendar-project-timeline";
import type { mobileOwner } from "@/lib/work-hub-mobile";

type Field = { name: keyof ProjectDraft; label: string; placeholder?: string; keyboardType?: TextInputProps["keyboardType"] };
const milestoneFields: Field[] = [
  { name: "percentComplete", label: "Percent complete", keyboardType: "number-pad" },
  { name: "sharedWith", label: "Share with user IDs", placeholder: "Invited partner or vendor users" },
  { name: "ownerUserId", label: "Milestone owner user ID", placeholder: "Person responsible", keyboardType: "number-pad" },
  { name: "instructions", label: "Instructions", placeholder: "What must be completed" },
  { name: "dependencyTitle", label: "Immediate dependency or handoff", placeholder: "What comes before or after" },
  { name: "blockers", label: "Blockers", placeholder: "Known blockers" },
  { name: "ticketNumber", label: "Linked ticket number" },
  { name: "afeCode", label: "AFE code" },
  { name: "budgetAmount", label: "Project budget", keyboardType: "decimal-pad" },
  { name: "budgetUsedAmount", label: "Budget used", keyboardType: "decimal-pad" },
  { name: "invoicedAmount", label: "Invoiced amount", keyboardType: "decimal-pad" },
  { name: "invoiceReference", label: "Invoice reference" },
];
const localDateTime = (date: Date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16).replace("T", " ");

export default function CreateProjectModal({ owner, gateSupervisor, onClose, onCreated }: {
  owner: ReturnType<typeof mobileOwner>; gateSupervisor: boolean; onClose: () => void; onCreated: () => void;
}) {
  const { primary } = useColors();
  const [form, setForm] = useState(initialProject);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingDate, setEditingDate] = useState<"startsAt" | "endsAt">();
  const [dateDraft, setDateDraft] = useState(new Date());
  const [statusOpen, setStatusOpen] = useState(false);
  const inFlight = useRef(false);
  const operationId = useRef<string | undefined>(undefined);
  const authScope = useRef(captureAuthScope());
  const update = (name: keyof ProjectDraft, value: string) => {
    operationId.current = undefined;
    setError("");
    setForm(current => ({ ...current, [name]: value }));
  };

  async function save() {
    if (!owner || inFlight.current) return;
    setError("");
    inFlight.current = true;
    setSaving(true);
    try {
      operationId.current ??= randomUUID();
      const body = projectCommand(form, owner, operationId.current, gateSupervisor);
      await apiFetch("/api/work-hub/shifts", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      }, authScope.current);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the project milestone.");
      return;
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
    onCreated();
  }

  const field = ({ name, label, placeholder, keyboardType }: Field) => <View key={name} style={styles.field}>
    <Text style={gateDashboardRowTitle}>{label}</Text>
    <ModalTextInput accessibilityLabel={label} placeholder={placeholder} placeholderTextColor="#a3a3a3"
      editable={!saving} keyboardType={keyboardType} value={form[name]} onChangeText={value => update(name, value)}
      style={[styles.input, { borderColor: primary }]} />
  </View>;
  const dateField = (name: "startsAt" | "endsAt", label: string) => Platform.OS !== "ios"
    ? field({ name, label, placeholder: "YYYY-MM-DD HH:MM" })
    : <View style={styles.field}>
      <Text style={gateDashboardRowTitle}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={saving} onPress={() => {
        const current = new Date(form[name].replace(" ", "T"));
        setDateDraft(Number.isNaN(current.getTime()) ? new Date() : current);
        setEditingDate(name);
      }} style={[styles.input, styles.picker, { borderColor: primary }]}>
        <Text style={styles.text}>{form[name] || label}</Text>
      </Pressable>
    </View>;
  const activeStatus = projectStatuses.find(([value]) => value === form.milestoneStatus);
  return <DismissibleModal visible transparent dismissDisabled={saving} onRequestClose={onClose}
    hasUnsavedChanges={Object.keys(form).some(name => form[name as keyof ProjectDraft] !== initialProject[name as keyof ProjectDraft])}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
      <Text accessibilityRole="header" style={gateDashboardCardTitle}>Create Project</Text>
      {field({ name: "title", label: "Title" })}
      {dateField("startsAt", "Starts")}
      {dateField("endsAt", "Ends")}
      {field({ name: "assignees", label: "Assignee user IDs", placeholder: "12,18" })}
      {gateSupervisor && field({ name: "siteId", label: "Assigned site ID", keyboardType: "number-pad" })}
      {field({ name: "projectName", label: "Project name" })}
      <View style={styles.field}>
        <Text style={gateDashboardRowTitle}>Milestone status</Text>
        <Pressable accessibilityRole="combobox" accessibilityLabel="Milestone status"
          accessibilityValue={{ text: activeStatus?.[1] }} accessibilityState={{ expanded: statusOpen }}
          disabled={saving} onPress={() => setStatusOpen(current => !current)}
          style={[styles.input, styles.picker, { borderColor: primary }]}>
          <Text style={styles.text}>{activeStatus?.[1]}</Text>
        </Pressable>
        {statusOpen && projectStatuses.map(([value, label]) => <Pressable key={value} accessibilityRole="button"
          accessibilityState={{ selected: value === form.milestoneStatus }}
          onPress={() => { update("milestoneStatus", value); setStatusOpen(false); }} style={styles.picker}>
          <Text style={[styles.text, value === form.milestoneStatus && { color: primary }]}>{label}</Text>
        </Pressable>)}
      </View>
      {milestoneFields.map(field)}
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      <ProfileMiniCardButton borderColor={primary} disabled={!owner || saving} loading={saving}
        onPress={() => void save()}>Create project milestone</ProfileMiniCardButton>
    </ScrollView>
    {editingDate && <DismissibleModal visible transparent onRequestClose={() => setEditingDate(undefined)}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.dateModal}>
        <Text accessibilityRole="header" style={gateDashboardCardTitle}>{editingDate === "startsAt" ? "Starts" : "Ends"}</Text>
        <DateTimePicker mode="datetime" display="spinner" themeVariant="dark" value={dateDraft}
          onChange={(_, selected) => { if (selected) setDateDraft(selected); }} />
        <ProfileMiniCardButton borderColor={primary} onPress={() => {
          update(editingDate, localDateTime(dateDraft));
          setEditingDate(undefined);
        }}>Done</ProfileMiniCardButton>
      </ScrollView>
    </DismissibleModal>}
  </DismissibleModal>;
}

const styles = StyleSheet.create({
  body: { padding: 16, gap: 12 },
  field: { gap: 4 },
  input: { minHeight: 44, borderWidth: 2, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: "#ececec", backgroundColor: "#242426" },
  picker: { minHeight: 40, justifyContent: "center", paddingHorizontal: 12 },
  text: { color: "#ececec", fontSize: 14 },
  error: { color: "#ff8989", fontSize: 14 },
  dateModal: { flexGrow: 1, justifyContent: "center", padding: 16 },
});
