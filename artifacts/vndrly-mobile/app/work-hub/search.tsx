import React from "react";
import { ScrollView } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import InPageHeader from "@/components/InPageHeader";
import { WorkHubSearch, type WorkHubSearchDestination } from "@/components/work-hub/WorkHubSearch";
import { useAuth } from "@/hooks/use-auth";

function openResult(destination: WorkHubSearchDestination) {
  if (destination.module === "search-item" && destination.section && destination.itemId) {
    router.push(`/work-hub/search-item/${encodeURIComponent(destination.section)}/${encodeURIComponent(destination.itemId)}` as never);
  } else if (destination.module === "meeting" && destination.occurrenceId) {
    router.push(`/work-hub/meeting/${encodeURIComponent(destination.occurrenceId)}` as never);
  } else if (destination.module === "files-notes" && destination.assetId) {
    router.push(`/work-hub/files-notes?section=inventory&assetId=${encodeURIComponent(destination.assetId)}` as never);
  }
}

export default function SearchPage() {
  const { user, activeMembershipId } = useAuth();
  const { q } = useLocalSearchParams<{ q?: string | string[] }>();
  const query = Array.isArray(q) ? q[0] : q;
  if (!user) return null;
  return <ScrollView testID="native-work-hub-search" style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 20 }}>
    <InPageHeader title="Search" />
    <WorkHubSearch key={`${user.id}:${activeMembershipId}:${query ?? ""}`} onOpen={openResult} quiet initialFilters={query ? { query } : undefined} autoSearch={Boolean(query)} />
  </ScrollView>;
}
