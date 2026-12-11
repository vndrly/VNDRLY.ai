import { pageBack } from "@/lib/page-back";
import React, { useContext } from "react";
import { GateInsetsContext } from "@/components/gate/GateInsetsContext";
import { Text, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import SphereBackButton from "@/components/SphereBackButton";
import { useColors } from "@/hooks/useColors";
import { screenTopPadding, pageSideInset } from "@/lib/screen-insets";
import { iosPageLayout } from "@/lib/ios-page-layout";
import { SCREEN_TITLE_TEXT } from "@/lib/pill-doctrine";

type Props = {
  title: string;
  titleVisual?: React.ReactNode;
  titleTestID?: string;
  /** Optional right-side slot — e.g. FreshnessPill + refresh icon. */
  right?: React.ReactNode;
  /** Return from an inline editor before leaving its page. */
  onBack?: () => void;
  /** Hide the back affordance entirely (use on tab roots). */
  hideBack?: boolean;
  /** Parent already applied status-bar inset — skip safe-area top padding. */
  suppressTopInset?: boolean;
  style?: ViewStyle;
  testID?: string;
};

/**
 * In-page header used as a replacement for the native Stack header.
 *
 * Drops the back arrow + title + right-side controls **inside** the
 * scrolling content so they sit just above the page body (e.g. above the
 * tracking number on the ticket detail screen) instead of being clipped
 * by the device status bar / notch.
 *
 * The companion screens must set `Stack.Screen options={{ headerShown: false }}`
 * so the native header doesn't double up.
 */
export default function InPageHeader({
  title,
  titleVisual,
  titleTestID,
  right,
  onBack,
  hideBack,
  suppressTopInset,
  style,
  testID,
}: Props) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const shellHandlesInsets = useContext(GateInsetsContext);

  const handleBack = () => {
    if (onBack) {
      onBack();
      return;
    }
    pageBack();
  };

  return (
    <View
      style={[
        {
          paddingTop: suppressTopInset ? 0 : screenTopPadding(shellHandlesInsets ? 0 : insets.top),
          paddingBottom: 8,
          paddingHorizontal: pageSideInset(12),
          backgroundColor: "transparent",
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
        },
        style,
      ]}
      testID={testID ?? "in-page-header"}
    >
      {hideBack ? (
        <View style={{ width: 40 }} />
      ) : (
        <SphereBackButton
          size={40}
          onPress={handleBack}
          style={iosPageLayout ? { alignSelf: "flex-start" } : undefined}
          testID="in-page-header-back"
        />
      )}
      {titleVisual ?? (
      <Text
        numberOfLines={1}
        style={{
          flex: 1,
          color: colors.foreground,
          fontSize: 17,
          fontFamily: "Inter_600SemiBold",
          ...SCREEN_TITLE_TEXT,
        }}
        testID={titleTestID ?? "in-page-header-title"}
      >
        {title}
      </Text>
      )}
      {right ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {right}
        </View>
      ) : null}
    </View>
  );
}
