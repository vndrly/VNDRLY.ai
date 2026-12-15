import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import DismissibleModal from "@/components/DismissibleModal";
import AskVConversation from "@/components/AskVConversation";
import AskVPttButton from "@/components/AskVPttButton";
import AskVNavLogo from "@/components/AskVNavLogo";
import { useAskVVoiceSession } from "@/hooks/use-askv-voice-session";
import { useColors } from "@/hooks/useColors";
import WorkHubIcon from "./WorkHubIcon";
import { gateDashboardCardTitle } from "@/components/gate/gate-dashboard-density";

/** Same fullscreen launcher, actions and separated PTT as the web card headers. */
export default function FullscreenAssistant({ title, children }: React.PropsWithChildren<{ title?: string }>) {
  const [open, setOpen] = useState(false), voice = useAskVVoiceSession(), { primary } = useColors();
  useEffect(() => { if (voice.recording) setOpen(true); }, [voice.recording]);
  return <><View accessibilityLabel={title ? "Communications fullscreen header" : "Calendar actions"} style={{ flexDirection: "row", alignItems: "center", gap: 8, ...(title ? { height: 64, paddingBottom: 8 } : {}) }}>
    {title && <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }}><WorkHubIcon name="radio" color={primary} /><Text accessibilityRole="header" style={gateDashboardCardTitle}>{title}</Text></View>}
    <Pressable accessibilityRole="button" accessibilityLabel={title ? "Open Ask V" : "Open calendar Ask V"} accessibilityState={{ expanded: open }} onPress={() => setOpen(value => !value)} style={{ width: 44, height: 32, alignItems: "center", justifyContent: "center" }}><AskVNavLogo size={40} active={voice.recording} /></Pressable>
    {children}
    <View style={{ marginLeft: 16 }}><AskVPttButton scale={1.4} onOpen={() => setOpen(true)} /></View>
  </View>
    <DismissibleModal visible={open} transparent dismissLabel="close" contentHasCloseControl onRequestClose={() => setOpen(false)}><View style={{ flex: 1, justifyContent: "center", padding: 12, backgroundColor: "#0008" }}><View style={{ flex: 1, maxHeight: "92%", backgroundColor: "#242426", borderRadius: 16, overflow: "hidden" }}><AskVConversation embedded onClose={() => setOpen(false)} /></View></View></DismissibleModal>
  </>;
}
