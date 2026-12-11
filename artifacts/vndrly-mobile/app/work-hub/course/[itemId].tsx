import React from "react";
import { useLocalSearchParams } from "expo-router";
import GateWebPage from "@/components/GateWebPage";

export default function Page() {
  const { itemId, resume } = useLocalSearchParams<{ itemId: string; resume?: string }>();
  return <GateWebPage path={`/work-hub/course/${encodeURIComponent(itemId ?? "")}${resume==='1'?'?resume=1':''}`} />;
}
