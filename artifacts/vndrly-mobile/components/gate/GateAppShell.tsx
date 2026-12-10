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
import { router, usePathname } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import AdaptiveNavigationShell from "@/components/AdaptiveNavigationShell";
import { GateInsetsContext } from "./GateInsetsContext";
import { SidebarNotificationsContext } from "@/components/SidebarNotificationsContext";
import GateHeaderActions, { GateHeaderActionsProvider } from "./GateHeaderActions";
import GateAskVStatus from "./GateAskVStatus";
import AskVSwipeHeader from "./AskVSwipeHeader";
import { useUnreadNotificationCount } from "@/lib/notificationBadge";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch, logout } from "@/lib/api";
import {
  activeNavigationKey,
  type AppNavigationItem,
} from "@/lib/app-navigation";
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
    { width } = useWindowDimensions(),
    insets = useSafeAreaInsets(),
    path = usePathname(),
    c = useGateCopy();
  const [menu, setMenu] = useState(false);
  const [notificationsOpen,setNotificationsOpen]=useState(false);
  const [mapFullscreen, setMapFullscreen] = useState(false);
  const [mapFullscreenBare, setMapFullscreenBare] = useState(false);
  const changeMapFullscreen = useCallback((expanded: boolean, bare = false) => {
    setMapFullscreen(expanded);
    setMapFullscreenBare(expanded && bare);
  }, []);
  const [fullscreenAskVOpen, setFullscreenAskVOpen] = useState(false);
  const askVPath = nativeAskVContextPath(path);
  const fullscreenGateMap = askVPath === "/mobile/gate-map" || askVPath === "/mobile/gate/map";
  const inUniversity = path.startsWith("/work-hub/library") || path.startsWith("/work-hub/training") || path.startsWith("/work-hub/course");
  const inWorkHub = (path === "/work-hub" || path.startsWith("/work-hub/")) && !inUniversity;
  const inAdmin = ["/vendor-dashboard", "/vendor-company", "/field-employees", "/mapping", "/tickets", "/tracking", "/vendor-catalog", "/gate-admin"].some((page) => path === page || path.startsWith(`${page}/`));
  const hubPreferences = useQuery({
    queryKey: ["work-hub", "preferences", user?.id, activeMembershipId],
    queryFn: () => apiFetch<{ pinned?: string[]; order?: string[] }>("/api/work-hub/preferences"),
    enabled: inWorkHub && !!user,
    staleTime: 60000,
    retry: false,
  });
  useEffect(() => { setMapFullscreen(false); setMapFullscreenBare(false); }, [path]);
  useEffect(() => { if (!mapFullscreen) setFullscreenAskVOpen(false); }, [mapFullscreen]);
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
    item("change-over", GATE_HOME, c("Gate Dashboard", "Panel de acceso"), "grid"),
    item("gate", "/(tabs)/gate", c("Gate", "Acceso"), "log-in"),
    item("gate-map", "/(tabs)/gate-map", c("Gate Map", "Mapa de acceso"), "map-pin"),
    item("gate-history", "/(tabs)/gate-history", c("Gate Log", "Registro de acceso"), "list"),
    item("shift-notes", "/(tabs)/shift-notes", c("Shift Notes", "Notas del turno"), "file-text"),
  ];
  const workHubBaseItems = [
    item("work-hub", "/work-hub", "Work Hub", "briefcase"),
    item("calendar", "/work-hub/calendar", c("Calendar", "Calendario"), "calendar"),
    item("chat", "/work-hub/chat", c("Communications", "Comunicaciones"), "message-square"),
    item("managedCrews", "/work-hub/managed-crews", c("Tasks & Crews", "Tareas y cuadrillas"), "users"),
    item("assets", "/work-hub/assets", c("Inventory", "Inventario"), "package"),
    item("files", "/work-hub/files", c("File Library", "Biblioteca de archivos"), "folder"),
    item("askv", "/work-hub/askv", "AskV", "zap"),
    item("search", "/work-hub/search", c("Search", "Buscar"), "search"),
  ];
  const membershipAdmin = user?.availableMemberships?.some(membership => membership.id === activeMembershipId && membership.role === "admin");
  const office = !!user && (user.role === "admin" || membershipAdmin || ["office", "both"].includes(user.vendorRole ?? ""));
  const admin = user?.role === "admin" || user?.vendorRole === "admin" || membershipAdmin;
  const pinned = new Set(hubPreferences.data?.pinned ?? ["activity", "calendar", "chat", "files", "askv"]);
  const order = hubPreferences.data?.order ?? [];
  const orderedHubItems = [...workHubBaseItems].sort((a, b) => (order.indexOf(a.key === "work-hub" ? "activity" : a.key) < 0 ? 1000 : order.indexOf(a.key === "work-hub" ? "activity" : a.key)) - (order.indexOf(b.key === "work-hub" ? "activity" : b.key) < 0 ? 1000 : order.indexOf(b.key === "work-hub" ? "activity" : b.key)));
  const visibleHubItems = orderedHubItems.filter(entry => office || pinned.has(entry.key === "work-hub" ? "activity" : entry.key));
  const regularHubItems = visibleHubItems.filter(entry => entry.key !== "askv");
  const askvItems = visibleHubItems.filter(entry => entry.key === "askv");
  const activityPosition = regularHubItems.findIndex(entry => entry.key === "work-hub");
  const profileItem = item("profile", "/work-hub/profile", c("Profile", "Perfil"), "user");
  const workHubItems = activityPosition >= 0
    ? [...regularHubItems.slice(0, activityPosition + 1), profileItem, ...regularHubItems.slice(activityPosition + 1), ...askvItems]
    : [...regularHubItems, ...askvItems, profileItem];
  const workHubBottomItems = [...orderedHubItems.filter(entry => pinned.has(entry.key === "work-hub" ? "activity" : entry.key)), profileItem];
  const hubSection = path.startsWith("/work-hub/meeting") || path.startsWith("/work-hub/calls") || path.startsWith("/work-hub/attention") ? "chat"
    : path.startsWith("/work-hub/task") || path.startsWith("/work-hub/my-work") ? "managedCrews"
    : path.startsWith("/work-hub/file") || path.startsWith("/work-hub/record") ? "files"
    : path.startsWith("/work-hub/asset") ? "assets"
    : path.startsWith("/work-hub/search-item") ? "search"
    : path.startsWith("/work-hub/library") || path.startsWith("/work-hub/training") || path.startsWith("/work-hub/course") ? "library"
    : workHubItems.find(entry => entry.href === path || (entry.href !== "/work-hub" && path.startsWith(`${entry.href}/`)))?.key ?? "work-hub";
  const secondary = [
    item("askv", "/(tabs)/askv", "AskV", "zap"),
    ...(admin
      ? [
          item(
            "vendor-dashboard",
            "/vendor-dashboard",
            c("Vendor Dashboard", "Panel del proveedor"),
            "settings",
          ),
          item(
            "vendor-company",
            "/vendor-company",
            c("Vendor Profile", "Perfil del proveedor"),
            "briefcase",
          ),
          item(
            "field-employees",
            "/field-employees",
            c("Employees", "Empleados"),
            "users",
          ),
          item(
            "mapping",
            "/mapping",
            c("Mapping", "Mapeo"),
            "map",
          ),
          item(
            "tickets",
            "/tickets",
            c("Ticket Tracking", "Seguimiento de tickets"),
            "file-text",
          ),
          item(
            "vendor-catalog",
            "/vendor-catalog",
            c("Services & Rates", "Servicios y tarifas"),
            "shopping-bag",
          ),
          item(
            "gate-admin",
            "/gate-admin",
            c("Workflows", "Flujos"),
            "list",
          ),
        ]
      : []),
  ];
  const adminPages = secondary.filter(entry => entry.key !== "askv");
  const universityPages = [item("library", "/work-hub/library", "VNDRLY/U", "book-open")];
  const goToGate = item("go-gate", GATE_HOME, c("Go to Gate", "Ir a Acceso"), "arrow-left");
  const goToAdmin = item("go-admin", "/vendor-dashboard", c("Go to Admin", "Ir a Administración"), "arrow-left");
  const goToWorkHub = item("go-work-hub", "/work-hub", c("Go to Work Hub", "Ir al centro de trabajo"), "arrow-left");
  const goToUniversity = item("go-university", "/work-hub/library", c("Go to VNDRLY/U", "Ir a VNDRLY/U"), "arrow-left");
  const section = inUniversity ? "university" : inAdmin ? "admin" : inWorkHub ? "work-hub" : "gate";
  const sectionPages = section === "university" ? universityPages : section === "admin" ? adminPages : section === "work-hub" ? (width >= 768 ? workHubItems : workHubBottomItems) : primary;
  const sectionSwitches = (section === "work-hub"
    ? [goToGate, goToAdmin, goToUniversity]
    : section === "admin"
      ? [goToGate, goToWorkHub, goToUniversity]
      : section === "gate"
        ? [goToAdmin, goToWorkHub, goToUniversity]
        : [goToGate, goToAdmin, goToWorkHub]).filter(entry => admin || entry.key !== "go-admin");
  const menuChoices = [
    item("askv", "/(tabs)/askv", "AskV", "zap"),
    ...(admin ? [item("menu-admin", "/vendor-dashboard", c("Admin", "Administración"), "settings"), item("menu-workflows", "/gate-admin", c("Workflows", "Flujos"), "list")] : []),
    item("menu-work-hub", "/work-hub", "Work Hub", "briefcase"),
    item("menu-university", "/work-hub/library", "VNDRLY/U", "book-open"),
    item("menu-gate", GATE_HOME, c("Gate", "Acceso"), "log-in"),
  ];
  const activate = (entry: AppNavigationItem) => {
    setMenu(false);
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
    <GateHeaderActionsProvider onMapFullscreenChange={changeMapFullscreen}><AdaptiveNavigationShell
      hideNavigation={mapFullscreen}
      inlineProfile={section === "work-hub"}
      activeKey={section === "university" ? "library" : section === "work-hub" ? hubSection : activeNavigationKey(path)}
      bottomInset={insets.bottom}
      gateVoiceActive={false}
      items={width >= 768 ? [...sectionPages, ...sectionSwitches] : sectionPages}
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
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={c("Open workspace menu", "Abrir menú")}
            onPress={() => setMenu(true)}
            style={{
              minHeight: 44,
              flexDirection: "row",
              alignItems: "center",
              gap: 9,
              flexShrink: 1,
            }}
          >
            <Feather name="menu" size={22} color="#ececec" />
            <Text numberOfLines={1} style={[gateStyle.text, { flexShrink: 1 }]}>{section === "work-hub" ? "Work Hub" : section === "admin" ? c("Admin", "Administración") : section === "university" ? "VNDRLY/U" : "VNDRLY Gate"}</Text>
          </Pressable>
          <GateHeaderActions
            count={count}
            onNotifications={() => setNotificationsOpen(true)}
          />
        </AskVSwipeHeader>
      )}
      <GateInsetsContext.Provider value={width < 768}>
        {mapFullscreen && <StatusBar hidden={false} barStyle="light-content" />}
        {!mapFullscreen && !path.endsWith("/askv") && <GateAskVStatus gatePage={isGateVoicePage(nativeAskVContextPath(path))} pagePath={path} topInset={0} hidePtt={iosPageLayout && /(?:^|\/)(?:change-over|gate|gate-map|gate-history|shift-notes|work-hub|work-hub\/calendar|work-hub\/chat|work-hub\/managed-crews|work-hub\/files|work-hub\/assets|work-hub\/search|vendor-dashboard|vendor-company|field-employees|mapping|tickets|tracking(?:\/[1-9]\d*)?|vendor-catalog|gate-admin)\/?$/.test(path)} />}
        <SidebarNotificationsContext.Provider value={true}>
          <View testID="gate-fullscreen-host" style={{ flex: 1,
            // Paint the native safe areas too: transparent insets expose the page artwork.
            backgroundColor: mapFullscreen ? "#242426" : undefined,
            paddingTop: mapFullscreen ? insets.top : 0, paddingBottom: mapFullscreen ? insets.bottom : 0,
            paddingLeft: mapFullscreen ? insets.left : 0, paddingRight: mapFullscreen ? insets.right : 0,
            ...(mapFullscreen && (Platform.OS === "ios" || mapFullscreenBare) ? { position: "absolute" as const, top: 0, bottom: 0, left: 0, right: 0, zIndex: 10 } : null),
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
