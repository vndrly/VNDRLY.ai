import path from "node:path";
import Module from "node:module";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/components/gate/GateAppShell", () => ({ default: ({ children }: React.PropsWithChildren) => <div data-testid="authenticated-shell">{children}</div> }));
vi.mock("@/components/work-hub/NativeAutoflows", () => ({ NativeAutoflowsProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/lib/notificationBadge", () => ({ useUnreadNotificationCount: () => 0, syncAppIconBadge: vi.fn() }));
// This shell test exercises layout, not native task/storage registration.
// Dedicated Fleet module tests cover the real account and permission callbacks.
vi.mock("@/lib/fleet-background-location-native", () => ({}));
vi.mock("@/lib/fleet-evidence-device-native", () => ({}));
vi.mock("@/lib/native-operations-runtime", () => ({ startNativeOperationsRuntime: vi.fn(async () => () => undefined) }));

// Task #186 originally proved ActiveOrgIndicator was wired into the
// native Expo Router header. The mobile shell no longer uses a root
// Stack/Tab header because that extra chrome layer was the source of
// the white background overlay. This structural test now pins that
// shell shape: root and tab layouts must render Slot-based content
// without reintroducing a Stack/Tabs wrapper.

const ASSETS_ROOT = path.resolve(__dirname, "..", "..");
const _Module = Module as unknown as {
  _resolveFilename: (
    request: string,
    parent: NodeModule,
    ...rest: unknown[]
  ) => string;
  _extensions: Record<string, (m: { exports: unknown }, f: string) => void>;
};
const origResolve = _Module._resolveFilename.bind(_Module);
_Module._resolveFilename = (request, parent, ...rest) => {
  if (request.startsWith("@/")) {
    return path.join(ASSETS_ROOT, request.slice(2));
  }
  return origResolve(request, parent, ...rest);
};
_Module._extensions[".png"] = (m, filename) => {
  m.exports = filename;
};

const { tabsCalls, stackCalls, authView, brandView, replaceRoute, slotLifetime } = vi.hoisted(() => ({
  tabsCalls: [] as Array<{ screenOptions?: Record<string, unknown> }>,
  stackCalls: [] as Array<{ screenOptions?: Record<string, unknown> }>,
  authView: { user: { id: 1, role: "field_employee" } as { id: number; role: string } | null, isLoading: false },
  replaceRoute: vi.fn(),
  brandView: { isLoading: false },
  slotLifetime: { mounts: 0, unmounts: 0 },
}));

vi.mock("expo-router", () => {
  const ReactLib = require("react");
  const Tabs = (props: { screenOptions?: Record<string, unknown> }) => {
    tabsCalls.push({ screenOptions: props.screenOptions });
    return null;
  };
  Tabs.Screen = (() => null) as unknown as React.FC<unknown>;
  const Stack = (props: { screenOptions?: Record<string, unknown> }) => {
    stackCalls.push({ screenOptions: props.screenOptions });
    return null;
  };
  Stack.Screen = (() => null) as unknown as React.FC<unknown>;
  const useFocusEffect = (cb: () => void | (() => void)) => {
    const ReactLib = require("react");
    ReactLib.useEffect(() => {
      const cleanup = cb();
      return typeof cleanup === "function" ? cleanup : undefined;
    }, [cb]);
  };
  const Slot = ({ screenLayout }: { screenLayout?: React.ComponentType<React.PropsWithChildren> }) => {
    ReactLib.useEffect(() => { slotLifetime.mounts += 1; return () => { slotLifetime.unmounts += 1; }; }, []);
    const content = ReactLib.createElement("div", { "data-testid": "router-slot" });
    return screenLayout ? ReactLib.createElement(screenLayout, null, content) : content;
  };
  return {
    Tabs,
    Stack,
    Slot,
    router: { push: vi.fn(), replace: replaceRoute, back: vi.fn() },
    useFocusEffect,
    usePathname: () => "/work-hub",
    useSegments: () => [],
  };
});

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

vi.mock("@expo/vector-icons", () => ({ Feather: () => null }));

// Navigation's native CommonJS dependencies load Flow source outside Vite's
// react-native-web alias. Keep this shell test on its theme-provider boundary.
vi.mock("@react-navigation/native", () => ({
  ThemeProvider: ({ children }: { children?: React.ReactNode }) => children,
  useTheme: () => ({ dark: false, colors: { background: "#fff" } }),
}));

// The real shell and sidebar stay mounted below. Only the native SVG renderer
// used by the sidebar artwork needs a jsdom boundary: its CommonJS entrypoint
// loads React Native's Flow source outside Vite's react-native-web alias.
vi.mock("react-native-svg", () => ({
  Defs: ({ children }: { children?: React.ReactNode }) => children,
  LinearGradient: ({ children }: { children?: React.ReactNode }) => children,
  Rect: () => null,
  Stop: () => null,
  Svg: ({ children }: { children?: React.ReactNode }) => children,
  SvgXml: () => null,
}));

vi.mock("@/hooks/useColors", () => ({
  useColors: () => ({
    background: "#fff",
    foreground: "#000",
    card: "#f5f5f5",
    border: "#ccc",
    primary: "#f59e0b",
    primaryForeground: "#fff",
    accent: "#fef3c7",
    accentForeground: "#92400e",
    mutedForeground: "#666",
    destructive: "#dc2626",
    muted: "#e5e5e5",
  }),
}));

vi.mock("@/lib/tabBadges", () => ({
  useTabBadges: () => ({ home: 0, schedule: 0 }),
}));

vi.mock("@/hooks/use-askv-voice-session", () => ({
  AskVVoiceProvider: ({ children }: { children: React.ReactNode }) => children,
  useAskVVoiceSession: () => ({
    state: "stopped",
    muted: false,
    startConversation: async () => undefined,
    stop: () => undefined,
    setMuted: () => undefined,
  }),
}));

vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({
    user: authView.user,
    isLoading: authView.isLoading,
    availableMemberships: [
      { id: 1, orgType: "vendor", orgName: "Acme Vendor" },
      { id: 2, orgType: "partner", orgName: "Globex Partner" },
    ],
    activeMembership: { id: 1, orgType: "vendor", orgName: "Acme Vendor" },
  }),
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("@/hooks/use-brand", () => ({
  BrandProvider: ({ children }: { children: React.ReactNode }) => children,
  useBrand: () => ({ name: null, isOrgBranded: false, logoUrl: null, logoSquareUrl: null, isLoading: brandView.isLoading }),
}));

vi.mock("expo-notifications", () => ({
  addNotificationResponseReceivedListener: () => ({ remove: vi.fn() }),
  getLastNotificationResponseAsync: vi.fn(async () => null),
  setNotificationHandler: vi.fn(),
}));

vi.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: vi.fn(() => Promise.resolve()),
  hideAsync: vi.fn(() => Promise.resolve()),
}));

vi.mock("expo-av", () => ({
  Audio: {},
  Video: () => null,
  ResizeMode: {},
}));

vi.mock("expo", () => ({
  registerRootComponent: () => undefined,
  disableErrorHandling: () => undefined,
  requireOptionalNativeModule: () => null,
  requireNativeModule: () => ({}),
}));

vi.mock("@expo-google-fonts/inter", () => ({
  useFonts: () => [true, null],
  Inter_400Regular: "Inter_400Regular",
  Inter_500Medium: "Inter_500Medium",
  Inter_600SemiBold: "Inter_600SemiBold",
  Inter_700Bold: "Inter_700Bold",
}));

vi.mock("@tanstack/react-query", () => ({
  QueryClient: class {},
  QueryCache: class {},
  MutationCache: class {},
  QueryClientProvider: ({ children }: { children: React.ReactNode }) => children,
  useQueryClient: () => ({ invalidateQueries: vi.fn(), setQueryData: vi.fn() }),
}));

vi.mock("react-native-gesture-handler", () => ({
  GestureHandlerRootView: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("react-native-safe-area-context", () => ({
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

vi.mock("@/components/SafeKeyboardProvider", () => ({
  default: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("@/components/ErrorBoundary", () => ({
  ErrorBoundary: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("@/components/SplashLogo", () => ({ default: () => null }));

vi.mock("@/lib/api", () => ({
  initApi: vi.fn(),
  apiFetch: vi.fn(async () => null),
  refreshAuthMe: vi.fn(async () => undefined),
  switchContext: vi.fn(),
  logout: vi.fn(),
  updatePreferredLanguage: vi.fn(),
  getApiBase: () => "http://localhost",
}));

vi.mock("@/lib/auth", () => ({
  captureAuthScope: () => ({ userId: 1, token: "token", generation: 0 }),
  isAuthScopeCurrent: () => true,
  getCachedToken: () => "token",
  getCachedRole: () => "field_employee",
  getToken: vi.fn(async () => "token"),
  getUser: vi.fn(async () => ({ id: 1, role: "field_employee" })),
  isTokenCacheReady: () => true,
  subscribeToken: () => () => undefined,
  subscribeUser: () => () => undefined,
}));

vi.mock("@/lib/locationConsent", () => ({
  hasActiveConsentForThisDevice: vi.fn(async () => true),
  getDeviceConsentStatus: vi.fn(async () => "accepted"),
  isConsentDeclined: vi.fn(async () => false),
}));

vi.mock("@/lib/liveLocationReporter", () => ({
  startLiveLocationReporter: vi.fn(),
  stopLiveLocationReporter: vi.fn(),
}));

vi.mock("@/lib/sentry", () => ({
  initSentry: vi.fn(),
  setSentryUser: vi.fn(),
  wrapRoot: <T,>(c: T) => c,
}));

vi.mock("@/lib/i18n", () => ({}));

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";

beforeEach(() => {
  cleanup();
  tabsCalls.length = 0;
  stackCalls.length = 0;
  authView.user = { id: 1, role: "field_employee" };
  authView.isLoading = false;
  replaceRoute.mockClear();
  brandView.isLoading = false;
  slotLifetime.mounts = 0; slotLifetime.unmounts = 0;
});

describe("ActiveOrgIndicator wiring (Task #186)", () => {
  it("keeps navigation mounted when signing out and returning to login", async () => {
    const RootLayout = (await import("../_layout")).default;
    const view = render(<RootLayout />);
    await screen.findByTestId("authenticated-shell", {}, { timeout: 5000 });
    authView.user = null;
    view.rerender(<RootLayout />);
    await waitFor(() => expect(replaceRoute).toHaveBeenCalledWith("/login"));
    expect(slotLifetime.mounts).toBe(1);
    expect(slotLifetime.unmounts).toBe(0);
  }, 30_000);
  it("holds the loading screen until company branding is ready, then mounts navigation", async () => {
    brandView.isLoading = true;
    const RootLayout = (await import("../_layout")).default;
    const view = render(<RootLayout />);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 700)); });
    expect(screen.queryByTestId("router-slot")).toBeNull();
    expect(screen.queryByTestId("authenticated-shell")).toBeNull();
    brandView.isLoading = false;
    view.rerender(<RootLayout />);
    expect(await screen.findByTestId("authenticated-shell")).toBeTruthy();
    expect(screen.getByTestId("router-slot")).toBeTruthy();
  }, 30_000);
  it("does not render protected content or accept a stored token without a user identity", async () => {
    authView.user = null;
    const RootLayout = (await import("../_layout")).default;
    render(<RootLayout />);
    await waitFor(() => expect(replaceRoute).toHaveBeenCalledWith("/login"));
    expect(screen.queryByTestId("router-slot")).toBeNull();
    expect(screen.queryByTestId("authenticated-shell")).toBeNull();
  }, 30_000);

  it("waits for account restoration before rendering the authenticated shell", async () => {
    authView.user = null;
    authView.isLoading = true;
    const RootLayout = (await import("../_layout")).default;
    const view = render(<RootLayout />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByTestId("router-slot")).toBeNull();
    expect(replaceRoute).not.toHaveBeenCalled();
    authView.user = { id: 1, role: "field_employee" };
    authView.isLoading = false;
    view.rerender(<RootLayout />);
    expect(await screen.findByTestId("authenticated-shell", {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByTestId("router-slot")).toBeTruthy();
  }, 30_000);
  it("keeps the tab layout Slot-based instead of reintroducing native Tabs chrome", async () => {
    const TabLayout = (await import("../(tabs)/_layout")).default;
    render(<TabLayout />);
    expect(tabsCalls).toEqual([]);
    expect(stackCalls).toEqual([]);
    expect(screen.getByTestId("router-slot")).toBeTruthy();
  }, 30_000);

  it("keeps the root layout Slot-based so the global page background stays visible", async () => {
    const RootLayout = (await import("../_layout")).default;
    render(<RootLayout />);
    expect(await screen.findByTestId("authenticated-shell", {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByTestId("router-slot")).toBeTruthy();
    expect(tabsCalls).toEqual([]);
    expect(stackCalls).toEqual([]);
  // Like the tab shell above, this includes a cold dynamic import of the real
  // shell graph. Concurrent full-suite transforms can exceed 15 seconds; keep
  // the same bounded import allowance while retaining the render assertions.
  }, 30_000);
});
