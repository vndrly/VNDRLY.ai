import { embeddedPageRoute, type EmbeddedPagePath } from "@/lib/embedded-page-route";
import { setWebOverlayOwner } from "@/lib/overlay-owner";
import { pageBack } from "@/lib/page-back";
import React from "react";
import { useTranslation } from "react-i18next";
import { createPortal } from "react-dom";
import { ScrollView, View } from "react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { router, useFocusEffect, useLocalSearchParams, usePathname } from "expo-router";
import { useGateHeaderActions, type HeaderState } from "./gate/GateHeaderActions";
import { getApiBase } from "@/lib/api";
import { getToken } from "@/lib/auth";
import { useAuth } from "@/hooks/use-auth";
import GateOfflineLog from "./gate/GateOfflineLog";
import { iosPageLayout } from "@/lib/ios-page-layout";
import { saveOfflineGate } from "@/lib/gate-offline-runtime";
import { createGateAskVBridge } from "@/lib/gate-askv-bridge";
import { gateManager } from "@/lib/gate-release";
import { updateTodaySlot, type TodaySlot } from "@/lib/work-hub-today";

import type NativeTodayOverlay from "./work-hub/NativeTodayOverlay";
import type NativeCommunicationsOverlay from "./work-hub/NativeCommunicationsOverlay";
import { updateCommunicationsSlot, type CommunicationsSlot } from "@/lib/work-hub-communications";
import type NativeWorkHubCard from "./work-hub/NativeWorkHubCard";
import { projectedWorkHubCards, updateWorkHubCardSlot, type WorkHubCardSlots } from "@/lib/work-hub-card-view";

export default function GateWebPage({ path, control, nativeWorkday, nativeToday: TodayOverlay, nativeCommunications: CommunicationsOverlay, nativeCards: NativeCard }: { control?: "next-steps"; path: EmbeddedPagePath; nativeWorkday?: React.ReactNode; nativeToday?: typeof NativeTodayOverlay; nativeCommunications?: typeof NativeCommunicationsOverlay; nativeCards?: typeof NativeWorkHubCard }) {
  const { i18n } = useTranslation();
  const nativePage = usePathname();
  const language = i18n.language?.startsWith("es") ? "es" : "en";
  const header = useGateHeaderActions();
  const register = header?.register;
  const setMapFullscreen = header?.setMapFullscreen;
  useEffect(() => () => setMapFullscreen?.(false), [setMapFullscreen, path]);
  const update = header?.update;
  const focused = useRef(false);
  const lastHeader = useRef<{ scope: string; state: HeaderState }>(undefined);
  const params = useLocalSearchParams<{ section?: string; siteId?: string; stationId?: string; handoffId?: string; range?: string; recordType?: string }>();
  const { user, activeMembershipId } = useAuth();
  const [expanded, setExpanded] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => () => setWebOverlayOwner(path, false), [path]);
  const api = new URL(getApiBase());
  // Keep the local dashboard's module requests off the companion header's connection pool.
  const origin = api.hostname === "localhost"
    ? path === "/work-hub" ? "http://127.0.0.1:5173" : "http://localhost:5173"
    : api.origin;
  const scope = JSON.stringify([user?.id, activeMembershipId]);
  const [workHubHeight, setWorkHubHeight] = useState<{ scope: string; height: number }>();
  const [todaySlot, setTodaySlot] = useState<TodaySlot>();
  const [communicationsSlot, setCommunicationsSlot] = useState<CommunicationsSlot>();
  const [workHubCardSlots, setWorkHubCardSlots] = useState<WorkHubCardSlots>({});
  const voiceChannel = useMemo(() => `${Date.now()}:${Math.random()}`, [scope, path]);
  const voiceBridge = useRef<ReturnType<typeof createGateAskVBridge> | null>(null);
  useEffect(() => {
    if (!path.startsWith("/gate") || !user) return;
    const bridge = createGateAskVBridge(user.id, message => frame.current?.contentWindow?.postMessage(message, origin));
    voiceBridge.current = bridge;
    return () => { bridge.dispose(); voiceBridge.current = null; };
  }, [path, scope, origin, voiceChannel]);
  useFocusEffect(useCallback(() => {
    if (path === "/gate/header" || !register) return;
    focused.current = true;
    if (lastHeader.current?.scope === scope) update?.({ ...lastHeader.current.state, open: false });
    const unregister = register(mode => frame.current?.contentWindow?.postMessage({ type: mode === "askv" ? "gate-companion-open" : "gate-next-steps-toggle" }, origin));
    return () => {
      focused.current = false;
      frame.current?.contentWindow?.postMessage({ type: "gate-next-steps-close" }, origin);
      unregister();
    };
  }, [register, update, path, origin, scope]));
  const hasNativeWorkday = Boolean(nativeWorkday);
  const nativeToday = Boolean(TodayOverlay);
  const nativeCommunications = Boolean(CommunicationsOverlay);
  const nativeCards = Boolean(NativeCard);
  const showShiftShell = Boolean(user?.vendorId && (gateManager(user) || user?.vendorRole === "gatekeeper" || user?.managedSubcontractor?.siteGrants.length));
  const url = useMemo(() => {
    const dashboard = new URL(path, origin);
    dashboard.searchParams.set("gateDashboardEmbed", "1");
    if (path.startsWith("/work-hub")) Object.entries(params).forEach(([key, value]) => { if (key !== "module" && !key.startsWith("gate") && typeof value === "string") dashboard.searchParams.set(key, value); });
    dashboard.searchParams.set("gateBackBridge", "1");
    dashboard.searchParams.set("gateLanguage", language);
    // This surface is the local iOS preview.
    if (api.hostname === "localhost") dashboard.searchParams.set("gateDevice", "ios");
    if (hasNativeWorkday) dashboard.searchParams.set("gateNativeWorkday", "1");
    if (hasNativeWorkday && showShiftShell) dashboard.searchParams.set("gateWorkHubShifts", "1");
    if (nativeToday) dashboard.searchParams.set("gateNativeToday", "1");
    if (nativeCommunications) dashboard.searchParams.set("gateNativeCommunications", "1");
    if (nativeCards) {
      dashboard.searchParams.set("gateNativeShifts", "1");
      dashboard.searchParams.set("gateNativeTasks", "1");
      dashboard.searchParams.set("gateNativeCertificates", "1");
    }
    dashboard.searchParams.set("gateVoiceChannel", voiceChannel);
    if (window.location.port === "8081" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")) {
      dashboard.searchParams.set("gatePreviewOrigin", window.location.origin);
    }
    if (path === "/personal-agreements" && params.section === "eula") dashboard.searchParams.set("section", "eula");
    if (register) dashboard.searchParams.set("gateNativeHeader", "1");
    if (control) dashboard.searchParams.set("control", control);
  if (control === "next-steps") dashboard.searchParams.set("helpPage", nativePage);
    const current = new URL(window.location.href);
    const previous = path === "/gate/change-over" && current.searchParams.get("gateScope") === scope ? current.searchParams : null;
    const siteId = params.siteId ?? previous?.get("gateSite");
    const stationId = params.stationId ?? previous?.get("gateStation");
    if (siteId) dashboard.searchParams.set("siteId", siteId);
    if (stationId) dashboard.searchParams.set("stationId", stationId);
    if (path === "/gate/shift-notes" && params.handoffId) dashboard.searchParams.set("handoffId", params.handoffId);
    if (path === "/gate/history") {
      if (params.range) dashboard.searchParams.set("range", params.range);
      if (params.recordType) dashboard.searchParams.set("recordType", params.recordType);
    }
    return dashboard.href;
  }, [origin, path, control, nativePage, register, scope, voiceChannel, language, hasNativeWorkday, nativeToday, nativeCommunications, nativeCards, showShiftShell, params.section, params.siteId, params.stationId, params.range, params.recordType, JSON.stringify(params)]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const reply = async (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== frame.current?.contentWindow) return;
      if (nativeToday && (event.data?.type === "work-hub-today-layout" || event.data?.type === "work-hub-today-data")) {
        setTodaySlot(prior => updateTodaySlot(prior, event.data, voiceChannel));
        return;
      }
      if (nativeCommunications && (event.data?.type === "work-hub-communications-layout" || event.data?.type === "work-hub-communications-data")) {
        setCommunicationsSlot(prior => updateCommunicationsSlot(prior, event.data, voiceChannel));
        return;
      }
      const card = nativeCards && projectedWorkHubCards.find(name => event.data?.type === `work-hub-${name}-view`);
      if (card) {
        setWorkHubCardSlots(prior => ({ ...prior, [card]: updateWorkHubCardSlot(prior[card], event.data, voiceChannel) }));
        return;
      }
      if (hasNativeWorkday && event.data?.type === "work-hub-content-height" && event.data.channel === voiceChannel && Number.isSafeInteger(event.data.height) && event.data.height > 0) {
        setWorkHubHeight({ scope, height: event.data.height });
        return;
      }
      if (event.data?.type === "workspace-navigate" && event.data.channel === voiceChannel) { const route = embeddedPageRoute(event.data.href); if (route) router.push(route as never); return; }
      if (event.data?.type === "gate-overlay-state" && event.data.channel === voiceChannel && typeof event.data.open === "boolean") { setWebOverlayOwner(path,event.data.open); return; }
      if (path !== "/gate/header" && event.data?.type === "gate-page-back" && event.data.channel === voiceChannel) { pageBack(); return; }
      if (path !== "/gate/header" && event.data?.type === "gate-map-fullscreen" && typeof event.data.expanded === "boolean") setMapFullscreen?.(event.data.expanded);
      if (event.data?.channel === voiceChannel) voiceBridge.current?.receive(event.data);
      if (path === "/gate" && event.data?.type === "gate-offline-context" && event.data.userId === user.id) {
        await saveOfflineGate(user, event.data.snapshot).catch(() => undefined);
        return;
      }
      if (event.data?.type === "gate-next-steps-state" && typeof event.data.enabled === "boolean" && typeof event.data.open === "boolean" && Number.isFinite(event.data.count)) {
        if (event.data.channel && event.data.channel !== voiceChannel) return;
        lastHeader.current = { scope, state: event.data };
        if (focused.current) update?.(event.data);
        return;
      }
      if (path === "/gate/header" && event.data?.type === "gate-header-expanded") {
        setExpanded(event.data.expanded === true);
        return;
      }
      if (event.data?.type === "gate-dashboard-selection") {
        if (typeof event.data.siteId !== "string" || !/^\d*$/.test(event.data.siteId) || typeof event.data.stationId !== "string") return;
        const current = new URL(window.location.href);
        current.searchParams.set("gateScope", scope);
        current.searchParams.set("gateSite", event.data.siteId);
        current.searchParams.set("gateStation", event.data.stationId);
        window.history.replaceState(window.history.state, "", current);
        return;
      }
      if (event.data?.type !== "gate-dashboard-ready") return;
      const token = await getToken();
      if (active && token) frame.current?.contentWindow?.postMessage({ type: "gate-dashboard-session", token }, origin);
    };
    window.addEventListener("message", reply);
    return () => {
      active = false;
      window.removeEventListener("message", reply);
    };
  }, [origin, path, user, scope, update, voiceChannel, setMapFullscreen, hasNativeWorkday, nativeToday, nativeCommunications, nativeCards]);

  const anchor = useRef<HTMLDivElement>(null);
  const [bounds, setBounds] = useState<{ top: number; left: number; width: number; right: number }>();
  useEffect(() => {
    if (path !== "/gate/header" || !anchor.current) return;
    const measure = () => { const r = anchor.current?.getBoundingClientRect(); if (r) setBounds({ top: r.top, left: r.left, width: r.width, right: Math.max(0, window.innerWidth - r.right) }); };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(document.body);
    window.addEventListener("scroll", measure, true);
    return () => { observer.disconnect(); window.removeEventListener("scroll", measure, true); };
  }, [path, scope]);
  if (!user) return null;
  const contentHeight = workHubHeight?.scope === scope ? workHubHeight.height : undefined;
  const iframe = <iframe allowFullScreen scrolling={nativeWorkday ? "no" : undefined} key={JSON.stringify([user.id, activeMembershipId])} ref={frame} title={path.startsWith("/work-hub") ? "Work Hub" : path === "/gate/header" ? (control ? "Next Steps" : "Notifications") : path === "/gate/shift-notes" ? "Shift Notes" : path === "/gate/history" ? "Gate Log" : path === "/gate/map" ? "Gate Map" : path === "/gate" ? "Gate check-in" : path === "/admin/billing-payroll" ? "Billing & Payroll" : "Gate Dashboard"} src={url} style={expanded ? { position: "fixed", top: bounds?.top ?? 0, left: 0, right: bounds?.right ?? 0, bottom: 0, width: `calc(100% - ${bounds?.right ?? 0}px)`, height: `calc(100% - ${bounds?.top ?? 0}px)`, border: 0, zIndex: 2147483647 } : path === "/gate/header" ? { position: "fixed", top: bounds?.top, left: bounds?.left, width: bounds?.width, height: 44, border: 0, zIndex: 1000 } : nativeWorkday ? { width: "100%", height: contentHeight ?? "100vh", flexShrink: 0, border: 0, display: "block" } : { width: "100%", flex: 1, border: 0 }} />;
  const sendToday = (type: string, detail: object) => frame.current?.contentWindow?.postMessage({ type, ...detail, channel: voiceChannel }, origin);
  if (nativeWorkday) return <ScrollView testID="work-hub-page-scroll" style={{ flex: 1, backgroundColor: "#3a3d42" }} keyboardShouldPersistTaps="handled">
    {nativeWorkday}
    <View>{iframe}{TodayOverlay && <TodayOverlay key={voiceChannel} slot={todaySlot} channel={voiceChannel}
      onHeight={height => sendToday("work-hub-today-height", { height })}
      onNavigate={href => { const route = embeddedPageRoute(href); if (route) router.push(route as never); else sendToday("work-hub-today-navigate", { href }); }} />}
      {CommunicationsOverlay && <CommunicationsOverlay key={`${voiceChannel}:communications`} slot={communicationsSlot} channel={voiceChannel}
        onHeight={height => sendToday("work-hub-communications-height", { height })}
        onNavigate={href => { const route = embeddedPageRoute(href); if (route) router.push(route as never); else sendToday("work-hub-communications-navigate", { href }); }} />}
      {NativeCard && projectedWorkHubCards.map(card => <NativeCard key={card} card={card} slot={workHubCardSlots[card]} channel={voiceChannel}
        onAction={(id, revision) => sendToday(`work-hub-${card}-action`, { id, revision })} />)}
    </View>
  </ScrollView>;
  return path === "/gate/header" ? <><div ref={anchor} style={{ width: "100%", height: 44 }} />{bounds && createPortal(iframe, document.body)}</> : <>{iframe}{!iosPageLayout && path === "/gate" && <GateOfflineLog key={scope} user={user} pageFailed={false} onRetry={() => { if (frame.current) frame.current.src = url; }} />}</>;
}
