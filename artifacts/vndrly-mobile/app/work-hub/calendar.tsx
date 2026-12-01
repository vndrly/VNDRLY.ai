import React from "react";
import GateWebPage from "@/components/GateWebPage";
import NativeCalendarPage from "@/components/work-hub/NativeCalendarPage";
import { iosPageLayout } from "@/lib/ios-page-layout";

export default function CalendarPage() {
  return iosPageLayout ? <NativeCalendarPage /> : <GateWebPage path="/work-hub/calendar" />;
}
