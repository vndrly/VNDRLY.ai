import React from "react";
import { useLocalSearchParams } from "expo-router";
import GateWebPage from "@/components/GateWebPage";
export default function BillingPayrollRoute() {
  const {section} = useLocalSearchParams<{section?:string}>();
  return <GateWebPage path={section === "payroll" ? "/admin/payroll" : "/admin/billing"} />;
}
