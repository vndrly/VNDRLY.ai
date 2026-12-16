import React, { createContext, useContext, useState } from "react";
import { Text, View } from "react-native";
import WorkHubIcon from "./WorkHubIcon";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { mobileOwner } from "@/lib/work-hub-mobile";
import { captureAuthScope, isAuthScopeCurrent } from "@/lib/auth";
import { openAuthorizedAssistantLink } from "@/lib/askv-client-tools";
import { useAskVVoiceSession } from "@/hooks/use-askv-voice-session";
import { useColors } from "@/hooks/useColors";
import AskVConversation from "@/components/AskVConversation";
import DismissibleModal from "@/components/DismissibleModal";
import SphereBackButton from "@/components/SphereBackButton";
import WorkHubMiniCardButton from "./WorkHubMiniCardButton";
import { availableNextStepWorkflows, autoflowGuidancePrompt, type AccountNextStepsSummary, type NextStepWorkflow } from "../../../vndrly/src/lib/next-steps-model";

type FlowState = { workflows: NextStepWorkflow[]; selected: NextStepWorkflow | null; pending: boolean; error: boolean; notice: string; refresh: () => void; enter: (workflow: NextStepWorkflow) => Promise<void> };
const AutoflowsContext = createContext<FlowState | null>(null);

/** Lives above pages, retaining the selected workflow and conversation through navigation. */
export function NativeAutoflowsProvider({ children }: React.PropsWithChildren) {
  const { user, activeMembershipId } = useAuth(), owner = mobileOwner(user);
  const voice = useAskVVoiceSession();
  const vendorAdmin = user?.role === "vendor" && (user.vendorRole === "admin" || user.availableMemberships?.some(membership => membership.id === activeMembershipId && membership.role === "admin"));
  const gateRole = user?.vendorRole === "gatekeeper" || user?.vendorRole === "gate_supervisor" || !!user?.managedSubcontractor?.siteGrants.length;
  const queryEnabled = !!user?.id && !!activeMembershipId && owner?.type === "vendor" && (vendorAdmin || gateRole || (user.role === "vendor" && user.vendorRole === "office") || user.role === "field_employee");
  const identity = JSON.stringify([user?.id, activeMembershipId, owner?.type, owner?.id]);
  const [plan, setPlan] = useState<{ identity: string; workflow: NextStepWorkflow }>();
  const [pane, setPane] = useState<string>();
  const [notice, setNotice] = useState("");
  const selected = plan?.identity === identity ? plan.workflow : null;
  const query = useQuery({ queryKey: ["account-next-steps", user?.id, activeMembershipId, owner?.type, owner?.id],
    queryFn: ({ signal }) => apiFetch<AccountNextStepsSummary>("/api/account-next-steps", { signal, headers: { "X-VNDRLY-Actor-User": String(user?.id), "X-VNDRLY-Vendor": String(owner?.id), "X-VNDRLY-Membership": String(activeMembershipId) } }),
    enabled: queryEnabled, staleTime: 30000, gcTime: 30 * 60000, retry: false });
  async function enter(workflow: NextStepWorkflow) {
    if (!workflow.action || selected && selected.id !== workflow.id && selected.kind !== "card-guide") return;
    const scope = captureAuthScope();
    setNotice("");
    setPlan({ identity, workflow });
    const opened = await openAuthorizedAssistantLink(workflow.action.href);
    if (!isAuthScopeCurrent(scope)) return;
    if (!opened.ok) { setNotice(opened.message); return; }
    setPane(identity);
    requestAnimationFrame(() => { if (isAuthScopeCurrent(scope)) void voice.assistant.send(autoflowGuidancePrompt(workflow)); });
  }
  return <AutoflowsContext.Provider value={{ workflows: availableNextStepWorkflows(query.data), selected, pending: queryEnabled && query.isPending, error: query.isError, notice, refresh: () => { if (queryEnabled) void query.refetch(); }, enter }}>
    {children}
    <DismissibleModal visible={pane === identity} transparent onRequestClose={() => setPane(undefined)} dismissLabel="close" contentHasCloseControl>
      <View style={{ flex: 1, justifyContent: "center", padding: 12, backgroundColor: "#0008" }}><View style={{ flex: 1, maxHeight: "92%", borderRadius: 16, overflow: "hidden", backgroundColor: "#242426" }}><AskVConversation embedded onClose={() => setPane(undefined)} /></View></View>
    </DismissibleModal>
  </AutoflowsContext.Provider>;
}

export default function NativeAutoflows() {
  const next = useContext(AutoflowsContext), { primary } = useColors();
  const muted = { color: "#b3b3b3", fontFamily: "Inter_400Regular", fontSize: 12, lineHeight: 18 } as const;
  return <View accessibilityLabel="Autoflows" style={{ paddingTop: 10, paddingHorizontal: 6, paddingBottom: 12, gap: 12 }}>
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
      <View style={{ flex: 1, minWidth: 0, paddingTop: 4.5 }}><View style={{ height:24, minHeight:24, flexDirection: "row", alignItems: "center", gap: 8 }}><WorkHubIcon name="list-todo" color={primary} /><Text accessibilityRole="header" style={{ color: "#ececec", fontFamily: "Inter_700Bold", fontSize: 17, lineHeight: 22 }}>Workspace</Text></View>
        <Text style={[muted, { marginTop: 0, paddingLeft: 28 }]}>Autoflows · Work that needs your attention. Open a workflow to continue with V.</Text>
      </View>
      <SphereBackButton size={33} accessibilityLabel="Refresh workflows" disabled={!next || next.pending} onPress={next?.refresh} overlay={<WorkHubIcon name="refresh-cw" color="#fff" />} />
    </View>
    {next?.pending ? <Text accessibilityRole="text" style={muted}>Checking your workflows…</Text> : next?.error ? <Text accessibilityRole="alert" style={muted}>Workflows could not be loaded. Refresh to try again.</Text> : <>
      {!next?.workflows.length && <Text style={muted}>No pending workflows were returned for your account.</Text>}
      {!!next?.workflows.length&&<View style={{gap:8}}>{next.workflows.map(workflow => { const active = next.selected?.id === workflow.id, busy = !!next.selected && !active && next.selected.kind !== "card-guide";
        return <View key={workflow.id} style={{ borderWidth: 1, borderColor: primary, borderRadius: 8, padding: 12, flexDirection: "row", alignItems: "center", gap: 12 }}><View style={{ flex: 1 }}><Text style={{ color: "#ececec", fontFamily: "Inter_600SemiBold", fontWeight:"600", fontSize: 14 }}>{workflow.title}</Text><Text style={[muted,{marginVertical:4}]}>{workflow.message || workflow.description || workflow.action?.title}</Text>{workflow.deadline && <Text style={muted}>Due: {workflow.deadline}</Text>}</View>
          <WorkHubMiniCardButton disabled={busy} accessibilityLabel={`${active ? "Resume" : "Start"} ${workflow.title}`} onPress={() => { void next.enter(workflow); }}><Text style={{color:'#ececec',fontFamily:'Inter_400Regular',fontSize:12,fontWeight:'400'}}>{active ? "Resume" : "Start"}</Text><WorkHubIcon name="chevron-right" size={14} color="#fff" /></WorkHubMiniCardButton>
        </View>; })}</View>}
      {next?.selected && <Text style={muted}>Active: {next.selected.title}. Resume it before starting another workflow.</Text>}
      {!!next?.notice && <Text accessibilityRole="alert" style={muted}>{next.notice}</Text>}
    </>}
  </View>;
}
