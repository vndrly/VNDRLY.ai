import React from "react";
import { pageSideInset } from "@/lib/screen-insets";
import { View } from "react-native";
import InPageHeader from "@/components/InPageHeader";
import LibraryWorkspace from "@/components/work-hub/library/LibraryWorkspace";
import { useAuth } from "@/hooks/use-auth";

export default function Page() {
  const { user, activeMembershipId, activeMembership } = useAuth();
  if (!user) return null;
  const canManage = user.role === "admin" || activeMembership?.role === "admin";
  return <View testID="native-work-hub-library" style={{ flex: 1, minHeight: 0, padding: 16, paddingHorizontal: pageSideInset(16), gap: 16 }}>
    <InPageHeader title="VNDRLY/U" />
    <LibraryWorkspace key={`${user.id}:${activeMembershipId}`} canManage={canManage} quiet />
  </View>;
}
