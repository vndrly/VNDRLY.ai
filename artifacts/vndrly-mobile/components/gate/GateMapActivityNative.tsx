import { GateSurfaceNotices } from "./GateFormNotice";
import { gateDashboardCardTitle, gateDashboardTitleIcon } from "./gate-dashboard-density";
import React, { useContext, useState } from "react";
import { Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import type { ChangeOverSnapshot } from "@workspace/gate-booth";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import { useColors } from "@/hooks/useColors";
import { useAskVSection } from "@/lib/askv-page-surface";
import GateDashboardActivityCard from "./GateDashboardActivityCard";

type AppMetric = "onSiteVisitorRecords" | "onSiteEmployeeRecords";
type RecordRow = ChangeOverSnapshot["outstanding"][number] & { checkOut?: string | null };
const appRows: { key: AppMetric; icon: React.ComponentProps<typeof Feather>["name"]; recordType: string }[] = [
  { key: "onSiteVisitorRecords", icon: "users", recordType: "visitors_on_site" },
  { key: "onSiteEmployeeRecords", icon: "user-check", recordType: "employees_on_site" },
];

type ActivityProps = React.ComponentProps<typeof GateDashboardActivityCard>;

export default function GateMapActivityNative({ status, statusTone, snapshot, historyBaseHref, recordHistoryHrefs, showAllLogLink, onExpandedChange, leading, contentOnly = false }: {
  status: string;
  statusTone: "normal" | "error";
  snapshot: ActivityProps["snapshot"];
  historyBaseHref: string;
  recordHistoryHrefs: NonNullable<ActivityProps["recordHistoryHrefs"]>;
  showAllLogLink: boolean;
  onExpandedChange: ActivityProps["onExpandedChange"];
  leading?: React.ReactNode;
  contentOnly?: boolean;
}) {
  const showNotices=useContext(GateSurfaceNotices);
  const visibleStatus=showNotices ? status : "";
  const { i18n } = useTranslation();
  const { primary } = useColors();
  const es = i18n.language?.startsWith("es");
  const c = (en: string, spanish: string) => es ? spanish : en;
  const [openApp, setOpenApp] = useState<AppMetric | null>(null);
  const records = new Map<string, RecordRow>([...(snapshot?.records ?? []), ...(snapshot?.outstanding ?? [])].map(row => [row.id, row]));
  const appLabel = (key: AppMetric) => key === "onSiteVisitorRecords" ? c("(App) Visitors on site", "(App) Visitantes en el sitio") : c("(App) Employees on site", "(App) Empleados en el sitio");
  const openLog = (recordType: string, record?: RecordRow) => {
    const params = new URLSearchParams((record && recordHistoryHrefs[record.id] || historyBaseHref).split("?")[1] ?? "");
    if (record?.siteId) params.set("siteId", String(record.siteId));
    if (record && !recordHistoryHrefs[record.id]) params.delete("stationId");
    params.set("recordType", recordType);
    if (record) {
      params.set("recordId", record.id.replace(/^checkin:/, "employee:"));
      params.set("view", "record");
    }
    router.push(`/gate-history?${params}` as never);
  };
  useAskVSection(() => visibleStatus ? { id: "gate-activity-status", title: es ? "Actividad del acceso" : "Gate activity", lines: [visibleStatus] } : null);
  const statusText = visibleStatus ? <Text accessibilityRole={statusTone === "error" ? "alert" : "text"} style={{ color: statusTone === "error" ? "#f87171" : "#b3b3b3", fontSize: 12, marginBottom: 5 }}>{visibleStatus}</Text> : null;
  return <View accessibilityLabel={es ? "Actividad del acceso" : "Gate activity"} style={{ backgroundColor: "#242426", borderColor: primary, borderWidth: contentOnly ? 0 : 2, borderRadius: contentOnly ? 0 : 14, padding: 8 }}>
    {!contentOnly && <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 33, paddingBottom: 8 }}><Feather name="eye" size={20} color={primary} style={gateDashboardTitleIcon} /><Text accessibilityRole="header" style={gateDashboardCardTitle}>{es ? "Actividad del acceso" : "Site Activity"}</Text></View>}
    {statusText}
    {leading}
    {appRows.map(({ key, icon, recordType }) => {
      const open = openApp === key;
      const value = snapshot?.metrics[key];
      const ids = snapshot?.metricRecordIds?.[key];
      const matching: RecordRow[] = ids ? ids.map(id => records.get(id)).filter((record): record is RecordRow => Boolean(record))
        : (snapshot?.outstanding ?? []).filter(record => key === "onSiteVisitorRecords" ? record.kind === "visitor" : record.kind === "employee");
      return <View key={key}>
        <Pressable accessibilityRole="button" accessibilityLabel={appLabel(key)} accessibilityState={{ expanded: open }} onPress={() => setOpenApp(open ? null : key)} style={{ height: 32, borderTopWidth: 1, borderTopColor: "#3a3a3a", flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Feather name={icon} size={20} color={primary} />
          <Text style={{ color: "#ececec", fontSize: 14, fontWeight: "600", flex: 1 }}>{appLabel(key)}</Text>
          <Text style={{ color: "#b3b3b3", fontSize: 12, width:28, textAlign:"right" }}>{value ?? ""}</Text>
          <Feather name={open ? "chevron-down" : "chevron-right"} size={16} color="#aaa" />
        </Pressable>
        {open && <View style={{ paddingLeft: 30, paddingBottom: 12 }}>
          {matching.map(record => {
            const departed = record.checkOut && Date.parse(record.checkOut) <= Date.parse(snapshot?.generatedAt ?? "");
            const pending = snapshot?.metricRecordIds?.pendingAdmission?.includes(record.id);
            const statusLabel = pending ? c("Awaiting Admission", "Esperando admisión") : departed ? c("Departed", "Salió") : c("On Site", "En el sitio");
            const company = record.company?.replace(/\s*\(fictional\)/gi, "").trim();
            const plate = record.plate?.trim().replace(/\s*[:•·]\s*/, ".");
            const description = [[company, plate].filter(Boolean).join(" "), statusLabel].filter(Boolean).join(" · ");
            return <Pressable key={record.id} accessibilityRole="link" onPress={() => openLog(recordType, record)} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#3a3a3a" }}>
              <Text style={{ color: "#ececec", fontSize: 13, fontWeight: "700" }}>{record.name || record.id}</Text>
              <Text style={{ color: "#b3b3b3", fontSize: 11 }}>{description}</Text>
            </Pressable>;
          })}
          {showAllLogLink && <Pressable accessibilityRole="link" onPress={() => openLog(recordType)} style={{ paddingVertical: 8 }}><Text style={{ color: primary, fontSize: 13, fontWeight: "600" }}>{c("Open Gate Log", "Abrir registro de acceso")} ›</Text></Pressable>}
        </View>}
      </View>;
    })}
    <GateDashboardActivityCard hideUnavailable contentOnly snapshot={snapshot} historyBaseHref={historyBaseHref} recordHistoryHrefs={recordHistoryHrefs} showAllLogLink={showAllLogLink} showSubtitle={false} onExpandedChange={onExpandedChange} />
  </View>;
}
