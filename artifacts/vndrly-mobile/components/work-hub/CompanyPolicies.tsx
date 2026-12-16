import ProfileAttention from '../profile/ProfileAttention';
import AppModalHeaderNative from './AppModalHeaderNative';
import WorkHubIcon from './WorkHubIcon';
import React, { useEffect, useState } from "react";
import { Text, View, ScrollView } from "react-native";
import { Feather } from "@expo/vector-icons";
import { z } from "zod/v4";
import { FormCampaignConfigSchema, FormCampaignSummarySchema, type FormCampaignConfig } from "@workspace/api-zod";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { useFormCampaigns } from "@/lib/use-form-campaigns";
import SphereBackButton from "@/components/SphereBackButton";
import Button from "./WorkHubMiniCardButton";
import Editor from "./FormCampaignEditor";
import Response from "./FormCampaignResponse";
import Progress from "./FormCampaignProgress";
import { companyPolicyAttention, policyDueAt, sortCompanyPolicies } from "../../../vndrly/src/components/work-hub/company-policy-status";
import { PILL_COLORS } from "../../../vndrly/src/lib/pill-colors";

/** Same policy selection, archive and signing flow as web CompanyPoliciesButton. */
export default function CompanyPolicies({ children }: { children?: (button: React.ReactNode, panel: React.ReactNode) => React.ReactNode }) {
  const colors = useColors(), { user } = useAuth();
  const api = useFormCampaigns("/api/work-hub/form-campaigns?includeArchivedPolicies=true", value => z.object({ campaigns: z.array(FormCampaignSummarySchema) }).parse(value));
  const policies = sortCompanyPolicies(api.data?.campaigns.filter(p => p.kind === "acknowledgement") ?? []);
  const [open, setOpen] = useState(false), [archived, setArchived] = useState(false);
  const [selected, setSelected] = useState<string | null>(null), [showAdmin, setShowAdmin] = useState(false);
  const [editor, setEditor] = useState<{ config: FormCampaignConfig; id?: string; version?: number } | null>(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(timer); }, []);
  useEffect(() => setShowAdmin(false), [selected]);
  const status = companyPolicyAttention(policies, now);
  const admin = user?.role === "admin" || user?.availableMemberships?.some(m => m.id === user.activeMembershipId && m.role === "admin");
  const policy = policies.find(p => p.campaignId === selected);
  const text = { color: "#ececec", fontFamily: "Inter_400Regular", fontSize: 12, lineHeight: 18 };
  const button = <ProfileAttention needed={status.pending>0}><SphereBackButton size={33} color={status.tone === "brand" ? colors.primary : PILL_COLORS[status.tone]} accessibilityLabel="Company Policies" accessibilityState={{ expanded: open }} onPress={() => setOpen(value => !value)} overlay={<WorkHubIcon name="file-check-2" size={18} color="#fff"/>} /></ProfileAttention>;
  const panel = open && <View testID="company-policies-panel" style={{ borderWidth: 2, borderColor: colors.primary, borderRadius: 14, padding: 8, gap: 8, backgroundColor: "#242426" }}>
      <AppModalHeaderNative icon="file-check-2" title="Company Policies" description="Review and sign your company policies."/>
      <View accessibilityRole="tablist" accessibilityLabel="Policy lists" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}><Button accessibilityRole="tab" accessibilityState={{ selected: !archived }} onPress={() => { setArchived(false); setSelected(null); }}>All policies</Button><Button accessibilityRole="tab" accessibilityState={{ selected: archived }} onPress={() => { setArchived(true); setSelected(null); }}>Archived</Button>{admin && <View style={{marginLeft:"auto"}}><Button onPress={() => { setOpen(false); setEditor({ config: FormCampaignConfigSchema.parse({ kind: "acknowledgement", title: "Company policy", policyVersion: "1", durationHours: 720, audience: { mode: "all_active", userIds: [], rolling: true } }) }); }}>Create policy</Button></View>}</View>
      <ScrollView nestedScrollEnabled style={{minHeight:392,maxHeight:792,flexGrow:0}} contentContainerStyle={{gap:8,paddingRight:4}}>
      {api.loading && <Text style={text}>Loading company policies…</Text>}
      {!!api.error && <><Text accessibilityRole="alert" style={text}>Company policies could not load.</Text><Button onPress={() => void api.reload()}>Retry</Button></>}
      {!api.loading && !api.error && !policies.some(p => Boolean(p.state.archived) === archived) && <Text style={text}>{archived ? "No archived policies." : "No company policies have been assigned."}</Text>}
      {!selected && policies.filter(p => Boolean(p.state.archived) === archived).map(p => <View key={p.campaignId} style={{ gap: 4, borderWidth: 1, borderColor: colors.primary, borderRadius: 12, padding: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}><View style={{flex:1,minWidth:0,flexDirection:'row',alignItems:'center',gap:8}}><WorkHubIcon name="file-check-2" color={colors.primary}/><Text accessibilityRole="header" style={{...text,flex:1,fontFamily:'Inter_700Bold',fontSize:17,lineHeight:22,fontWeight:'700'}}>{p.title}</Text></View>{!archived && <Button onPress={() => setSelected(p.campaignId)}>Review Policy</Button>}</View>
        {(archived || p.state.status === "draft") && <Text style={text}>{archived ? "Archived" : "Draft"}</Text>}
        <Text style={text}>{p.description || "No description provided."}</Text>
        {p.state.status !== "draft" && <Text style={text}>{p.completed ? "Signed" : p.instanceId ? `Unsigned${policyDueAt(p) ? ` · Sign by ${new Date(policyDueAt(p)!).toLocaleDateString()}` : ""}` : "Not assigned to you"}</Text>}
      </View>)}
      {policy && <View style={{gap:12,position:"relative",borderWidth:1,borderColor:colors.primary,borderRadius:12,padding:12}}>
        {admin && policy.canManage && <View style={{position:"absolute",top:8,right:8,zIndex:1}}><SphereBackButton size={33} accessibilityLabel="Policy administration" accessibilityState={{ expanded: showAdmin }} onPress={() => setShowAdmin(value => !value)} overlay={<Feather name="sliders" size={18} color="#fff" />} /></View>}
        {policy.instanceId ? <Response policySigning instanceId={policy.instanceId} onSubmitted={() => void api.reload()} hideResults /> : <><View style={{flexDirection:'row',alignItems:'center',gap:8,paddingRight:40}}><WorkHubIcon name="file-check-2" color={colors.primary}/><Text accessibilityRole="header" style={{...text,flex:1,fontFamily:'Inter_700Bold',fontWeight:'700',fontSize:17,lineHeight:22}}>{policy.title}</Text></View><Text style={text}>{policy.description || "No description provided."}</Text></>}
        {admin && policy.canManage && showAdmin && <View style={{borderTopWidth:1,borderTopColor:'#ffffff26',paddingTop:8}}><Progress policyView campaignId={policy.campaignId} onEdit={(config, version) => { setOpen(false); setEditor({ config, id: policy.campaignId, version }); }} onDeleted={() => { setSelected(null); void api.reload(); }} /></View>}
      </View>}
      </ScrollView><View style={{alignItems:'flex-end',paddingTop:8,borderTopWidth:1,borderTopColor:'#ffffff26'}}><Button onPress={()=>setOpen(false)}>Close</Button></View>
    </View>;
  return <>
    {children ? children(button, panel) : <>{button}{panel}</>}
    {editor && <Editor visible policyOnly initial={editor.config} campaignId={editor.id} version={editor.version} onClose={() => { setEditor(null); setOpen(true); }} onSaved={id => { setEditor(null); setSelected(id); setOpen(true); void api.reload(); }} />}
  </>;
}

