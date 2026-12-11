import {thinDarkScrollbar} from "@/lib/scrollbar";
import React from "react";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { pageSideInset } from "@/lib/screen-insets";
import { Image, ScrollView } from "react-native";
import InPageHeader from "@/components/InPageHeader";
import HomeCertificates from "@/components/work-hub/HomeCertificates";
import LibraryWorkspace from "@/components/work-hub/library/LibraryWorkspace";
import { useAuth } from "@/hooks/use-auth";

export default function Page() {
  const [resumeRefreshKey,setResumeRefreshKey]=React.useState(0);
  useFocusEffect(React.useCallback(()=>{setResumeRefreshKey(value=>value+1);},[]));
  const { tab } = useLocalSearchParams<{tab?: string}>();
  const { user, activeMembershipId, activeMembership } = useAuth();
  if (!user) return null;
  const canManage = user.role === "admin" || activeMembership?.role === "admin";
  return <ScrollView testID="native-work-hub-library" indicatorStyle="black" style={[{ flex: 1, minHeight: 0 },thinDarkScrollbar]} contentContainerStyle={{padding:16,paddingHorizontal:pageSideInset(16),gap:16}} keyboardShouldPersistTaps="handled">
    <InPageHeader title="VNDRLY/U" titleVisual={<Image accessibilityLabel="VNDRLY/U" source={require("@/assets/images/vndrly-u-wordmark.png")} resizeMode="contain" style={{ width: 220, height: 32, flexShrink: 1 }} />} />
    <HomeCertificates />
    <LibraryWorkspace pageScroll key={`${user.id}:${activeMembershipId}`} canManage={canManage} quiet selectedTab={tab} signedInName={user.displayName ?? ""} resumeRefreshKey={resumeRefreshKey} />
  </ScrollView>;
}
