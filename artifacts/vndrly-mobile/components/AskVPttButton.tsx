import { openAskVWindow } from "@/components/gate/askv-window";
import React from "react";
import { router } from "expo-router";
import { Image, Pressable, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
const sphereMask = require("@/assets/buttons/askv-voice-sphere-mask.png");
const waveform = "M 1,7 V 11 M 5,3 V 15 M 9,6 V 12 M 13,1 V 17 M 17,4 V 14 M 21,7 V 11";
import AskVNavLogo from "@/components/AskVNavLogo";
import { useAskVVoiceSession } from "@/hooks/use-askv-voice-session";
import { useBrand } from "@/hooks/use-brand";

/** Every surface operates the same capture and conversation. */
export default function AskVPttButton({ logo = false, layout = "adjacent", testID = "askv-ptt", scale = 1, onOpen }: { logo?: boolean; layout?: "adjacent" | "spread"; testID?: string; scale?: number; onOpen?:()=>void }) {
  const voice = useAskVVoiceSession(), brand = useBrand();
  const disabled = voice.finishingUtterance || voice.state === "connecting" || voice.state === "thinking";
  const label = voice.recording ? "Stop and send to V" : "Tap to speak to V";
  const press = () => { openAskVWindow(); onOpen?.(); void voice.toggleRecording(); };
  const button = <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label}
    accessibilityHint="Tap to start. Tap again to stop and send." accessibilityState={{ selected: voice.recording, disabled }}
    disabled={disabled} onPress={press}
    style={{ width: 48 * scale, height: 48 * scale, alignItems: "center", justifyContent: "center" }}>
    {({ pressed }) => <View style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center", transform: scale === 1 ? undefined : [{ scale }] }}>
      <View testID="askv-voice-sphere" pointerEvents="none" style={{ position: "absolute", top: 4, left: 4, width: 40, height: 40, opacity: disabled ? 0.5 : pressed ? 0.75 : 1 }}>
        <Image source={sphereMask} resizeMode="contain" style={{ width: 40, height: 40, tintColor: brand.primary }} />
        <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, width: 40, height: 40, borderRadius: 20, overflow: "hidden" }}>
          <View style={{ width: 40, height: 20, backgroundColor: "rgba(255,255,255,0.5)" }} />
        </View>
      </View>
      {voice.recording && <Svg testID="askv-voice-ring" pointerEvents="none" width={48} height={48} viewBox="0 0 48 48" style={{ position: "absolute", top: 0, left: 0 }}><Circle cx={24} cy={24} r={23} fill="none" stroke={brand.primary} strokeWidth={1} /></Svg>}
      <Svg testID="askv-voice-waveform" pointerEvents="none" width={22} height={18} viewBox="0 0 22 18" style={{ position: "absolute", left: 13, top: 15, zIndex: 1 }}><Path d={waveform} stroke="white" fill="none" strokeWidth={1.8} strokeLinecap="round" /></Svg>
    </View>}
  </Pressable>;
  return logo ? <View testID="askv-ptt-row" style={{ flexDirection: "row", alignItems: "center", ...(layout === "spread" ? { justifyContent: "space-between", alignSelf: "stretch" as const, width: "100%" as const } : {}) }}><Pressable accessibilityRole="button" accessibilityLabel="Open Ask V" onPress={() => { openAskVWindow(); if(onOpen)onOpen();else router.push("/(tabs)/askv" as never); }} style={{ minWidth: 44, minHeight: 44, justifyContent: "center", alignItems: "center" }}><AskVNavLogo active={voice.recording} size={40} /></Pressable>{button}</View> : button;
}
