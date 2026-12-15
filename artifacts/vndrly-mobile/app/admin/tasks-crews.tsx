import React from "react";
import { Text, View } from "react-native";
import { useAuth } from "@/hooks/use-auth";
import NativeWorkHubModule from "@/components/work-hub/NativeWorkHubModule";

export default function TasksCrewsPage() {
  const { user } = useAuth();
  if (!user) return null;
  const member = user.availableMemberships?.find(row => row.id === user.activeMembershipId);
  const allowed = !user.managedSubcontractor && (user.role === "admin" || member?.role === "admin" || ["office", "both"].includes(user.vendorRole ?? ""));
  return allowed ? <NativeWorkHubModule module="managed-crews" /> : <View><Text>Company administration access required.</Text></View>;
}
