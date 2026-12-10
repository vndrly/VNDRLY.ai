import React from "react";
import { Image, Pressable, View } from "react-native";
import Svg, { Circle, ClipPath, Defs, Path, Rect } from "react-native-svg";
const sphereMask = require("@/assets/buttons/askv-voice-sphere-mask.png");
const waveform = "M 1,7 V 11 M 5,3 V 15 M 9,6 V 12 M 13,1 V 17 M 17,4 V 14 M 21,7 V 11";
import AskVNavLogo from "@/components/AskVNavLogo";
import { useAskVVoiceSession } from "@/hooks/use-askv-voice-session";
import { useBrand } from "@/hooks/use-brand";

/** Every surface operates the same capture and conversation. */
export default function AskVPttButton({ logo = false, layout = "adjacent", testID = "askv-ptt" }: { logo?: boolean; layout?: "adjacent" | "spread"; testID?: string }) {
  const voice = useAskVVoiceSession(), brand = useBrand();
  // Recording must remain stoppable after VAD enters thinking.
  const disabled = !voice.recording && (voice.finishingUtterance || voice.state === "connecting" || voice.state === "thinking");
  const label = voice.recording ? "Stop and send to V" : "Tap to speak to V";
  const press = () => { void voice.toggleRecording(); };
  const button = <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label}
    accessibilityHint="Tap to start. Tap again to stop and send." accessibilityState={{ selected: voice.recording, disabled }}
    disabled={disabled} onPress={press} style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
    {({ pressed }) => <>
      <View testID="askv-voice-sphere" pointerEvents="none" style={{ position: "absolute", top: 4, left: 4, width: 40, height: 40, opacity: disabled ? 0.5 : pressed ? 0.75 : 1 }}>
        <Image source={sphereMask} resizeMode="contain" style={{ width: 40, height: 40, tintColor: brand.primary }} />
        <Svg width={40} height={40} viewBox="0 0 40 40" style={{ position: "absolute", top: 0, left: 0 }}>
          <Defs><ClipPath id="askv-sphere-gloss"><Circle cx={20} cy={20} r={20} /></ClipPath></Defs>
          <Rect x={0} y={0} width={40} height={20} fill="white" fillOpacity={0.5} clipPath="url(#askv-sphere-gloss)" />
        </Svg>
      </View>
      {voice.recording && <Svg testID="askv-voice-ring" pointerEvents="none" width={48} height={48} viewBox="0 0 48 48" style={{ position: "absolute", top: 0, left: 0 }}><Circle cx={24} cy={24} r={23} fill="none" stroke={brand.primary} strokeWidth={2} /></Svg>}
      <Svg testID="askv-voice-waveform" pointerEvents="none" width={22} height={18} viewBox="0 0 22 18" style={{ position: "absolute", left: 13, top: 15, zIndex: 1 }}><Path d={waveform} stroke="white" fill="none" strokeWidth={1.8} strokeLinecap="round" /></Svg>
    </>}
  </Pressable>;
  return logo ? <View testID="askv-ptt-row" style={{ flexDirection: "row", alignItems: "center", ...(layout === "spread" ? { justifyContent: "space-between", alignSelf: "stretch" as const, width: "100%" as const } : {}) }}><Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={press} style={{ minWidth: 44, minHeight: 44, justifyContent: "center", alignItems: "center" }}><AskVNavLogo active={voice.recording} size={40} /></Pressable>{button}</View> : button;
}
