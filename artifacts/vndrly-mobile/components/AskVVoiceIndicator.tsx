import AskVPttButton from "@/components/AskVPttButton";
import React from "react";
import { View } from "react-native";
import { usePathname } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useGateHeaderActions } from "@/components/gate/GateHeaderActions";
import { iosPageLayout } from "@/lib/ios-page-layout";


/** Root-mounted so microphone capture always has a visible state and stop control. */
export default function AskVVoiceIndicator({ inline = false }: { inline?: boolean }) {
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const appHeader = useGateHeaderActions();
  if (
    (iosPageLayout && !!appHeader) ||
    (!inline && (pathname.endsWith("/askv") || pathname === "/" || pathname === "/company-operations" || pathname === "/fleet" || pathname.startsWith("/fleet/") || pathname.startsWith("/fleet-"))) ||
    (!inline && (pathname.endsWith("/new-ticket") || pathname.endsWith("/flagged") || pathname.endsWith("/crew-map") || pathname.endsWith("/crews") || pathname.endsWith("/change-over") || pathname.endsWith("/shift-notes") || pathname.endsWith("/gate") || pathname.endsWith("/gate-history") || pathname.endsWith("/gate-map") || pathname.endsWith("/notifications") || pathname.endsWith("/gate-notifications") || pathname.endsWith("/notification-preferences") || pathname.endsWith("/gate-notification-preferences") || pathname.endsWith("/profile") || pathname.endsWith("/edit-profile") || pathname.endsWith("/compliance") || pathname === "/work-hub" || pathname.startsWith("/work-hub/")))
  ) return null;
  return (
    <View
      pointerEvents="box-none"
      style={inline
        ? { alignItems: "flex-end", flexShrink: 1, maxWidth: 260, minWidth: 0 }
        : { alignItems: "flex-end", paddingHorizontal: 12, paddingTop: insets.top, paddingBottom: 8, flexShrink: 0 }}
      testID={inline ? "askv-inline-status" : "askv-global-status"}
    >
      <AskVPttButton logo testID="askv-global-mute" />
    </View>
  );
}
