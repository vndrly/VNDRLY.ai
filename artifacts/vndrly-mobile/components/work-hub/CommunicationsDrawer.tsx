import React, { useState } from "react";
import { ScrollView, View } from "react-native";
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
  ["notifications", "bell-ring", "Notifications"], ["connected", "mail", "Email"],
];
export default function CommunicationsDrawer({ open, onHome, fullscreen, onFullscreen, search, onSearch, section }: {
  open: (href: string) => void; onHome: () => void; fullscreen: boolean; onFullscreen: () => void;
  search: string; onSearch: (value: string) => void; section?: string;
}) {
  const { primary } = useColors();
  const [searching, setSearching] = useState(false);
  const select = (view?: string) => { setSearching(false); onSearch(""); if (view) open(`/work-hub/chat?view=${view}`); else onHome(); };
  const tool = (name: WorkHubIconName, label: string, onPress: () => void, selected: boolean) => <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }} onPress={onPress}
    style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center" }}><WorkHubIcon name={name} color={selected ? primary : "#ececec"} /></Pressable>;
  return <View testID="communications-drawer" style={{ gap: 8, paddingBottom: 8 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <WorkHubIcon name="radio" color={primary} /><Text accessibilityRole="header" style={{ color: "#ececec", flex: 1, fontFamily: "Inter_700Bold", fontSize: 17, lineHeight: 22 }}>Comms</Text>
      <SphereBackButton size={33} accessibilityLabel={searching ? "Hide Work Hub search" : "Show Work Hub search"} accessibilityState={{ expanded: searching }} onPress={() => { setSearching(value => !value); if (searching) onSearch(""); }} overlay={<WorkHubIcon name="search" color="#fff" />} />
      <SphereBackButton size={33} accessibilityLabel={fullscreen ? "Exit full screen" : "Expand Communications to full screen"} accessibilityState={{ selected: fullscreen }} onPress={onFullscreen} overlay={<WorkHubIcon name={fullscreen ? "minimize-2" : "maximize-2"} color="#fff" />} />
    </View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"><View accessibilityRole="toolbar" accessibilityLabel="Comms menu" style={{ flexDirection: "row", alignItems: "center", gap: 8, borderBottomWidth: 1, borderBottomColor: primary }}>
      {tool("list-todo", "Workspace", () => select(), !section)}
      {sections.map(([view, icon, label]) => tool(icon, label, () => select(view), section === view))}
    </View></ScrollView>
    {searching && <WorkHubSearch embedded quiet onOpen={openSearchResult} />}
  </View>;
}
