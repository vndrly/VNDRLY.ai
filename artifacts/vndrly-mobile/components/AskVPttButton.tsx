import React from "react";
import { Pressable, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import AskVNavLogo from "@/components/AskVNavLogo";
import { useAskVVoiceSession } from "@/hooks/use-askv-voice-session";
import { useBrand } from "@/hooks/use-brand";

/** Every surface operates the same capture and conversation. */
export default function AskVPttButton({ logo = false, testID = "askv-ptt" }: { logo?: boolean; testID?: string }) {
  const voice = useAskVVoiceSession(), brand = useBrand();
  const disabled = voice.finishingUtterance || voice.state === "connecting" || voice.state === "thinking";
  const label = voice.recording ? "Stop and send to V" : "Tap to speak to V";
  const press = () => { void voice.toggleRecording(); };
  const button = <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label}
    accessibilityHint="Tap to start. Tap again to stop and send." accessibilityState={{ selected: voice.recording, disabled }}
    disabled={disabled} onPress={press} style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 4 }}>
    <Feather name={voice.recording ? "square" : "mic"} size={20} color={brand.primary} />
    <Text style={{ color: brand.primary, fontSize: 12 }}>PTT</Text>
  </Pressable>;
  return logo ? <View style={{ flexDirection: "row", alignItems: "center" }}><Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={press} style={{ minWidth: 44, minHeight: 44, justifyContent: "center", alignItems: "center" }}><AskVNavLogo active={voice.recording} size={40} /></Pressable>{button}</View> : button;
}
