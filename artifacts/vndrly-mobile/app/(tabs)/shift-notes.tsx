import React from "react";
import { useLocalSearchParams } from "expo-router";
import GateWebPage from "@/components/GateWebPage";
import GateShiftNotesScreen from "@/components/gate/GateShiftNotesScreen";

export default function ShiftNotesRoute() {
  const { handoffId } = useLocalSearchParams<{ handoffId?: string }>();
  return handoffId ? <GateWebPage path="/gate/shift-notes" /> : <GateShiftNotesScreen />;
}
