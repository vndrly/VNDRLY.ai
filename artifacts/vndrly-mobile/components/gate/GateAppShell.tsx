import {workspaceForPath,workspaceMenuKey} from "@/lib/workspace-identity";
import { ModalPressable as Pressable } from "@/components/ModalDraft";
import DismissibleModal from "@/components/DismissibleModal";
import { useGateConnection } from "@/hooks/use-gate-connection";
import React, { lazy, Suspense, useCallback, useState, useEffect } from "react";
import {
  ScrollView,
  Platform,
  StatusBar,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { router, usePathname, useLocalSearchParams } from "expo-router";
import {openLibraryAssignments, openLibraryCertifications} from '@/lib/library-tab-navigation';
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import AdaptiveNavigationShell from "@/components/AdaptiveNavigationShell";
import { GateInsetsContext } from "./GateInsetsContext";
import { SidebarNotificationsContext } from "@/components/SidebarNotificationsContext";
import SectionHeaderControls,{SectionDropdown} from "./SectionHeaderControls";
import GateHeaderActions, { GateHeaderActionsProvider } from "./GateHeaderActions";
import GateAskVStatus from "./GateAskVStatus";
import AskVSwipeHeader from "./AskVSwipeHeader";
import { subscribeAskVWindow, askVWindowClosed } from "./askv-window";
import { useUnreadNotificationCount } from "@/lib/notificationBadge";
import { useAuth } from "@/hooks/use-auth";
import { logout } from "@/lib/api";
import {
  activeNavigationKey,
  type AppNavigationItem,
} from "@/lib/app-navigation";
import { vendorAdminNavigation } from "@/lib/vendor-admin-navigation";
import { isGateReleasePath, GATE_HOME } from "@/lib/gate-release";
import { nativeAskVContextPath } from "@/lib/askv-context-path";
import { iosPageLayout } from "@/lib/ios-page-layout";
import { isGateVoicePage } from "@workspace/gate-booth";
import { GateCard, GateRow, gateStyle, useGateCopy } from "./GateChrome";
const NativeNotificationsPopup=lazy(()=>import("@/components/NativeNotificationsPopup"));
export default function GateAppShell({
  children,
}: {
  children: React.ReactNode;
}) {
  useGateConnection();
  const { user, activeMembershipId } = useAuth(),
    { width, height } = useWindowDimensions(),
    insets = useSafeAreaInsets(),
    path = usePathname(),
    c = useGateCopy();
  const [menu, setMenu] = useState(false);
  const [notificationsOpen,setNotificationsOpen]=useState(false);
  const [mapFullscreen, setMapFullscreen] = useState(false);
  const [mapFullscreenBare, setMapFullscreenBare] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const toggleExpanded = useCallback((next?: boolean) => {
    setExpanded(previous => next ?? !previous);
    setMapFullscreen(previous => next ?? !previous);
  }, []);
  const changeMapFullscreen = useCallback((next: boolean, bare = false) => {
    toggleExpanded(next);
    setMapFullscreenBare(next && bare);
  }, [toggleExpanded]);
  const [fullscreenAskVOpen, setFullscreenAskVOpen] = useState(false);
  const portraitSwitcher=(Platform.OS === "ios" || Platform.OS === "web") && height >= width;
  const askVPath = nativeAskVContextPath(path);
  const fullscreenGateMap = askVPath === "/mobile/gate-map" || askVPath === "/mobile/gate/map";
  const { section: adminSection } = useLocalSearchParams<{section?: string}>();
  useEffect(() => { setExpanded(false); setMapFullscreen(false); setMapFullscreenBare(false); }, [path]);
  useEffect(() => { if (!mapFullscreen) setFullscreenAskVOpen(false); }, [mapFullscreen]);
  useEffect(() => subscribeAskVWindow(() => { if (askVWindowClosed()) setFullscreenAskVOpen(false); }), []);
  const count = useUnreadNotificationCount(Boolean(user));
  const allowed =
    isGateReleasePath(path) || ["/login", "/activate-account"].includes(path);
  useEffect(() => {
    if (user?.mustChangePassword && path !== "/gate-password")
      router.replace("/gate-password" as never);
    else if (user && user.role !== "guest" && !allowed)
      router.replace(GATE_HOME);
  }, [allowed, user?.id, user?.mustChangePassword, path]);
  const item = (
    key: string,
    href: string,
    label: string,
    icon: string,
  ): AppNavigationItem => ({ key, href, label, icon, kind: "standard" });
  const primary = [
    item("gate", "/(tabs)/site-security", c("SiteCom", "SiteCom"), "eye"),
  ];
  const workHubItems = [
    item("work-hub", "/work-hub", c("Work Hub", "Panel del centro de trabajo"), "briefcase"),
    item("profile", "/work-hub/profile", c("Profile", "Perfil"), "user"),
    item("calendar", "/work-hub/calendar", c("Calendar", "Calendario"), "calendar"),
    item("chat", "/work-hub/chat", c("Communications", "Comunicaciones"), "message-square"),
    item("managedCrews", "/work-hub/managed-crews", c("Tasks & Crews", "Tareas y cuadrillas"), "users"),
    item("assets", "/work-hub/assets", c("Inventory", "Inventario"), "package"),
    item("files", "/work-hub/files", c("File Library", "Biblioteca de archivos"), "folder"),
    item("askv", "/work-hub/askv", "AskV", "zap"),
    item("search", "/work-hub/search", c("Search", "Buscar"), "search"),
  ];
  const membershipAdmin = user?.availableMemberships?.some(membership => membership.id === activeMembershipId && membership.role === "admin");
  const admin = user?.role === "admin" || user?.vendorRole === "admin" || membershipAdmin;
  const hubSection = path.startsWith("/work-hub/meeting") || path.startsWith("/work-hub/calls") || path.startsWith("/work-hub/attention") ? "chat"
    : path.startsWith("/work-hub/task") || path.startsWith("/work-hub/my-work") ? "managedCrews"
    : path.startsWith("/work-hub/file") || path.startsWith("/work-hub/record") ? "files"
    : path.startsWith("/work-hub/asset") ? "assets"
    : path.startsWith("/work-hub/search-item") ? "search"
    : path.startsWith("/work-hub/library") || path.startsWith("/work-hub/training") || path.startsWith("/work-hub/course") ? "library"
    : workHubItems.find(entry => entry.href === path || (entry.href !== "/work-hub" && path.startsWith(`${entry.href}/`)))?.key ?? "work-hub";
  const membership = user?.availableMemberships?.find(entry => entry.id === (activeMembershipId ?? user?.activeMembershipId));
  const vendorId = membership?.orgType === "vendor" ? membership.orgId : user?.vendorId;
  const office = user?.role === "admin" || membershipAdmin || ["office", "both"].includes(user?.vendorRole ?? "");
  const adminPages = vendorAdminNavigation({admin:!!admin,office:!!office,vendorId,c});
  const universityPages = [
    item("library", "/work-hub/library", "VNDRLY/U", "book-open"),
    item("certifications", "/work-hub/library?tab=bundles", c("Certifications", "Certificaciones"), "award"),
    item("my-assignments", "/work-hub/library?tab=assignments", c("Assignments", "Asignaciones"), "clipboard"),
  ];
  const section = workspaceForPath(path);
  const sectionPages = section === "askv" ? [item("askv", "/(tabs)/askv", "Ask V", "zap")] : section === "university" ? universityPages : section === "admin" ? adminPages : section === "work-hub" ? workHubItems : primary;
  const sectionSwitches: AppNavigationItem[] = [];
  const menuChoices = [
    item("menu-work-hub", "/work-hub", "Work Hub", "briefcase"),
    item("menu-gate", GATE_HOME, c("SiteCom", "SiteCom"), "eye"),
    ...(admin ? [item("menu-admin", "/vendor-dashboard", c("Admin", "Administración"), "settings"), item("menu-workflows", "/gate-admin", c("Workflows", "Flujos"), "list")] : []),
    item("menu-university", "/work-hub/library", "VNDRLY/U", "book-open"),
    item("askv", "/(tabs)/askv", "Ask V", "zap"),
  ];
  const activate = (entry: AppNavigationItem) => {
    setMenu(false);
    if (entry.key === "certifications" || entry.key === "menu-certifications") {
      openLibraryCertifications(href => router.push(href as never), path.startsWith("/work-hub/library"));
      return;
    }
    if (entry.key === "my-assignments" || entry.key === "menu-my-assignments") {
      openLibraryAssignments(href => router.push(href as never), path.startsWith("/work-hub/library"));
      return;
    }
    router.push(entry.href as never);
  };
  const signOut = async () => {
    await logout();
    router.replace("/login");
  };
  if (user?.mustChangePassword)
    return path === "/gate-password" ? <>{children}</> : null;
  if (!allowed) return null;
  return (
    <GateHeaderActionsProvider onMapFullscreenChange={changeMapFullscreen} mapFullscreen={mapFullscreen && !mapFullscreenBare}><AdaptiveNavigationShell
      hideNavigation={mapFullscreen || expanded}
      inlineProfile={section === "work-hub"}
      headerSwitcher={width >= 768 ? <SectionDropdown compact label={c("Open workspace menu", "Abrir menú")} items={menuChoices} activeKey={workspaceMenuKey(section)} onSelect={activate}/> : undefined}
      sidebarItemGap={section === "university" || section === "admin" ? 0 : undefined}
      activeKey={section === "university" ? "library" : section === "work-hub" ? hubSection : path === "/billing-payroll" ? (adminSection === "payroll" ? "payroll" : "billing") : path === "/vendor-admin" && ["analytics", "reports"].includes(adminSection ?? "") ? adminSection! : activeNavigationKey(path)}
      bottomInset={insets.bottom}
      gateVoiceActive={false}
      items={[...sectionPages, ...sectionSwitches]}
      width={width}
      userName={user?.displayName ?? undefined}
      notificationCount={count}
      onOpenNotifications={() => setNotificationsOpen(true)}
      onActivate={activate}
      onSignOut={signOut}
    >
      {width < 768 && !mapFullscreen && (
        <AskVSwipeHeader
          style={{
            paddingTop: insets.top,
            paddingHorizontal: 16,
            backgroundColor: "#242426",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <SectionHeaderControls
            title={section === "askv" ? "Ask V" : section === "work-hub" ? "Work Hub" : section === "admin" ? c("Admin", "Administración") : section === "university" ? "VNDRLY/U" : "SiteCom"}
            menuLabel={c("Open workspace menu", "Abrir menú")} onOpenMenu={()=>setMenu(true)} textStyle={gateStyle.text}
            actions={<GateHeaderActions count={count} onNotifications={()=>setNotificationsOpen(true)}/>}/>

        </AskVSwipeHeader>
      )}
      <GateInsetsContext.Provider value={width < 768}>
        {mapFullscreen && <StatusBar hidden barStyle="light-content" />}
        {!mapFullscreen && !path.endsWith("/askv") && <GateAskVStatus gatePage={isGateVoicePage(nativeAskVContextPath(path))} pagePath={path} topInset={0} hidePtt={iosPageLayout && /(?:^|\/)(?:change-over|site-security|gate|gate-map|gate-history|shift-notes|work-hub|work-hub\/calendar|work-hub\/chat|work-hub\/managed-crews|work-hub\/files|work-hub\/assets|work-hub\/search|vendor-dashboard|vendor-company|field-employees|mapping|tickets|tracking(?:\/[1-9]\d*)?|vendor-catalog|gate-admin)\/?$/.test(path)} />}
        <SidebarNotificationsContext.Provider value={true}>
          <View testID="gate-fullscreen-host" style={{ flex: 1,
            // Paint the native safe areas too: transparent insets expose the page artwork.
            backgroundColor: mapFullscreen ? "#242426" : undefined,
            paddingTop: 0, paddingBottom: 0,
            paddingLeft: 0, paddingRight: 0,
            ...(mapFullscreen && (iosPageLayout || mapFullscreenBare) ? { position: "absolute" as const, top: 0, bottom: 0, left: 0, right: 0, zIndex: 10 } : null),
          }}>
            {mapFullscreen && !mapFullscreenBare && <View testID="gate-fullscreen-askv">
              <AskVSwipeHeader style={{ backgroundColor: "#242426", minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", paddingHorizontal: 10, gap: 8 }}>
                <GateHeaderActions count={count} voiceOnly />
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: fullscreenAskVOpen }}
                  onPress={() => setFullscreenAskVOpen(open => !open)}
                  style={{ minHeight: 44, paddingHorizontal: 8, justifyContent: "center" }}>
                  <Text style={{ color: "#f5f5f5" }}>{fullscreenAskVOpen ? c("Hide Ask V panel", "Ocultar panel de Ask V") : c("Show Ask V panel", "Mostrar panel de Ask V")}</Text>
                </Pressable>
              </AskVSwipeHeader>
            </View>}
            {mapFullscreen && fullscreenAskVOpen && !path.endsWith("/askv") && (
              fullscreenGateMap ? <GateAskVStatus gatePage={false} pagePath={path} topInset={0} fullscreenDrawer onCollapse={() => setFullscreenAskVOpen(false)} /> :
              <ScrollView style={{ flexGrow: 0, maxHeight: "30%" }} keyboardShouldPersistTaps="handled">
                <GateAskVStatus gatePage={isGateVoicePage(nativeAskVContextPath(path))} pagePath={path} topInset={0} onCollapse={() => setFullscreenAskVOpen(false)} />
              </ScrollView>
            )}
            {children}</View>
        </SidebarNotificationsContext.Provider>
      </GateInsetsContext.Provider>
      {notificationsOpen&&<Suspense fallback={null}><NativeNotificationsPopup visible onClose={()=>setNotificationsOpen(false)}/></Suspense>}
      <DismissibleModal dismissLabel="close"
        visible={menu}
        transparent
        animationType="slide"
        onRequestClose={() => setMenu(false)}
      >
        <View
          style={{
            flex: 1,
            justifyContent: "flex-end",
            backgroundColor: "#0009",
          }}
        >
          <ScrollView
            style={{
              maxHeight: "85%",
              backgroundColor: "#3a3d42",
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
            }}
            contentContainerStyle={{
              padding: 20,
              paddingBottom: Math.max(insets.bottom, 20),
              gap: 12,
            }}
          >
            <GateCard title={c("Choose Operational Section", "Elegir sección operativa")} icon="menu">
              {portraitSwitcher && <View testID="navigation-pane-section-dropdown"><SectionDropdown label={c("Open workspace menu", "Abrir menú")} items={menuChoices} activeKey={workspaceMenuKey(section)} onSelect={activate}/></View>}
              {menuChoices.map((entry) => (
                <GateRow
                  key={entry.key}
                  label={entry.label}
                  icon={entry.icon as never}
                  onPress={() => activate(entry)}
                />
              ))}
              <GateRow
                label={c("Close menu", "Cerrar menú")}
                icon="x"
                onPress={() => setMenu(false)}
              />
            </GateCard>
          </ScrollView>
        </View>
      </DismissibleModal>
    </AdaptiveNavigationShell></GateHeaderActionsProvider>
  );
}
