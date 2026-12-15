import React, { useEffect, useRef, useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import WorkHubConversation from "@/components/WorkHubConversation";
import { useColors } from "@/hooks/useColors";
import { WorkspaceRow } from "./WorkspacePanel";
import { isDirectChat, type CommunicationsChannel } from "./NativeWorkHubCommunications";
import StartConversationButton from "./StartConversationButton";
import WorkHubIcon from "./WorkHubIcon";

export default function CommunicationsConversationsPanel({ section, channels, selected, onSelect, search, fullscreen = false, layout }: {
  section: "channels" | "chat";
  channels: UseQueryResult<CommunicationsChannel[]>;
  selected?: string;
  onSelect: (id?: string) => void;
  search: string;
  fullscreen?: boolean;
  layout?: "portrait" | "landscape";
}) {
  const { i18n } = useTranslation();
  const { primary } = useColors();
  const { height } = useWindowDimensions();
  const listScroll = useRef<ScrollView>(null);
  const listOffsets = useRef<Record<string,number>>({chat:0,channels:0});
  useEffect(() => { if(layout === "portrait" && !selected) requestAnimationFrame(() => listScroll.current?.scrollTo({y:listOffsets.current[section] ?? 0,animated:false})); }, [layout,selected,section]);
  const [hiddenList, setHiddenList] = useState<"channels" | "chat">();
  const c = (en: string, es: string) => i18n.language.startsWith("es") ? es : en;
  const isChat = section === "chat";
  const listVisible = layout === "portrait" || !fullscreen || hiddenList !== section;
  const toggleLabel = isChat
    ? listVisible ? c("Hide chat list", "Ocultar lista de chats") : c("Show chat list", "Mostrar lista de chats")
    : listVisible ? c("Hide channel list", "Ocultar lista de canales") : c("Show channel list", "Mostrar lista de canales");
  const title = isChat ? "Chats" : c("Channels", "Canales");
  const rows = channels.data?.filter(row => isDirectChat(row) === isChat) ?? [];
  const active = rows.find(row => row.id === selected);
  const query = search.trim().toLowerCase();
  const matches = rows.filter(row => (row.name ?? row.title ?? "").toLowerCase().includes(query));
  const portraitConversation = layout === "portrait" && Boolean(selected);
  const split = layout === "landscape";
  const backLabel = isChat ? c("Back to chats", "Volver a chats") : c("Back to channels", "Volver a canales");
  const back = () => onSelect();
  let status: string | undefined;
  if (channels.isPending) status = c("Loading conversations…", "Cargando conversaciones…");
  else if (channels.isError && !channels.data) status = c("Could not load conversations.", "No se pudieron cargar las conversaciones.");
  else if (!matches.length) status = query ? c("No matching conversations.", "No hay coincidencias.")
    : isChat ? c("No chats yet.", "Aún no hay chats.") : c("No channels yet.", "Aún no hay canales.");

  const list = <>
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
      <WorkHubIcon name={isChat ? "message-square" : "hash"} color={primary} />
      <Text accessibilityRole="header" style={{ flex: 1, color: "#ececec", fontFamily: "Inter_700Bold", fontSize: 17, lineHeight: 22, fontWeight: "700" }}>{title}</Text>
      <StartConversationButton kind={isChat ? "chat" : "channel"} onCreated={onSelect} />
      {fullscreen && layout !== "portrait" && <Pressable accessibilityRole="button" accessibilityLabel={toggleLabel} accessibilityState={{ expanded: listVisible }} onPress={() => setHiddenList(listVisible ? section : undefined)}>
        {({ hovered }: { pressed: boolean; hovered?: boolean }) => <Text style={{ color: hovered ? primary : "#ececec" }}>{toggleLabel}</Text>}
      </Pressable>}
    </View>
    {listVisible && <>
      
      {matches.map(row => <WorkspaceRow key={row.id} icon={isChat ? "message-square" : "hash"} label={row.name || row.title || title}
        detail={row.lastMessageBody || undefined} value={row.unreadCount ? String(row.unreadCount) : undefined} onPress={() => onSelect(row.id)} />)}
    </>}
  </>;
  const phoneList = <ScrollView ref={listScroll} keyboardShouldPersistTaps="handled" scrollEventThrottle={16} onScroll={event => {listOffsets.current[section]=event.nativeEvent.contentOffset.y;}} style={{maxHeight:Math.max(180,height-280)}} contentContainerStyle={{gap:12}}>{list}</ScrollView>;
  const conversation = active && <WorkHubConversation channel={active} backLabel={portraitConversation ? backLabel : undefined} onClose={back} />;

  return <View testID={`communications-${isChat ? "chats" : "channels"}-panel`}
    style={{ gap: 12, padding: 8, paddingBottom: 16, borderTopWidth: portraitConversation ? 0 : 1, borderTopColor: "#3a3a3a" }}>
    {portraitConversation ? conversation ?? <Pressable accessibilityRole="button" accessibilityLabel={backLabel} onPress={back}>
      <Text style={{ color: primary }}>{backLabel}</Text>
    </Pressable> : split ? <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 16 }}>
      <View style={{ flexBasis: listVisible ? "30%" : "auto", minWidth: 0, gap: 12 }}>{list}</View>
      {conversation && <View style={{ flex: 1, minWidth: 0 }}>{conversation}</View>}
    </View> : active ? <>
      <Text accessibilityRole="header" style={{ color: "#ececec", fontSize: 17, fontWeight: "700" }}>{title}</Text>
      {conversation}
    </> : layout === "portrait" ? phoneList : list}
  </View>;
}
