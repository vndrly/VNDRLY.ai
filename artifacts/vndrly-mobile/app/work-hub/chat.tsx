import React, { useEffect, useState } from "react";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { Platform, ScrollView, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import GateWebPage from "@/components/GateWebPage";
import InPageHeader from "@/components/InPageHeader";
import ProfileMiniCardButton from "@/components/ProfileMiniCardButton";
import { useGateHeaderActions } from "@/components/gate/GateHeaderActions";
import CommunicationsDrawer from "@/components/work-hub/CommunicationsDrawer";
import CommunicationsPollsPanel from "@/components/work-hub/CommunicationsPollsPanel";
import CommunicationsConversationsPanel from "@/components/work-hub/CommunicationsConversationsPanel";
import NativeWorkHubCommunications from "@/components/work-hub/NativeWorkHubCommunications";
import { useColors } from "@/hooks/useColors";
import { iosPageLayout } from "@/lib/ios-page-layout";

type Section = "polls" | "channels" | "chat";
function inlineSection(view: unknown): Section | undefined {
  if (view === "polls" || view === "channels" || view === "chat") return view;
}

export default function CommunicationsPage() {
  const params = useLocalSearchParams();
  const section = inlineSection(params.view);
  const channel = section && section !== "polls" && typeof params.channel === "string" ? params.channel : undefined;
  const hasDetail = Object.keys(params).some(key => !key.startsWith("gate") && !(section && key === "view") && !(channel && key === "channel"));
  return !iosPageLayout || hasDetail
    ? <GateWebPage path="/work-hub/chat" />
    : <CommunicationsOverview key={JSON.stringify([section, channel])} initialSection={section} initialChannel={channel} />;
}

function CommunicationsOverview({ initialSection, initialChannel }: { initialSection?: Section; initialChannel?: string }) {
  const { i18n } = useTranslation();
  const { primary } = useColors();
  const spanish = i18n.language.startsWith("es");
  const [search, setSearch] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const [section, setSection] = useState(initialSection);
  const [channel, setChannel] = useState(initialChannel);
  const { width, height } = useWindowDimensions();
  const phoneLayout = Platform.OS === "ios" ? !Platform.isPad : width <= 1000;
  const chatLayout = section === "chat" && phoneLayout ? (height >= width ? "portrait" : "landscape") : undefined;
  const conversationOnly = chatLayout === "portrait" && Boolean(channel);
  const setShellFullscreen = useGateHeaderActions()?.setMapFullscreen;
  useEffect(() => {
    if (!fullscreen) return;
    setShellFullscreen?.(true);
    return () => setShellFullscreen?.(false);
  }, [fullscreen, setShellFullscreen]);
  const home = () => { setSection(undefined); setChannel(undefined); setSearch(""); };
  const open = (href: string) => {
    const target = new URL(href, "https://vndrly.ai");
    const next = target.pathname === "/work-hub/chat" ? inlineSection(target.searchParams.get("view")) : undefined;
    if (next) {
      setSearch("");
      setSection(next);
      setChannel(target.searchParams.get("channel") ?? undefined);
      return;
    }
    setFullscreen(false);
    router.push(href as Href);
  };

  return <ScrollView testID="ios-communications-overview"
    style={{ flex: 1, backgroundColor: fullscreen ? "#242426" : "#3a3d42" }}
    contentContainerStyle={fullscreen ? { flexGrow: 1 } : { paddingHorizontal: 4, paddingBottom: 16, gap: 12 }}>
    {!fullscreen && !conversationOnly && <InPageHeader title={spanish ? "Comunicaciones" : "Communications"} onBack={() => {
      if (channel) setChannel(undefined);
      else if (section) home();
      else if (router.canGoBack()) router.back();
      else router.replace("/work-hub");
    }} right={<ProfileMiniCardButton borderColor={primary} inHeader onPress={() => open("/work-hub/chat?view=workspace")}>
      {spanish ? "Abrir espacio de trabajo" : "Open workspace"}
    </ProfileMiniCardButton>} />}
    <NativeWorkHubCommunications onNavigate={open} overviewCounters search={search} fullscreen={fullscreen} conversationOnly={conversationOnly}
      panel={section ? ({ channels, polls }) => section === "polls" ? <CommunicationsPollsPanel polls={polls} search={search} onSearch={setSearch} /> :
        <CommunicationsConversationsPanel section={section} channels={channels} selected={channel} onSelect={setChannel} search={search} fullscreen={fullscreen} layout={chatLayout} /> : undefined}
      controls={<CommunicationsDrawer open={open} onHome={home} fullscreen={fullscreen} onFullscreen={() => setFullscreen(value => !value)} search={search} onSearch={setSearch} />} />
  </ScrollView>;
}
