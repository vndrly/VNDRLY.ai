import React, { useMemo } from "react";
import { PanResponder, View, type ViewProps } from "react-native";
import { useAskVVoiceSession } from "@/hooks/use-askv-voice-session";
import { router, usePathname } from "expo-router";
import { closeAskVWindow, openAskVWindow } from "./askv-window";

/** Swipe down on the header to engage; swipe up to disengage the shared session. */
export default function AskVSwipeHeader({onClose,...props}: ViewProps & {onClose?:()=>void}) {
  const voice = useAskVVoiceSession();
  const path=usePathname();
  const gesture = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, state) => Math.abs(state.dy) > 24 && Math.abs(state.dy) > Math.abs(state.dx) * 1.5,
    onPanResponderRelease: (_, state) => {
      if (Math.abs(state.dy) < 36 || Math.abs(state.dy) <= Math.abs(state.dx) * 1.5) return;
      if (state.dy < 0) {
        voice.setMuted(true);
        closeAskVWindow();
        if (onClose) onClose(); else if (path.endsWith("/askv")) router.back();
        return;
      }
      voice.setMuted(false);
      openAskVWindow();
      void voice.startConversation(undefined, undefined, { gateFocus: true });
    },
  }), [voice.setMuted, voice.startConversation, path, onClose]);
  return <View {...props} {...gesture.panHandlers} testID="askv-swipe-header" />;
}
