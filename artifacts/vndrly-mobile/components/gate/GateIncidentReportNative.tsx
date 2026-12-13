import GateFormNotice from "./GateFormNotice";
import React, { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import DismissibleModal from "@/components/DismissibleModal";
import { ModalPressable as Pressable, ModalTextInput as TextInput } from "@/components/ModalDraft";
import { Feather } from "@expo/vector-icons";
import GateSelectField from "@/components/GateSelectField";
import { PLATE_STATE_PICKER_VISUALS } from "@/components/PlateStatePicker";
import { gateDashboardCardTitle } from "./gate-dashboard-density";
import { useColors } from "@/hooks/useColors";

export type GateIncidentReportData = {
  title: string;
  description: string;
  formTitle: string;
  siteLabel: string;
  siteId: string;
  sites: { id: string; name: string }[];
  gateLabel?: string;
  gateId?: string;
  gates?: { id: string; name: string }[];
  eventTypes: { id: string; label: string; selected: boolean }[];
  incidentTitleLabel: string;
  incidentTitle: string;
  descriptionLabel: string;
  incidentDescription: string;
  anonymousLabel: string;
  anonymous: boolean;
  stopWorkLabel: string;
  stopWork: boolean;
  submitLabel: string;
  submitting: boolean;
  error: string;
  requiredMessage: string;
};

export default function GateIncidentReportNative({ data, onField, onEventType, onSubmit, onClose }: {
  data: GateIncidentReportData;
  onField: (field: "site" | "gate" | "title" | "description" | "anonymous" | "stopWork", value?: string) => void;
  onEventType: (id: string) => void;
  onSubmit: () => void;
  onClose: () => void;
}) {
  const { primary } = useColors();
  const [title, setTitle] = useState(data.incidentTitle);
  const [description, setDescription] = useState(data.incidentDescription);
  const [siteId, setSiteId] = useState(data.siteId);
  const [localError, setLocalError] = useState("");
  useEffect(() => setTitle(data.incidentTitle), [data.incidentTitle]);
  useEffect(() => setDescription(data.incidentDescription), [data.incidentDescription]);
  useEffect(() => setSiteId(data.siteId), [data.siteId]);
  useEffect(() => { if (data.error) setLocalError(""); }, [data.error]);
  const field = { minHeight: PLATE_STATE_PICKER_VISUALS.compactHeight, borderWidth: PLATE_STATE_PICKER_VISUALS.borderWidth, borderColor: primary, borderRadius: PLATE_STATE_PICKER_VISUALS.pillRadius, backgroundColor: PLATE_STATE_PICKER_VISUALS.surface, color: "#ececec", fontFamily:"Inter_400Regular", fontSize:14, paddingHorizontal:12, paddingVertical:0 } as const;
  const action = { height:32, minHeight:32, borderWidth:1, borderColor:primary, borderRadius:8, paddingHorizontal:8, paddingVertical:0, backgroundColor:"#2b2b2f", justifyContent:"center" } as const;
  const actionLabel = { color:"#ececec", fontFamily:"Inter_400Regular", fontWeight:"400" as const, fontSize:12 };
  const submit = () => { if (!title.trim() || !siteId) { setLocalError(data.requiredMessage); return; } setLocalError(""); onSubmit(); };
  return <DismissibleModal contentHasCloseControl dismissDisabled={data.submitting} visible transparent animationType="fade" onRequestClose={onClose}>
    <View style={{ flex: 1, alignItems: "flex-end", backgroundColor: "#000b" }}>
      <View style={{ width: "100%", maxWidth: 560, height: "100%", backgroundColor: "#242426", borderLeftColor: primary, borderLeftWidth: 1 }}>
        <View style={{ borderBottomColor: "#444", borderBottomWidth: 1, padding: 8, flexDirection: "row", alignItems: "flex-start", gap: 8 }}><Feather name="shield" size={20} color={primary}/><View style={{ flex: 1 }}><Text accessibilityRole="header" style={gateDashboardCardTitle}>{data.title}</Text><Text style={{ color: "#b3b3b3", fontSize: 13, paddingTop: 4 }}>{data.description}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Close incident report" disabled={data.submitting} onPress={onClose} style={[action,{width:32,alignItems:"center"}]}><Feather name="x" size={16} color="#ececec"/></Pressable></View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, padding: 8, paddingBottom: 16 }}>
          <Text accessibilityRole="header" style={gateDashboardCardTitle}>{data.formTitle}</Text>
          <View style={{gap:8}}><Text style={{color:"#ececec",fontFamily:"Inter_400Regular",fontSize:14}}>{data.siteLabel}</Text>
          <GateSelectField testID="incident-site" label={data.siteLabel} value={siteId} options={data.sites.map(site=>({value:site.id,label:site.name}))} disabled={data.submitting} onChange={value=>{setSiteId(value);setLocalError("");onField("site",value);}} /></View>
          {data.gateLabel && !!data.gates?.length && <View style={{gap:8}}><Text style={{color:"#ececec",fontFamily:"Inter_400Regular",fontSize:14}}>{data.gateLabel}</Text>
          <GateSelectField testID="incident-gate" label={data.gateLabel} value={data.gateId??""} options={data.gates.map(gate=>({value:gate.id,label:gate.name}))} disabled={data.submitting} onChange={value=>onField("gate",value)} /></View>}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{data.eventTypes.map(type => <Pressable key={type.id} accessibilityRole="radio" accessibilityState={{ checked: type.selected }} onPress={() => onEventType(type.id)} style={[action, { borderColor: type.selected ? primary : "#555" }]}><Text style={actionLabel}>{type.label}</Text></Pressable>)}</View>
          <Text style={{ color: "#ececec", fontFamily:"Inter_400Regular", fontSize:14 }}>{data.incidentTitleLabel}</Text>
          <TextInput accessibilityLabel={data.incidentTitleLabel} value={title} onChangeText={value => { setTitle(value); setLocalError(""); onField("title", value); }} editable={!data.submitting} style={field} />
          <Text style={{ color: "#ececec", fontFamily:"Inter_400Regular", fontSize:14 }}>{data.descriptionLabel}</Text>
          <TextInput accessibilityLabel={data.descriptionLabel} value={description} onChangeText={value => { setDescription(value); onField("description", value); }} editable={!data.submitting} multiline style={[field, { height: 112, minHeight: 112, borderRadius:12, paddingVertical: 8, textAlignVertical: "top" }]} />
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: data.anonymous }} onPress={() => onField("anonymous")} style={action}><Text style={actionLabel}>{data.anonymous ? "☑" : "□"} {data.anonymousLabel}</Text></Pressable>
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: data.stopWork }} onPress={() => onField("stopWork")} style={action}><Text style={actionLabel}>{data.stopWork ? "☑" : "□"} {data.stopWorkLabel}</Text></Pressable>
          {(data.error || localError) && <GateFormNotice message={data.error || localError} />}
          <Pressable accessibilityRole="button" accessibilityLabel={data.submitLabel} accessibilityState={{ disabled: data.submitting }} disabled={data.submitting} onPress={submit} style={[action, { opacity:data.submitting?0.5:1 }]}><Text style={actionLabel}>{data.submitLabel}</Text></Pressable>
        </ScrollView>
      </View>
    </View>
  </DismissibleModal>;
}
