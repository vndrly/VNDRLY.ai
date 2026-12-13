import { CompactSurfaceButtons } from "./WorkHubMiniCardButton";
import React, { useState, useContext } from "react";
import { Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import { useColors } from "@/hooks/useColors";
import { gateDashboardCardTitle, gateDashboardTitleIcon } from "@/components/gate/gate-dashboard-density";

type Icon = React.ComponentProps<typeof Feather>["name"];

/** Native counterpart of web Work Hub's workspace-panel and home.css. */
export function WorkspacePanel({ title, titleContent, subtitle, icon, iconElement, action, children, collapsible = true, subtitleBelowHeader = false, gateDashboardHeading = false }: {
  title: string;
  titleContent?: React.ReactNode;
  subtitle: string;
  icon: Icon;
  iconElement?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  collapsible?: boolean;
  subtitleBelowHeader?: boolean;
  gateDashboardHeading?: boolean;
}) {
  const { primary } = useColors();
  const siteSecurity = useContext(CompactSurfaceButtons);
  const [expanded, setExpanded] = useState(true);
  const panelIcon = iconElement ?? <Feather name={icon} size={20} color={primary} style={gateDashboardHeading ? gateDashboardTitleIcon : undefined} />;
  const panelTitle = titleContent ?? <Text accessibilityRole="header" style={gateDashboardHeading ? gateDashboardCardTitle : { color: "#ececec", fontFamily: "Inter_700Bold", fontSize: 20, lineHeight: 24, fontWeight: "700" }}>{title}</Text>;
  return <View accessibilityLabel={title} style={{ backgroundColor: "#242426", borderColor: primary, borderWidth: 2, borderRadius: 16, paddingHorizontal: siteSecurity ? 6 : 16, paddingTop: siteSecurity ? 6 : 16 }}>
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8, paddingBottom: subtitleBelowHeader ? 0 : 12 }}>
      {collapsible ? <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)} style={{ flex: 1, flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
      {panelIcon}
      <View style={{ flex: 1 }}>
        {panelTitle}
        {!subtitleBelowHeader && <Text style={{ color: "#a3a3a3", fontSize: 12, marginTop: 2 }}>{subtitle}</Text>}
      </View>
      <Feather name="chevron-right" size={18} color="#a3a3a3" style={expanded ? { transform: [{ rotate: "90deg" }] } : undefined} />
      </Pressable> : <>{panelIcon}<View style={{ flex: 1 }}>{panelTitle}{!subtitleBelowHeader && <Text style={{ color: "#a3a3a3", fontSize: 12, marginTop: 2 }}>{subtitle}</Text>}</View></>}
      {action && <View style={{ marginLeft: "auto", alignSelf: "flex-start" }}>{action}</View>}
    </View>
    {subtitleBelowHeader && <Text style={{ color: "#a3a3a3", fontSize: 12, lineHeight: 16, marginLeft: 28, marginBottom: gateDashboardHeading ? 8 : 6, marginTop: 2 }}>{subtitle}</Text>}
    {(!collapsible || expanded) && children}
  </View>;
}

export function WorkspaceRow({ icon, label, detail, value, onPress, expanded, testID, topAligned = false, rowHeight }: {
  icon: Icon;
  label: string;
  detail?: string;
  value?: string;
  onPress: () => void;
  expanded?: boolean;
  testID?: string;
  topAligned?: boolean;
  rowHeight?: number;
}) {
  const { primary } = useColors();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={expanded === undefined ? undefined : { expanded }} onPress={onPress} testID={testID}
    style={({ pressed }) => ({ minHeight: rowHeight ?? 44, borderTopWidth: 1, borderTopColor: "#3a3a3a", flexDirection: "row", alignItems: topAligned ? "flex-start" : "center", gap: 11, paddingVertical: rowHeight ? 0 : 10, opacity: pressed ? 0.72 : 1 })}>
    <Feather name={icon} size={19} color={primary} style={topAligned ? { marginTop: 1 } : undefined} />
    <View style={{ flex: 1 }}><Text style={{ color: "#ececec", fontSize: rowHeight ? 14 : 15, fontWeight: "600" }}>{label}</Text>{detail ? <Text style={{ color: "#b3b3b3", fontSize: 12, marginTop: 3 }}>{detail}</Text> : null}</View>
    {value ? <Text style={{ color: "#b3b3b3", fontSize: 13, textAlign: "right", maxWidth: "45%", marginTop: topAligned ? 2 : 0 }}>{value}</Text> : null}
    <Feather name="chevron-right" size={18} color="#a3a3a3" style={[topAligned ? { marginTop: 1 } : undefined, expanded ? { transform: [{ rotate: "90deg" }] } : undefined]} />
  </Pressable>;
}
