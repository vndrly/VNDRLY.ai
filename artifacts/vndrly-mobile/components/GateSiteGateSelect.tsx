import { ModalPressable as Pressable, ModalTextInput as TextInput } from "@/components/ModalDraft";
import DismissibleModal from "@/components/DismissibleModal";
import React, { useEffect, useId, useRef, useState } from "react";
import {
  Platform,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Feather } from "@expo/vector-icons";
import Svg, { Defs, G, LinearGradient, Path, Stop } from "react-native-svg";
import { evaluateGpsFence } from "@workspace/gate-booth";
import { useAuth } from "@/hooks/use-auth";
import { useColors } from "@/hooks/useColors";
import { brandFocusRing } from "@/lib/brand-focus-ring";
import { changeOverRequest } from "@/lib/change-over-api";
import { useGateDirectory } from "@/lib/gate-directory";
import { nativeGateSelectionKey } from "@/lib/gate-selection";
import { formatGateSelectorLabel } from "@/lib/gate-selector-label";
import { apiFetch } from "@/lib/api";

type Choice = {
  id: string;
  name: string;
  siteId: number;
  latitude?: number | null;
  longitude?: number | null;
  siteLatitude?: number | null;
  siteLongitude?: number | null;
  geofenceRadiusM?: number | null;
  active?: boolean;
};
export default function GateSiteGateSelect({
  sites,
  siteId,
  gate,
  onChange,
  origin,
  allOptionLabel,
  compact = false,
  wide = false,
  gateOptions,
  stationOnly = false,
  gpsStatus,
  gpsLabel,
  gpsDetail,
  gatePage = false,
}: {
  sites: { id: number; name: string }[];
  siteId?: number;
  gate?: { id: string; name: string };
  onChange: (siteId: number, gateId: string) => void;
  origin?: { latitude: number; longitude: number } | null;
  allOptionLabel?: string;
  compact?: boolean;
  wide?: boolean;
  gateOptions?: Choice[];
  stationOnly?: boolean;
  gpsStatus?: "verified" | "mismatch" | "unavailable";
  gpsLabel?: string;
  gpsDetail?: string;
  gatePage?: boolean;
}) {
  const { user, activeMembershipId } = useAuth(),
    colors = useColors(),
    { t } = useTranslation();
  const [search, setSearch] = useState("");
  const viewport = useWindowDimensions(),
    [open, setOpen] = useState(false),
    gradient = useId();
  const trigger = useRef<View>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const openDropdown = () => {
    setOpen(true);
    if (gatePage) trigger.current?.measureInWindow?.((x, y, width, height) => {
      if (width > 0) setAnchor({ x, y, width, height });
    });
  };
  const tablet =
    Platform.OS === "ios" ? Platform.isPad === true : viewport.width >= 768;
  const label = `${t("changeOver.site")} | ${t("changeOver.gate")}`;
  const directory = useGateDirectory(open && sites.length > 0 && !gateOptions);
  const siteNames = new Map(sites.map(site => [site.id, site.name]));
  const choices = (gateOptions ?? directory.gates.data ?? []).filter(row => siteNames.has(row.siteId));
  if (gate?.name && siteId && siteNames.has(siteId) && !choices.some(row => row.id === gate.id))
    choices.push({ ...gate, siteId });
  const current = choices.find(row => row.id === gate?.id && row.siteId === siteId);
  const cachedSite = directory.sites.data?.sites.find(row => row.id === siteId);
  const cachedGate = directory.gates.data?.find(row => row.id === gate?.id && row.siteId === siteId);
  const siteName = siteId ? siteNames.get(siteId) || cachedSite?.name : undefined;
  const gateName = gate?.name || current?.name || cachedGate?.name;
  const selectedLabel = siteName && gateName ? formatGateSelectorLabel(siteName, gateName) : undefined;
  const scope = nativeGateSelectionKey(user, activeMembershipId);
  const incidents = useQuery({ queryKey: ["gate-dashboard-incident-status", scope], enabled: gatePage && Boolean(scope) && (open || Boolean(gate?.id)), staleTime: 30_000, retry: false,
    queryFn: () => apiFetch<{ gateIds: string[] }>("/api/safety/gate-incident-status") });
  const statusColor = (row: Choice) => incidents.data?.gateIds?.includes(row.id) ? "#ff3333" : row.active === false ? "#9ca3af" : "#22ff55";
  const dot = (color?: string) => <View accessibilityElementsHidden style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color ?? "transparent" }} />;
  const dropdownHeight = Math.min(244, Math.max(32, (choices.length + Number(Boolean(allOptionLabel))) * 32 + 4));
  const anchored = gatePage && anchor;
  const gateId = gate?.id;
  const cache = useQueryClient();
  const previousLabel = useQuery<string>({ queryKey: ["gate-selector-label", scope, siteId, gateId], queryFn: skipToken });
  useEffect(() => {
    if (scope && siteId && gateId && selectedLabel) {
      cache.setQueryData(["gate-selector-label", scope, siteId, gateId], selectedLabel);
    }
  }, [cache, scope, siteId, gateId, selectedLabel]);
  const linked = useQuery({
    queryKey: ["linked-gates", user?.id, user?.activeMembershipId, siteId],
    queryFn: () =>
      changeOverRequest<{
        groupId: string | null;
        gates: { id: string; active: boolean; connection: string }[];
      }>("/linked-gates?siteId=" + siteId),
    enabled: !!user && !!siteId && !stationOnly,
    retry: false,
    staleTime: 30_000,
    refetchInterval: 30000,
  });
  const linkedOnline = linked.data?.gates?.some(
    (g) => g.id !== gate?.id && g.active && g.connection === "online",
  );
  const latitude = current?.latitude ?? current?.siteLatitude,
    longitude = current?.longitude ?? current?.siteLongitude;
  const fence = evaluateGpsFence({
    gps: origin ? "locked" : "unavailable",
    origin: origin ?? null,
    site:
      latitude != null && longitude != null
        ? {
            latitude,
            longitude,
            siteRadiusMeters: current?.geofenceRadiusM ?? 500,
          }
        : null,
  });
  const computedStatus =
    fence.milesToSite == null
      ? "unavailable"
      : fence.insideFence
        ? "verified"
        : "mismatch";
  const endpoint =
    (gpsStatus ?? computedStatus) === "verified"
      ? "#22c55e"
      : (gpsStatus ?? computedStatus) === "mismatch"
        ? "#ef4444"
        : "#9ca3af";
  // The website's 36px pill: its GPS arc is centred on the rounded right end, so it wraps it evenly.
  const selectorHeight = compact ? 34 : 36;
  const text = !gate && allOptionLabel ? allOptionLabel
    : selectedLabel ?? previousLabel.data ?? t("changeOver.choose");
  return (
    <View
      testID="site-gate-control"
      style={{ width: compact || wide ? "100%" : 375, maxWidth: "100%", alignSelf: "center", gap: gatePage ? 1.5 : compact ? 2 : 4 }}
    >
      <Text
        style={{
          textAlign: "center",
          color: gatePage ? "#ececec" : colors.foreground,
          fontSize: gatePage ? 13 : compact ? 12 : 14,
          fontWeight: gatePage ? "700" : "600",
          lineHeight: gatePage ? 16 : undefined,
        }}
      >
        {label}
      </Text>
      <View ref={trigger} collapsable={false}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${text}. ${gpsLabel ?? ""}`}
          accessibilityHint={gpsDetail || gpsLabel || undefined}
          accessibilityState={{ expanded: open }}
          onPress={openDropdown}
          testID="site-gate-selector"
          style={{
            minHeight: selectorHeight,
            borderWidth: gatePage ? 1 : 2,
            borderColor: colors.primary,
            borderRadius: selectorHeight / 2,
            backgroundColor: gatePage ? "#303034" : undefined,
            paddingHorizontal: 12,
            justifyContent: "center",
          }}
        >
          {!gatePage && !stationOnly && linked.data?.groupId && (
            <Feather
              name="link"
              size={18}
              color={linkedOnline ? "#22c55e" : "#9ca3af"}
              accessibilityLabel={
                linkedOnline
                  ? "Linked gate online"
                  : "Linked gates inactive or disconnected"
              }
              style={{ position: "absolute", left: 8 }}
            />
          )}
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: !stationOnly && linked.data?.groupId ? 22 : 12 }}>
          {gatePage && current && dot(statusColor(current))}
          <Text
            numberOfLines={1}
            ellipsizeMode="tail"
            style={{
              color: gatePage ? "#ececec" : colors.foreground,
              fontSize: gatePage ? 14 : undefined,
              lineHeight: gatePage ? 20 : undefined,
              textAlign: "center",
              flexShrink: 1,
            }}
          >
            {text}
          </Text>
          </View>
          <View
            accessible={false}
            pointerEvents="none"
            style={{ position: "absolute", top: 0, bottom: 0, right: 10, justifyContent: "center" }}
          >
            <Feather name="chevron-down" size={16} color={colors.primary} />
          </View>
        </Pressable>
        {gatePage && gate && linked.data?.groupId && <Svg
          accessibilityLabel={linkedOnline ? "Linked gate online" : "Linked gates inactive or disconnected"}
          pointerEvents="none" width={32} height={52} viewBox="0 0 32 52"
          style={{ position: "absolute", left: -10, top: (selectorHeight - 52) / 2 }}>
          <Defs><LinearGradient id={`${gradient}-linked`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0%" stopColor={linkedOnline ? "#f59e0b" : "#9ca3af"} />
            <Stop offset="100%" stopColor={linkedOnline ? "#22c55e" : "#9ca3af"} />
          </LinearGradient></Defs>
          <G transform="translate(32 0) scale(-1 1)">
            <Path d="M 5 4 A 22 22 0 0 1 5 48" fill="none" stroke="#151719" strokeWidth={8} strokeLinecap="round" />
            <Path d="M 5 4 A 22 22 0 0 1 5 48" fill="none" stroke={`url(#${gradient}-linked)`} strokeWidth={5} strokeLinecap="round" />
            <Path d="M 20 9 L 23 6 M 27 26 L 31 26 M 20 43 L 23 46" fill="none" stroke="#f1f5f9" strokeWidth={1.5} opacity={0.7} />
          </G>
        </Svg>}
        <Svg
          pointerEvents="none"
          width={32}
          height={52}
          viewBox="0 0 32 52"
          style={{ position: "absolute", right: -10, top: (selectorHeight - 52) / 2 }}
        >
          <Defs>
            <LinearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor="#f59e0b" />
              <Stop offset="100%" stopColor={endpoint} />
            </LinearGradient>
          </Defs>
          <Path
            d="M 5 4 A 22 22 0 0 1 5 48"
            fill="none"
            stroke="#151719"
            strokeWidth={8}
            strokeLinecap="round"
          />
          <Path
            d="M 5 4 A 22 22 0 0 1 5 48"
            fill="none"
            stroke={`url(#${gradient})`}
            strokeWidth={5}
            strokeLinecap="round"
          />
          <Path
            d="M 20 9 L 23 6 M 27 26 L 31 26 M 20 43 L 23 46"
            fill="none"
            stroke="#f1f5f9"
            strokeWidth={1.5}
            opacity={0.7}
          />
        </Svg>
      </View>
      <DismissibleModal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <Pressable
          accessibilityLabel={t("common.close")}
          onPress={() => setOpen(false)}
          style={{
            flex: 1,
            backgroundColor: gatePage ? "transparent" : "#0008",
            padding: 24,
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          <View
            style={anchored ? { position: "absolute", left: anchored.x, width: anchored.width, top: anchored.y + anchored.height + dropdownHeight + 4 <= viewport.height ? anchored.y + anchored.height + 4 : Math.max(0, anchored.y - dropdownHeight - 4), maxHeight: dropdownHeight, borderRadius: 8, borderWidth: 1, borderColor: colors.primary, backgroundColor: "#303236", paddingVertical: 2 } : {
              width: 375,
              maxWidth: "100%",
              maxHeight: "70%",
              borderRadius: 12,
              backgroundColor: colors.card,
              padding: 12,
            }}
          >
            {!gatePage && <Text
              style={{
                color: colors.foreground,
                textAlign: "center",
                fontWeight: "700",
                padding: 8,
              }}
            >
              {label}
            </Text>}
            {!gatePage && <TextInput
              accessibilityLabel="Search sites and gates"
              placeholder="Search sites and gates"
              placeholderTextColor={colors.mutedForeground}
              value={search}
              onChangeText={setSearch}
              style={[{
                minHeight: 44,
                color: colors.foreground,
                borderWidth: 1,
                borderColor: colors.primary,
                padding: 10,
                borderRadius: 8,
              }, brandFocusRing(colors.primary)]}
            />}
            {!gateOptions && (directory.sites.isError || directory.gates.isError) && (
              <Pressable
                accessibilityRole="button"
                onPress={() => void (directory.sites.isError ? directory.sites.refetch() : directory.gates.refetch())}
              >
                <Text style={{ color: colors.destructive, padding: 12 }}>
                  {(directory.sites.error ?? directory.gates.error)?.message} ·{" "}
                  {t("common.retry", { defaultValue: "Retry" })}
                </Text>
              </Pressable>
            )}
            {!gatePage && !gateOptions && (directory.sites.isFetching || directory.gates.isFetching) && !directory.gates.data && (
              <Text accessibilityLiveRegion="polite" style={{ color: colors.foreground, padding: 12 }}>{t("common.loading")}</Text>
            )}
            <ScrollView>
              {allOptionLabel && <Pressable accessibilityRole="button" accessibilityLabel={allOptionLabel} accessibilityState={{ selected: !gate }} onPress={() => { onChange(0, ""); setOpen(false); }} style={gatePage ? { minHeight: 32, alignItems: "center", flexDirection: "row", gap: 8, paddingHorizontal: 10 } : { minHeight: 44, justifyContent: "center", padding: 10 }}>
                {gatePage && <><Feather name="check" size={14} color={!gate ? colors.primary : "transparent"} />{dot()}</>}<Text style={{ color: !gate ? colors.primary : colors.foreground }}>{allOptionLabel}</Text>
              </Pressable>}
              {choices
                .map(row => ({ row, label: formatGateSelectorLabel(siteNames.get(row.siteId) ?? "", row.name) }))
                .filter(({ label }) => label.toLowerCase().includes(search.toLowerCase()))
                .map(({ row, label }) => (
                  <Pressable
                    key={row.id}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    accessibilityState={{ selected: row.id === gate?.id }}
                    onPress={() => {
                      onChange(row.siteId, row.id);
                      setOpen(false);
                    }}
                    style={gatePage ? { minHeight: 32, alignItems: "center", flexDirection: "row", gap: 8, paddingHorizontal: 10 } : {
                      minHeight: 44,
                      justifyContent: "center",
                      padding: 10,
                    }}
                  >
                    {gatePage && <><Feather name="check" size={14} color={row.id === gate?.id ? colors.primary : "transparent"} />{dot(statusColor(row))}</>}
                    <Text
                      style={{
                        color:
                          row.id === gate?.id
                            ? colors.primary
                            : colors.foreground,
                      }}
                    >
                      {label}
                    </Text>
                  </Pressable>
                ))}
            </ScrollView>
          </View>
        </Pressable>
      </DismissibleModal>
    </View>
  );
}
