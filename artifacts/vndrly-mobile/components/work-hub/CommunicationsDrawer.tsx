import {useConversationTools} from './ConversationTools';
import React, { useState } from "react";
import { View } from "react-native";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import { useColors } from "@/hooks/useColors";
import SphereBackButton from "@/components/SphereBackButton";
import WorkHubIcon, { type WorkHubIconName } from "./WorkHubIcon";
import { Text } from "react-native";
import { router } from "expo-router";
import { WorkHubSearch, type WorkHubSearchDestination } from "./WorkHubSearch";

function openSearchResult(destination: WorkHubSearchDestination) {
  if (destination.module === "search-item" && destination.section && destination.itemId) router.push(`/work-hub/search-item/${encodeURIComponent(destination.section)}/${encodeURIComponent(destination.itemId)}` as never);
  else if (destination.module === "meeting" && destination.occurrenceId) router.push(`/work-hub/meeting/${encodeURIComponent(destination.occurrenceId)}` as never);
  else if (destination.module === "files-notes" && destination.assetId) router.push(`/work-hub/files-notes?section=inventory&assetId=${encodeURIComponent(destination.assetId)}` as never);
}

const sections: readonly [string, WorkHubIconName, string][] = [
  ["channels", "hash", "Channels"], ["chat", "message-square", "Chats"],
  ["calls", "phone-incoming", "Calls & Voicemail"], ["meetings", "calendar-days", "Meetings"],
  ["notifications", "bell-ring", "Notifications"], ["connected", "mail", "Email"], ["files", "files", "File Library"],
];
export default function CommunicationsDrawer({ open, onHome, fullscreen, onFullscreen, search, onSearch, section,onProfile,profileOpen=false }: {
  open: (href: string) => void; onHome: () => void; fullscreen: boolean; onFullscreen: () => void;
  search: string; onSearch: (value: string) => void; section?: string;onProfile?:()=>void;profileOpen?:boolean;
}) {
  const { primary } = useColors();
  const conversationTools=useConversationTools();
  const [searching, setSearching] = useState(false);
  const select = (view?: string) => { setSearching(false); onSearch(""); if (view) open(`/work-hub/chat?view=${view}`); else onHome(); };
  const tool = (name: WorkHubIconName, label: string, onPress: () => void, selected: boolean) => <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }} onPress={onPress}
    style={{ width: 32, height: 28, alignItems: "center", justifyContent: "center" }}><View style={{ top: -4 }}><WorkHubIcon name={name} color={selected ? primary : "#ececec"} /></View></Pressable>;
  return <View testID="communications-drawer" style={{ gap: 4, paddingBottom: 0,marginHorizontal:-4 }}>
    <View style={{ height: 32, flexDirection: "row", alignItems: "center", gap: 8 }}>
      <WorkHubIcon name="radio" color={primary} /><Text accessibilityRole="header" style={{ color: "#ececec", flex: 1, fontFamily: "Inter_700Bold", fontSize: 17, lineHeight: 22 }}>Comms</Text>
      {!section&&<SphereBackButton size={33} accessibilityLabel={searching ? "Hide Work Hub search" : "Show Work Hub search"} accessibilityState={{ expanded: searching }} onPress={() => { setSearching(value => !value); if (searching) onSearch(""); }} overlay={<WorkHubIcon name="search" color="#fff" />} />}
      {onProfile&&<SphereBackButton size={33} accessibilityLabel="Profile & Settings" accessibilityState={{expanded:profileOpen}} onPress={onProfile} overlay={<WorkHubIcon name="user-cog" color="#fff"/>}/>}
      <SphereBackButton size={33} accessibilityLabel={fullscreen ? "Exit full screen" : "Expand Communications to full screen"} accessibilityState={{ selected: fullscreen }} onPress={onFullscreen} overlay={<WorkHubIcon name={fullscreen ? "minimize-2" : "maximize-2"} color="#fff" />} />
    </View>
    <View accessibilityRole="toolbar" accessibilityLabel="Comms menu" style={{width:'100%', minHeight:28, flexDirection: "row",flexWrap:'wrap', alignItems: "center", gap: 8, borderBottomWidth: 1, borderBottomColor: primary }}>
      {tool("list-todo", "Workspace", () => select(), !section)}
      {sections.map(([view, icon, label]) => tool(icon, label, () => select(view), section === view))}
      {conversationTools?.tools}
    </View>
    {!section&&searching && <WorkHubSearch embedded quiet onOpen={openSearchResult} />}
  </View>;
}
