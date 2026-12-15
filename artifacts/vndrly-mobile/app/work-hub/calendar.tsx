import React from "react";
import { Redirect, useLocalSearchParams } from "expo-router";

export default function CalendarPage() {
  const params = useLocalSearchParams();
  return <Redirect href={{ pathname: "/work-hub", params }} />;
}
