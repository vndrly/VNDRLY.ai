import React, { useState } from "react";
import { Text, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import { useColors } from "@/hooks/useColors";
import ProviderLogo, { type Provider } from "./ProviderLogo";

type CommunicationKey = "polls" | "channels" | "chats" | "calls" | "meetings" | "notifications" | "emails" | `email:${string}`;

export type CommunicationsCardRow = {
  key: CommunicationKey;
  label: string;
  value: string;
  onPress?: () => void;
  provider?: Provider;
  items?: readonly { key: string; title: string; detail?: string; onPress: () => void }[];
  empty?: string;
  onViewAll?: () => void;
  viewAll?: string;
};

function CommunicationIcon({ kind, size = 19, color }: {
  kind: Exclude<CommunicationKey, `email:${string}`> | "heading" | "chevron";
  size?: number;
  color: string;
}) {
  const paths = {
    heading: <Path d="M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719" />,
    polls: <><Rect x="8" y="2" width="8" height="4" rx="1" ry="1" /><Path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M12 11h4M12 16h4M8 11h.01M8 16h.01" /></>,
    channels: <Path d="M4 9h16M4 15h16M10 3l-2 18M16 3l-2 18" />,
    chats: <Path d="M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z" />,
    calls: <Path d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384" />,
    meetings: <>
      <Path d="M8 2v4M16 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01" />
      <Rect x="3" y="4" width="18" height="18" rx="2" />
    </>,
    notifications: <><Path d="M10.268 21a2 2 0 0 0 3.464 0" /><Path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" /></>,
    emails: <><Path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7" /><Rect x="2" y="4" width="20" height="16" rx="2" /></>,
    chevron: <Path d="m9 18 6-6-6-6" />,
  };
  return <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">{paths[kind]}</Svg>;
}

const rowStyle = { minHeight: 44, borderTopWidth: 1, borderTopColor: "#3a3a3a", flexDirection: "row", alignItems: "center", gap: 11, paddingVertical: 10 } as const;
const labelStyle = { color: "#ececec", fontFamily: "Inter_600SemiBold", fontSize: 15, lineHeight: 22.5, fontWeight: "600", flex: 1 } as const;
const valueStyle = { color: "#b3b3b3", fontFamily: "Inter_400Regular", fontSize: 13, lineHeight: 19.5, textAlign: "right", maxWidth: "45%" } as const;

export default function HomeCommunicationsCard({ title, subtitle, rows, height, onHeight }: {
  title: string;
  subtitle: string;
  rows: readonly CommunicationsCardRow[];
  height?: number;
  onHeight?: (height: number) => void;
}) {
  const { primary } = useColors();
  const [expandedRows, setExpandedRows] = useState<Partial<Record<CommunicationKey, boolean>>>({});
  const emailAccounts = rows.filter(row => row.provider);
  const highlight = /^#[\da-f]{6}$/i.test(primary) ? `${primary}14` : "#283438";
  return <View testID="work-hub-native-communications" accessibilityLabel={title} style={{ backgroundColor: "#242426", borderColor: primary, borderWidth: 2, borderRadius: 16, minHeight: height }}>
    <View style={{ paddingHorizontal: 16, paddingTop: 16 }} onLayout={onHeight ? event => onHeight(event.nativeEvent.layout.height + 4) : undefined}>
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8, paddingBottom: 12 }}>
      <CommunicationIcon kind="heading" size={20} color={primary} />
      <View style={{ flex: 1 }}>
        <Text accessibilityRole="header" style={{ color: "#ececec", fontFamily: "Inter_700Bold", fontSize: 17, lineHeight: 25.5, fontWeight: "700" }}>{title}</Text>
        <Text style={{ color: "#a3a3a3", fontFamily: "Inter_400Regular", fontSize: 12, lineHeight: 18, marginTop: 2 }}>{subtitle}</Text>
      </View>
    </View>
    {rows.filter(row => !row.provider).map(row => {
      const expanded = Boolean(expandedRows[row.key]);
      return <React.Fragment key={row.key}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${row.label} ${row.value}`} accessibilityState={{ expanded }} aria-expanded={expanded}
          onPress={() => setExpandedRows(current => ({ ...current, [row.key]: !current[row.key] }))}
          style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({ ...rowStyle, backgroundColor: expanded || pressed || hovered ? highlight : "transparent" })}>
          <CommunicationIcon kind={row.key as Exclude<CommunicationKey, `email:${string}`>} color={primary} />
          <Text style={labelStyle}>{row.label}</Text>
          <Text style={valueStyle}>{row.value}</Text>
          <View style={expanded ? { transform: [{ rotate: "90deg" }] } : undefined}><CommunicationIcon kind="chevron" size={18} color="#a3a3a3" /></View>
        </Pressable>
        {expanded && <View accessibilityLabel={`${row.label} items`} style={{ borderTopWidth: 1, borderTopColor: "#3a3a3a", paddingLeft: 30, paddingBottom: 10 }}>
          {row.key === "emails" ? emailAccounts.map(account => <Pressable key={account.key} accessibilityRole="link" accessibilityLabel={account.label}
            onPress={account.onPress} style={({ hovered }: { pressed: boolean; hovered?: boolean }) => ({ ...rowStyle, backgroundColor: hovered ? highlight : "transparent" })}>
            {account.provider && <ProviderLogo provider={account.provider} />}
            <Text style={labelStyle}>{account.label}</Text>
            <Text style={valueStyle}>{account.value}</Text>
          </Pressable>) : <>
            {row.items?.map((item, index) => <Pressable key={`${item.key}:${index}`} accessibilityRole="link" accessibilityLabel={item.title} onPress={item.onPress}
              style={{ minHeight: 48, borderTopWidth: 1, borderTopColor: "#3a3a3a", justifyContent: "center", paddingVertical: 12 }}>
              <Text style={{ color: "#ececec", fontFamily: "Inter_400Regular", fontSize: 16, lineHeight: 24 }}>{item.title}</Text>
              {item.detail && <Text style={{ color: "#a3a3a3", fontSize: 12 }}>{item.detail}</Text>}
            </Pressable>)}
            {row.empty && <Text style={{ color: "#a3a3a3", fontFamily: "Inter_400Regular", fontSize: 12, lineHeight: 18, paddingVertical: 10 }}>{row.empty}</Text>}
            {row.onViewAll && row.viewAll && <Pressable accessibilityRole="link" accessibilityLabel={row.viewAll} onPress={row.onViewAll}
              style={{ paddingVertical: 12 }}><Text style={{ color: primary, fontFamily: "Inter_400Regular", fontSize: 14, lineHeight: 21 }}>{row.viewAll}</Text></Pressable>}
          </>}
        </View>}
      </React.Fragment>;
    })}
    </View>
  </View>;
}
