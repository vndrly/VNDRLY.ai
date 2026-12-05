import React, { useState } from "react";
import { Animated, ScrollView, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import type { ChangeOverSnapshot } from "@workspace/gate-booth";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import { WorkspacePanel } from "@/components/work-hub/WorkspacePanel";
import { useColors } from "@/hooks/useColors";
import { useAskVSection } from "@/lib/askv-page-surface";
import { useGateDashboardRow } from "./gate-dashboard-density";
import { useRowPulse } from "./gate-dashboard-row-pulse";

type Metric = "checkIns" | "checkOuts" | "pendingAdmission" | "exceptions";
type RecordRow = ChangeOverSnapshot["outstanding"][number] & { checkOut?: string | null };
type Icon = React.ComponentProps<typeof Feather>["name"];

const rows: { key: Metric; icon: Icon; recordType: string }[] = [
  { key: "checkIns", icon: "log-in", recordType: "check_ins" },
  { key: "checkOuts", icon: "log-out", recordType: "check_outs" },
  { key: "pendingAdmission", icon: "clock", recordType: "pending" },
  { key: "exceptions", icon: "alert-triangle", recordType: "needs_review" },
];

function Summary({ icon, label, value, open, onPress, pulseKey }: { icon: Icon; label: string; value: string; open: boolean; onPress: () => void; pulseKey?: string }) {
  const { primary } = useColors();
  const minHeight = useGateDashboardRow().minHeight;
  const background = useRowPulse(pulseKey, pulseKey ? value : undefined, primary);
  return <Animated.View style={{ backgroundColor: background }}>
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }} onPress={onPress} style={{ minHeight, borderTopWidth: 1, borderTopColor: "#3a3a3a", flexDirection: "row", alignItems: "center", gap: 11 }}>
      <Feather name={icon} size={19} color={primary} />
      <Text style={{ color: "#ececec", fontSize: 14, fontWeight: "600", flex: 1 }}>{label}</Text>
      <Text style={{ color: "#b3b3b3", fontSize: 12 }}>{value}</Text>
      <Text style={{ color: "#a3a3a3", fontSize: 20, transform: open ? [{ rotate: "90deg" }] : undefined }}>›</Text>
    </Pressable>
  </Animated.View>;
}

export default function GateDashboardActivityCard({ snapshot, historyBaseHref, activityWindow, scopeLabel, showSubtitle = true, showAllLogLink = true, contentOnly = false, recordHistoryHrefs, onExpandedChange, liveScope, hideUnavailable = false, gateControls, gateCount }: {
  snapshot: ChangeOverSnapshot | null;
  historyBaseHref: string;
  activityWindow?: "24h";
  scopeLabel?: string;
  showSubtitle?: boolean;
  showAllLogLink?: boolean;
  contentOnly?: boolean;
  recordHistoryHrefs?: Record<string, string>;
  onExpandedChange?: (key: Metric) => void;
  liveScope?: string;
  hideUnavailable?: boolean;
  gateControls?: React.ReactNode;
  gateCount?: number;
}) {
  const { t, i18n } = useTranslation();
  const es = (i18n.language ?? "en").startsWith("es");
  const c = (en: string, spanish: string) => es ? spanish : en;
  const [expanded, setExpanded] = useState<Metric[]>([]);
  const [gatesOpen, setGatesOpen] = useState(false);
  const unavailable = hideUnavailable ? "" : c("Site records unavailable.", "Registros del sitio no disponibles.");
  const records = new Map<string, RecordRow>([...(snapshot?.records ?? []), ...(snapshot?.outstanding ?? [])].map(row => [row.id, row]));
  const openLog = (recordType: string, record?: RecordRow) => {
    const params = new URLSearchParams((record && recordHistoryHrefs?.[record.id] || historyBaseHref).split("?")[1] ?? "");
    if (record?.siteId) params.set("siteId", String(record.siteId));
    if (record && !recordHistoryHrefs?.[record.id]) params.delete("stationId");
    params.set("recordType", recordType);
    if (record) {
      params.set("recordId", record.id.replace(/^checkin:/, "employee:"));
      params.set("view", "record");
    }
    router.push(`/gate-history?${params}` as never);
  };
  const subtitle = !showSubtitle ? "" : snapshot
    ? `${scopeLabel || snapshot.linkedScope?.name ? `${scopeLabel ?? snapshot.linkedScope?.name} · ` : ""}${activityWindow === "24h" ? `${c("Last 24 hours", "Últimas 24 horas")} · ` : ""}${t("changeOver.asOf")} ${new Date(snapshot.generatedAt).toLocaleString()}`
    : unavailable;

  const metric = (key: Metric, recordType: string) => {
    const count = key === "exceptions" ? snapshot?.exceptions.length : snapshot?.metrics[key];
    const value = count !== undefined ? String(count) : key === "exceptions" || hideUnavailable ? "—" : "";
    const matching = (key === "exceptions"
      ? snapshot?.exceptions.map(item => ({ record: records.get(item.sourceId) ?? { id: item.sourceId, name: item.sourceId, kind: "visitor", company: null, plate: null, checkIn: "", notes: null }, detail: item.text as string | undefined, key: `${item.sourceId}:${item.code}` })) ?? []
      : (snapshot?.metricRecordIds?.[key] ?? []).map(id => records.get(id)).filter((record): record is RecordRow => Boolean(record)).map(record => ({ record, detail: undefined as string | undefined, key: record.id })))
      .map(row => {
        const pending = recordType === "pending" || snapshot?.metricRecordIds?.pendingAdmission?.includes(row.record.id);
        const departed = row.record.checkOut && Date.parse(row.record.checkOut) <= Date.parse(snapshot?.generatedAt ?? "");
        const status = pending ? c("Awaiting Admission", "Esperando admisión") : departed ? c("Departed", "Salió") : c("On Site", "En el sitio");
        const company = row.record.company?.replace(/\s*\(fictional\)/gi, "").trim();
        const plate = row.record.plate?.trim().replace(/\s*[:•·]\s*/, ".");
        return { ...row, description: [[company, plate].filter(Boolean).join(" "), status].filter(Boolean).join(" · ") };
      });
    return { count, value, matching };
  };
  const toggleMetric = (key: Metric, open: boolean) => { setExpanded(current => open ? current.filter(item => item !== key) : [...current, key]); onExpandedChange?.(key); };
  useAskVSection(() => {
    const listed = rows.flatMap(({ key, recordType }) => metric(key, recordType).matching.map(row => ({ ...row, recordType, label: `${row.record.name || row.record.id} (${t(`changeOver.${key}`)})` })));
    return {
      id: "gate-activity", title: c("Gate activity", "Actividad del acceso"), lines: [
        ...(subtitle ? [subtitle] : []),
        ...rows.flatMap(({ key, recordType }) => {
          const { count, value, matching } = metric(key, recordType), open = expanded.includes(key);
          return [`${t(`changeOver.${key}`)}: ${value}${open ? "" : " (collapsed)"}`,
            ...matching.map(row => `${t(`changeOver.${key}`)} · ${row.record.name || row.record.id}${row.description ? " · " + row.description : ""}${row.detail ? " · " + row.detail : ""}`),
            ...(!matching.length && snapshot && count === 0 ? [`${t(`changeOver.${key}`)} · ${t("changeOver.none")}`] : [])];
        }),
        ...(!snapshot && unavailable ? [unavailable] : []),
      ], controls: [
        ...rows.map(({ key }) => ({ id: `activity-${key}`, label: t(`changeOver.${key}`), kind: "toggle" as const, value: expanded.includes(key) ? "on" : "off",
          run: (value?: string) => { const open = expanded.includes(key); if (value === undefined || (value === "on") !== open) toggleMetric(key, open); return true; } })),
        { id: "open-activity-record", label: c("Open a record in the Gate Log", "Abrir un registro"), kind: "choice", options: listed.map(row => row.label),
          run: (value?: string) => { const row = listed.find(item => item.label === value); if (row) openLog(row.recordType, row.record); return true; } },
        ...(showAllLogLink ? [{ id: "open-activity-log", label: c("Open Gate Log", "Abrir registro de acceso"), kind: "choice" as const, options: rows.map(({ key }) => t(`changeOver.${key}`)),
          run: (value?: string) => { const row = rows.find(({ key }) => t(`changeOver.${key}`) === value); if (row) openLog(row.recordType); return true; } }] : []),
      ],
    };
  });

  const contents = <>{rows.map(({ key, icon, recordType }) => {
    const open = expanded.includes(key);
    const { count, value, matching } = metric(key, recordType);
    return <View key={key}>
      <Summary icon={icon} label={t(`changeOver.${key}`)} value={value} open={open} pulseKey={liveScope && key !== "exceptions" ? `${liveScope}:${key}` : undefined}
        onPress={() => toggleMetric(key, open)} />
      {open && <View style={{ paddingLeft: 30, paddingBottom: 12, gap: 8 }}>
        {!!matching.length && <ScrollView nestedScrollEnabled style={{ maxHeight: 320 }}>
          {matching.map(({ record, detail, key: recordKey, description }) => {
            return <Pressable key={recordKey} accessibilityRole="link" accessibilityHint={detail ?? description} onPress={() => openLog(recordType, record)} style={{ paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#3a3a3a" }}>
              <Text numberOfLines={1} style={{ color: "#ececec", fontSize: 13, fontWeight: "700" }}>{record.name || record.id}</Text>
              <Text numberOfLines={1} style={{ color: "#b3b3b3", fontSize: 11 }}>{description}</Text>
            </Pressable>;
          })}
        </ScrollView>}
        {!matching.length && (snapshot || !!unavailable) && <></>}
        {showAllLogLink && <Pressable accessibilityRole="link" onPress={() => openLog(recordType)} style={{ borderTopWidth: 1, borderTopColor: "#3a3a3a", paddingVertical: 10 }}><Text style={{ color: "#b3b3b3", fontSize: 13, fontWeight: "600" }}>{c("Open Gate Log", "Abrir registro de acceso")}</Text></Pressable>}
      </View>}
    </View>;
  })}{gateControls && <>
    <Summary icon="map-pin" label={c("My gates", "Mis accesos")} value={String(gateCount ?? 0)} open={gatesOpen} onPress={() => setGatesOpen(value => !value)} />
    {gatesOpen && gateControls}
  </>}</>;

  return contentOnly ? <View accessibilityLabel={c("Gate activity", "Actividad del acceso")}>{contents}</View>
    : <WorkspacePanel title={c("Gate activity", "Actividad del acceso")} subtitle={subtitle} icon="log-in" collapsible={false} subtitleBelowHeader gateDashboardHeading>{contents}</WorkspacePanel>;
}
