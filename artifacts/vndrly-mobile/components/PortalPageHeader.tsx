import { pageBack } from "@/lib/page-back";
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";

import AskVVoiceIndicator from "@/components/AskVVoiceIndicator";
import BrandTitleRow from "@/components/BrandTitleRow";
import SphereBackButton from "@/components/SphereBackButton";
import { useColors } from "@/hooks/useColors";
import { iosPageLayout } from "@/lib/ios-page-layout";
import { SCREEN_TOP_GAP, pageSideInset } from "@/lib/screen-insets";

type Props = {
  title: string;
  testIdPrefix: string;
  notificationHref?: string;
  beforeTitle?: React.ReactNode;
  afterTitle?: React.ReactNode;
  icon?: React.ComponentProps<typeof Feather>["name"];
};

/** Approved iOS portal header: company identity, then true Back + page title + Ask V. */
export default function PortalPageHeader({
  title,
  testIdPrefix,
  notificationHref,
  beforeTitle,
  afterTitle,
  icon,
}: Props) {
  const colors = useColors();

  return (
    <View style={[styles.standardHeader, iosPageLayout && { paddingTop: SCREEN_TOP_GAP, gap: 8, marginBottom: 8 }]} testID={`${testIdPrefix}-standard-header`}>
      {!iosPageLayout && <BrandTitleRow
        subtitle="iOS Portal"
        notificationHref={notificationHref}
        logoTestId={`${testIdPrefix}-company-logo`}
        platformLogoTestId={`${testIdPrefix}-vndrly-logo`}
      />}
      {beforeTitle}
      <View style={styles.pageTitleRow}>
        <View style={[styles.pageTitleStart, iosPageLayout && { alignSelf: "flex-start" }]}>
          <SphereBackButton
            onPress={() => pageBack()}
            size={40}
            testID={`${testIdPrefix}-page-back`}
          />
          {icon && <Feather name={icon} size={20} color={colors.primary} />}
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={[styles.pageTitle, { color: colors.foreground }]}
          >
            {title}
          </Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {iosPageLayout && <BrandTitleRow notificationHref={notificationHref} logoTestId={`${testIdPrefix}-company-logo`} platformLogoTestId={`${testIdPrefix}-vndrly-logo`} />}
          <AskVVoiceIndicator inline />
        </View>
      </View>
      {afterTitle}
    </View>
  );
}

const styles = StyleSheet.create({
  standardHeader: {
    gap: 14,
    marginBottom: 14,
    paddingHorizontal: pageSideInset(20),
    paddingTop: 20,
  },
  pageTitleRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    justifyContent: "space-between",
  },
  pageTitleStart: {
    alignItems: "center",
    flex: 1,
    flexDirection: "row",
    gap: 10,
    minWidth: 0,
  },
  pageTitle: {
    flexShrink: 1,
    fontFamily: "Inter_700Bold",
    fontSize: 20,
  },
});
