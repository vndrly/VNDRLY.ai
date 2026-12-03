import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const { apiFetchMock, backMock } = vi.hoisted(() => ({
  apiFetchMock: vi.fn(),
  backMock: vi.fn(),
}));

vi.mock("@/hooks/useColors", () => ({
  useColors: () => ({
    background: "#111",
    foreground: "#fff",
    card: "#222",
    border: "#666",
    primary: "#09b6c7",
    mutedForeground: "#aaa",
  }),
}));

vi.mock("expo-router", () => ({
  Redirect: ({ href }: { href: string }) => <a href={href}>Profile preferences</a>,
  router: { canGoBack: () => true, back: (...args: unknown[]) => backMock(...args) },
  Stack: { Screen: () => null },
  usePathname: () => "/(tabs)/gate-notification-preferences",
}));

vi.mock("@/components/BrandTitleRow", () => ({ default: () => <div /> }));
vi.mock("@/components/AskVVoiceIndicator", () => ({
  default: () => <div data-testid="preferences-inline-askv" />,
}));
vi.mock("@/components/SphereBackButton", () => ({
  default: ({ onPress, testID }: { onPress: () => void; testID: string }) => (
    <button data-testid={testID} onClick={onPress}>Back</button>
  ),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => ({
      "notifications.preferencesTitle": "Notification settings",
      "notifications.save": "Save preferences",
      "notifications.dnd": "Do Not Disturb",
      "notifications.dndDesc": "Suppress push notifications during these hours.",
      "notifications.dndStart": "Start hour",
      "notifications.dndEnd": "End hour",
    } as Record<string, string>)[key] ?? key,
  }),
}));

vi.mock("@/lib/api", () => ({
  apiFetch: (...args: unknown[]) => apiFetchMock(...args),
}));

import NotificationPreferencesScreen from "../notification-preferences";

describe("Notification Preferences iPad shell", () => {
  afterEach(() => cleanup());

  it("redirects the retired page to My Profile notification preferences without loading or writing preferences", () => {
    apiFetchMock.mockClear();
    render(<NotificationPreferencesScreen />);
    expect(screen.getByRole("link", { name: "Profile preferences" }).getAttribute("href")).toBe("/work-hub/profile?section=notifications");
    expect(apiFetchMock).not.toHaveBeenCalled();
  });
});
