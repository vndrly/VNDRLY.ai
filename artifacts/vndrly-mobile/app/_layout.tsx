import GateAppShell from "@/components/gate/GateAppShell";
import { NativeAutoflowsProvider } from "@/components/work-hub/NativeAutoflows";
import FirstLoginLanguage from "@/components/FirstLoginLanguage";
import { isFleetPushNotification } from "@/lib/fleet-push-notification";
import { takeGateHandoffDestination } from "@/lib/gate-handoff-return";
import { gateReleaseDestination } from "@/lib/gate-release";
import { startNativeOperationsRuntime } from "@/lib/native-operations-runtime";
import "@/lib/fast-pass";
import { nativeRequestRoute } from "@/lib/native-operations-policy";
import "react-native-gesture-handler";

import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from "@expo-google-fonts/inter";
import {
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { Slot, router, usePathname, useSegments } from "expo-router";
import {
  rememberMeetingDestination,
  pendingMeetingDestination,
  clearMeetingDestination,
} from "@/lib/meeting-link-return";
import * as Notifications from "expo-notifications";
import {
  handleNotificationAction,
  NOTIFICATION_ACTIONS,
} from "@/lib/notification-actions";
import * as SplashScreen from "expo-splash-screen";
import React, { useEffect, useMemo, useState } from "react";
import { ThemeProvider, useTheme } from "@react-navigation/native";
import { Appearance, Platform } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ErrorBoundary } from "@/components/ErrorBoundary";
import SafeKeyboardProvider from "@/components/SafeKeyboardProvider";
import SplashLogo from "@/components/SplashLogo";
import { AuthProvider, useAuth } from "@/hooks/use-auth";
import { AskVVoiceProvider } from "@/hooks/use-askv-voice-session";
import { BrandProvider, useBrand } from "@/hooks/use-brand";
import ContextPickerModal from "@/components/ContextPickerModal";
import AskVVoiceIndicator from "@/components/AskVVoiceIndicator";

import { subscribeAskVDataChanged } from "@/lib/askv-client-tools";
import { initApi } from "@/lib/api";
import VndrlyPageBackground, { VNDRLY_PAGE_BACKGROUND } from "@/components/VndrlyPageBackground";
import { MeetingCompanionProvider } from "@/components/MeetingCompanionProvider";
import { NativeCallCompanionProvider } from "@/components/NativeCallCompanion";
import {
  getCachedToken,
  getToken,
  isTokenCacheReady,
  subscribeToken,
  getUser,
  captureAuthScope,
  isAuthScopeCurrent,
} from "@/lib/auth";

import {
  getDeviceConsentStatus,
  isConsentDeclined,
} from "@/lib/locationConsent";
import {
  startLiveLocationReporter,
  stopLiveLocationReporter,
} from "@/lib/liveLocationReporter";
import { useWorkHubDevicePresence } from "@/hooks/use-work-hub-device-presence";
import { ensureNotificationSoundLifecycle } from "@/lib/notificationSounds";
import { syncAppIconBadge } from "@/lib/notificationBadge";
import {
  notificationIdFromPushData,
  routeForPushData,
} from "@/lib/pushDeepLinks";
import { registerForPushNotifications } from "@/lib/push";
import { initSentry, setSentryUser, wrapRoot } from "@/lib/sentry";
import { SPLASH_MIN_DURATION_MS } from "@/lib/splash-assets";
import "@/lib/push";
import "@/lib/i18n";

void SplashScreen.preventAutoHideAsync().catch(() => undefined);
initSentry();
initApi();

/** Never leave the splash spinner up forever if SecureStore/keychain stalls. */
const AUTH_BOOTSTRAP_TIMEOUT_MS = 8000;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false },
  },
  queryCache: new QueryCache({
    onError: (err) => {
      if (__DEV__)
        console.warn("[query]", err instanceof Error ? err.message : err);
    },
  }),
  mutationCache: new MutationCache({
    onError: (err) => {
      if (__DEV__)
        console.warn("[mutation]", err instanceof Error ? err.message : err);
    },
  }),
});

const AuthScreenReadyContext = React.createContext(false);

function AuthScreenLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const startupBrand = useBrand();
  const ready = React.useContext(AuthScreenReadyContext);
  if (!ready) return <SplashLogo />;
  if (user && user.role !== "guest") {
    if (startupBrand.startupError) throw startupBrand.startupError;
    if (startupBrand.isLoading) return <SplashLogo />;
  }
  return user && user.role !== "guest" ? <GateAppShell>{children}</GateAppShell> : <>{children}</>;
}

// Slot forwards navigation-builder options. Keep the navigator itself mounted
// while applying authenticated chrome inside each screen's navigation boundary.
const RootSlot = Slot as React.ComponentType<React.ComponentProps<typeof Slot> & {
  screenLayout: (props: { children: React.ReactNode }) => React.ReactNode;
}>;

function AuthGate() {
  const { user: sessionUser, isLoading: sessionLoading } = useAuth();
  useEffect(
    () =>
      subscribeAskVDataChanged(() => {
        void queryClient.invalidateQueries();
      }),
    [],
  );
  const segments = useSegments();
  const pathname = usePathname();
  const [checked, setChecked] = useState(isTokenCacheReady());
  const [hasToken, setHasToken] = useState(!!getCachedToken());
  const hasAuth = hasToken && !!sessionUser;
  const role = sessionUser?.role ?? null;
  const [minSplashElapsed, setMinSplashElapsed] = useState(false);
  useWorkHubDevicePresence(pathname, checked && hasAuth && role !== "guest");

  useEffect(() => {
    const timer = setTimeout(
      () => setMinSplashElapsed(true),
      SPLASH_MIN_DURATION_MS,
    );
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (checked) return;
    const timeout = setTimeout(() => {
      // Never force-logout on slow SecureStore — only stop blocking the UI.
      setChecked(true);
    }, AUTH_BOOTSTRAP_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [checked]);

  useEffect(() => {
    let cancelled = false;
    // Tag crash reports with the active user. username doubles as email
    // contact in this app.
    const tagUser = (u: Awaited<ReturnType<typeof getUser>>) =>
      setSentryUser(
        u
          ? {
              id: u.id,
              username: u.username ?? null,
              email: u.username ?? null,
            }
          : null,
      );
    if (!isTokenCacheReady()) {
      (async () => {
        const t = await getToken();
        const u = await getUser();
        if (!cancelled) {
          setHasToken(!!t);
          setChecked(true);
          tagUser(u);
        }
      })();
    } else {
      (async () => {
        const u = await getUser();
        if (!cancelled) {
          tagUser(u);
        }
      })();
    }
    const unsub = subscribeToken(async (t) => {
      const u = t ? await getUser() : null;
      setHasToken(!!t);
      setChecked(true);
      tagUser(u);
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!checked || sessionLoading) return;
    let cancelled = false;
    const seg0 = segments[0] as string | undefined;
    const inLogin = seg0 === "login";
    const inGuestLogin = seg0 === "guest-login";
    const inActivation = seg0 === "activate-account";
    const inOnboarding = seg0 === "onboarding";
    const inGuestStack = seg0 === "visitor-checkin";
    if (!hasAuth) {
      rememberMeetingDestination(pathname);
      if (!inLogin && !inGuestLogin && !inActivation && !inOnboarding)
        router.replace("/login");
      return;
    }
    (async () => {
      const routeUser = await getUser().catch(() => null);
      if (cancelled) return;
      if (routeUser?.mustChangePassword) {
        if (pathname !== "/gate-password")
          router.replace("/gate-password" as never);
        return;
      }
      const meetingDestination = pendingMeetingDestination();
      if (meetingDestination && pathname === meetingDestination)
        clearMeetingDestination();
      if (role === "guest") {
        if (!inGuestStack) router.replace("/visitor-checkin");
      } else if (inLogin || inGuestLogin || inGuestStack) {
        clearMeetingDestination();
        takeGateHandoffDestination();
        router.replace("/work-hub");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [checked, sessionLoading, hasAuth, role, segments]);

  // After the user is authenticated, gate location consent and start the
  // live-location reporter when consent is active.
  useEffect(() => {
    if (!checked || !hasAuth || role === "guest") {
      stopLiveLocationReporter();
      return;
    }
    let cancelled = false;
    (async () => {
      const user = await getUser();
      if (cancelled || !user) return;
      if (user.role !== "field_employee") return;
      const consent = await getDeviceConsentStatus();
      if (cancelled) return;
      if (consent === "unavailable") {
        stopLiveLocationReporter();
        return;
      }
      if (consent === "accepted") {
        startLiveLocationReporter();
        return;
      }
      // Gate entry remains available without optional continuous tracking.
      // Consent is requested from Profile or the device workflow that needs it.
      stopLiveLocationReporter();
    })();
    return () => {
      cancelled = true;
    };
  }, [checked, hasAuth, role, segments]);

  // Deep-link from push notifications: route by payload.type / link.
  useEffect(() => {
    if (!checked || !hasAuth) return;
    let stopped = false;
    let cleanup: (() => void) | undefined;
    void startNativeOperationsRuntime()
      .then((value) => {
        if (stopped) value();
        else cleanup = value;
      })
      .catch(() => undefined);
    return () => {
      stopped = true;
      cleanup?.();
    };
  }, [checked, hasAuth]);
  useEffect(() => {
    if (!checked || !hasAuth) return;
    if (Platform.OS === "web") return;
    let active = true;

    async function handlePushOpen(data: unknown, action?: string) {
      if (
        data &&
        typeof data === "object" &&
        "type" in data &&
        [
          "native_operation",
          "native_operations_request",
          "native_photo_request",
          "native_location_request",
        ].includes(String(data.type))
      ) {
        const path = nativeRequestRoute(
          "nativeRequestId" in data
            ? data.nativeRequestId
            : "requestId" in data
              ? data.requestId
              : null,
        );
        if (path && action === NOTIFICATION_ACTIONS.acknowledge) {
          const id =
            "nativeRequestId" in data
              ? data.nativeRequestId
              : "requestId" in data
                ? data.requestId
                : null;
          const scope = captureAuthScope();
          try {
            await import("@/lib/api").then(({ apiFetch }) =>
              apiFetch(
                `/api/native-operations/requests/${id}/acknowledge`,
                { method: "POST", body: "{}" },
                scope,
              ),
            );
          } catch {
            if (active) router.push(path as never);
            return;
          }
          if (!isAuthScopeCurrent(scope)) return;
        }
        if (path && active) router.push(path as never);
        return;
      }
      const canonicalAction =
        action && action !== Notifications.DEFAULT_ACTION_IDENTIFIER
          ? action
          : notificationIdFromPushData(data)
            ? NOTIFICATION_ACTIONS.open
            : null;
      if (canonicalAction) {
        if (!active) return;
        const scope = captureAuthScope();
        if (
          !Object.values(NOTIFICATION_ACTIONS).some(
            (value) => value === canonicalAction,
          )
        )
          return;
        const result = await handleNotificationAction(
          canonicalAction,
          data,
          router,
        );
        if (!active || !isAuthScopeCurrent(scope)) return;
        if (result !== "handled") router.push("/notifications" as never);
        void syncAppIconBadge();
        return;
      }
      if (isFleetPushNotification(data)) {
        router.push("/notifications" as never);
        void syncAppIconBadge();
        return;
      }
      const route = routeForPushData(data);
      if (route.type === "route") {
        router.push(gateReleaseDestination(route.path) as never);
      }
      void syncAppIconBadge();
    }

    const sub = Notifications.addNotificationResponseReceivedListener(
      (resp) => {
        void handlePushOpen(
          resp.notification.request.content.data,
          resp.actionIdentifier,
        );
      },
    );
    void Notifications.getLastNotificationResponseAsync().then((resp) => {
      if (!resp) return;
      void handlePushOpen(
        resp.notification.request.content.data,
        resp.actionIdentifier,
      );
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, [checked, hasAuth]);

  // Register push token for any authenticated role (not only Home tab).
  useEffect(() => {
    if (!checked || !hasAuth || role === "guest") return;
    registerForPushNotifications().catch(() => undefined);
    void syncAppIconBadge();
  }, [checked, hasAuth, role]);

  // Stop in-app bell tolling when the user backgrounds the app (push
  // sound takes over) or when the sound lifecycle hook cleans up.
  useEffect(() => ensureNotificationSoundLifecycle(), []);

  const skipWorkHubSplash = (Platform.OS === "ios" || (__DEV__ && Platform.OS === "web"))
    && ["/work-hub", "/work-hub/managed-crews", "/work-hub/files", "/work-hub/assets", "/work-hub/search", "/work-hub/library"].includes(pathname) && hasAuth;
  const publicScreen = ["login", "guest-login", "activate-account", "onboarding"].includes(segments[0] ?? "");
  const screenReady = checked && !sessionLoading && (hasAuth || publicScreen) && (minSplashElapsed || skipWorkHubSplash);
  return (
    <AuthScreenReadyContext.Provider value={screenReady}>
    <RootSlot screenLayout={AuthScreenLayout} />
    </AuthScreenReadyContext.Provider>
  );
}

function RootLayout() {
  const navigationTheme = useTheme();
  const pageTheme = useMemo(() => ({
    ...navigationTheme,
    // The shared native backdrop owns the entire page, including the area
    // below short content. Scene defaults must not paint another color over it.
    colors: { ...navigationTheme.colors, background: "transparent" },
  }), [navigationTheme]);
  useEffect(() => {
    if (Platform.OS !== "web") Appearance.setColorScheme("dark");
  }, []);

  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      void SplashScreen.hideAsync().catch(() => undefined);
    }
  }, [fontsLoaded, fontError]);

  return (
    <ThemeProvider value={pageTheme}>
    <SafeAreaProvider style={{ backgroundColor: VNDRLY_PAGE_BACKGROUND }}>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <AskVVoiceProvider>
              <BrandProvider>
                <GestureHandlerRootView style={{ flex: 1 }}>
                  <NativeAutoflowsProvider>
                  <SafeKeyboardProvider>
                    <VndrlyPageBackground>
                      <MeetingCompanionProvider>
                        <NativeCallCompanionProvider>
                          <AuthGate />
                          <ContextPickerModal />
                          <FirstLoginLanguage />
                        </NativeCallCompanionProvider>
                      </MeetingCompanionProvider>
                    </VndrlyPageBackground>
                  </SafeKeyboardProvider>
                  </NativeAutoflowsProvider>
                </GestureHandlerRootView>
              </BrandProvider>
            </AskVVoiceProvider>
          </AuthProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
    </ThemeProvider>
  );
}

export default wrapRoot(RootLayout);
