import React from "react";
import { useLocalSearchParams } from "expo-router";
import GateEmployeeEditor from "@/components/gate/GateEmployeeEditor";
import { GatePage } from "@/components/gate/GateChrome";
import { useAuth } from "@/hooks/use-auth";
import { AskVSurfaceProvider } from "@/lib/askv-page-surface";
import { Text } from "react-native";
export default function StaffPersonPage() {
  const { user, activeMembershipId, availableMemberships } = useAuth();
  const { id = "new" } = useLocalSearchParams<{ id?: string }>();
  const allowed = !!user?.vendorId && user.role === "vendor" && availableMemberships.some(m => m.id === activeMembershipId && m.orgId === user.vendorId && m.orgType === "vendor" && m.role === "admin");
  return <GatePage title="Staff profile" back>{allowed ? <AskVSurfaceProvider key={[user.id, activeMembershipId, id].join(":")} path="/staff-person" controlPaths={["/staff-person"]} title="Staff profile"><GateEmployeeEditor id={id} generalStaff /></AskVSurfaceProvider> : <Text>Current company administrator access is required.</Text>}</GatePage>;
}
