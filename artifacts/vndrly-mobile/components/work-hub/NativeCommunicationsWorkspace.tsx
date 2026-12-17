import NativeFileLibrary from "./NativeFileLibrary";
import {ConversationToolsProvider} from './ConversationTools';
import NativeAutoflows from "./NativeAutoflows";
import React, { useEffect, useState, lazy, Suspense } from "react";
import { pageSideInset } from "@/lib/screen-insets";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { Platform, ScrollView, View, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import AskVPttButton from "@/components/AskVPttButton";
import GateWebPage from "@/components/GateWebPage";
import InPageHeader from "@/components/InPageHeader";
import { useGateHeaderActions } from "@/components/gate/GateHeaderActions";
import CommunicationsDrawer from "@/components/work-hub/CommunicationsDrawer";
import CommunicationsPollsPanel from "@/components/work-hub/CommunicationsPollsPanel";
import CommunicationsConversationsPanel from "@/components/work-hub/CommunicationsConversationsPanel";
import CommunicationsMeetingsPanel from "@/components/work-hub/CommunicationsMeetingsPanel";
import CommunicationsEmailPanel from "@/components/work-hub/CommunicationsEmailPanel";
import NotificationsScreen from "@/app/notifications";
import WorkHubCalls from "@/components/WorkHubCalls";
import NativeWorkHubCommunications from "@/components/work-hub/NativeWorkHubCommunications";
import { useColors } from "@/hooks/useColors";
import { iosPageLayout } from "@/lib/ios-page-layout";
import { isIPhoneCommunications } from "../../../vndrly/src/lib/communications-device";
import { useWorkHubFullscreen } from "./WorkHubFullscreen";
import FullscreenAssistant from "./FullscreenAssistant";

const ProfilePanel=lazy(()=>import("@/app/(tabs)/profile").then(module=>({default:module.WorkHubProfileCard})));
type Section = "files" | "polls" | "channels" | "chat" | "connected" | "calls" | "notifications" | "meetings" | "attention";
function inlineSection(view: unknown): Section | undefined {
  if (view === "files" || view === "attention" || view === "polls" || view === "channels" || view === "chat" || view === "connected" || view === "calls" || view === "notifications" || view === "meetings") return view;
}

export default function CommunicationsPage() {
  const params = useLocalSearchParams();
  const section = inlineSection(params.view);
  const channel = section && section !== "polls" && typeof params.channel === "string" ? params.channel : undefined;
  const hasDetail = Object.keys(params).some(key => !key.startsWith("gate") && !(section && key === "view") && !(channel && key === "channel"));
  return !iosPageLayout || (hasDetail && !section)
    ? <GateWebPage path="/work-hub/chat" />
    : <CommunicationsOverview key={JSON.stringify([section, channel])} initialSection={section} initialChannel={channel} />;
}

export function CommunicationsOverview({ initialSection, initialChannel, inline = false }: { initialSection?: Section; initialChannel?: string; inline?: boolean }) {
  const [profileOpen,setProfileOpen]=useState(false);
  const frame = useWorkHubFullscreen();
  const { i18n } = useTranslation();
  const { primary } = useColors();
  const spanish = i18n.language.startsWith("es");
  const [search, setSearch] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const params=useLocalSearchParams();
  const [section, setSection] = useState(initialSection??inlineSection(params.view));
  useEffect(()=>{const next=inlineSection(params.view);if(next)setSection(next);},[params.view]);
  const [channel, setChannel] = useState(initialChannel);

  const [accountId,setAccountId]=useState(typeof params.accountId==="string"?params.accountId:undefined);
  const { width } = useWindowDimensions();
  const phoneLayout = Platform.OS === "ios" ? !Platform.isPad : Platform.OS === "web" && isIPhoneCommunications();
  // iPhone uses list/detail in both orientations; iPad and desktop keep their layout.
  const chatLayout = section === "chat" || section === "channels" ? phoneLayout ? "portrait" : "landscape" : undefined;
  const conversationOnly = chatLayout === "portrait" && Boolean(channel);
  const setShellFullscreen = useGateHeaderActions()?.setMapFullscreen;
  useEffect(() => {
    if (!fullscreen) return;
    if (inline && frame) { frame.setActive("comms"); return () => frame.setActive(null); }
    setShellFullscreen?.(true, true);
    return () => setShellFullscreen?.(false);
  }, [fullscreen, inline, frame?.setActive, setShellFullscreen]);
  const home = () => { setProfileOpen(false); setSection(undefined); setChannel(undefined); setSearch(""); };
  const open = (href: string) => {
    setProfileOpen(false);
    const target = new URL(href, "https://vndrly.ai");
    const next = target.pathname === "/work-hub/chat" ? inlineSection(target.searchParams.get("view")) : undefined;
    if (next) {
      setSearch("");
      setSection(next);
      setAccountId(target.searchParams.get("accountId")??undefined);
      setChannel(target.searchParams.get("channel") ?? undefined);
      return;
    }
    setFullscreen(false);
    router.push(href as Href);
  };

  return <ConversationToolsProvider><ScrollView testID="ios-communications-overview" scrollEnabled={!inline && !section} keyboardShouldPersistTaps="handled"
    style={{ ...(inline && !fullscreen ? {} : {flex: 1}), backgroundColor: fullscreen ? "#242426" : "#3a3d42" }}
    contentContainerStyle={inline && !fullscreen ? {} : section?{flexGrow:1,height:"100%",paddingHorizontal:fullscreen?0:pageSideInset(4),paddingBottom:fullscreen?0:8,gap:8}:fullscreen ? { flexGrow: 1 } : { paddingHorizontal: pageSideInset(4), paddingBottom: 16, gap: 12 }}>
    {!inline && !fullscreen && !conversationOnly && <InPageHeader title={spanish ? "Comunicaciones" : "Communications"} onBack={() => {
      if (channel) setChannel(undefined);
      else if (section) home();
      else if (router.canGoBack()) router.back();
      else router.replace("/work-hub");
    }} right={<View style={{ flexShrink: 0 }}><AskVPttButton logo testID="communications-askv" /></View>} />}
    <NativeWorkHubCommunications onNavigate={open} attentionOnly={section === "attention"} overviewCounters search={search} fullscreen={fullscreen} conversationOnly={conversationOnly}
      panel={({ channels, polls }) => profileOpen ? <ScrollView nestedScrollEnabled style={{flex:1,minHeight:0}} keyboardShouldPersistTaps="handled"><Suspense fallback={<View accessibilityLabel="Loading profile"/>}><ProfilePanel/></Suspense></ScrollView> : !section ? <NativeAutoflows /> : section === "files" ? <ScrollView nestedScrollEnabled style={{flex:1,minHeight:0}} keyboardShouldPersistTaps="handled"><NativeFileLibrary embedded/></ScrollView> : section === "meetings" ? <CommunicationsMeetingsPanel/> : section === "connected" ? <CommunicationsEmailPanel accountId={accountId}/> : section === "calls" ? <WorkHubCalls embedded/> : section === "notifications" ? <View style={{flex:1,minHeight:0}}><NotificationsScreen embedded comms onBack={home}/></View> : section === "polls" ? <CommunicationsPollsPanel polls={polls} search={search} onSearch={setSearch} /> :
        <CommunicationsConversationsPanel section={section === "attention" ? "chat" : section} channels={channels} selected={channel} onSelect={setChannel} search={search} onSearch={setSearch} fullscreen={fullscreen} layout={chatLayout} />}
      controls={<>{fullscreen && <FullscreenAssistant title="Communications" />}<CommunicationsDrawer onProfile={()=>setProfileOpen(value=>!value)} profileOpen={profileOpen} section={section} open={open} onHome={home} fullscreen={fullscreen} onFullscreen={() => setFullscreen(value => !value)} search={search} onSearch={setSearch} /></>} />

  </ScrollView></ConversationToolsProvider>;
}
