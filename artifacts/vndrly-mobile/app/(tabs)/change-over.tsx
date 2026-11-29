import React from "react";
import { useLocalSearchParams } from "expo-router";
import GateChangeOver from "@/components/GateChangeOver";
import GateDashboardNative from "@/components/gate/GateDashboardNative";

export default function GateDashboard() {
  const { purpose, gateMode } = useLocalSearchParams<{ purpose?: string; gateMode?: string }>();
  if (purpose === "assume" || gateMode === "1") return <GateChangeOver />;
  return <GateDashboardNative />;
}
