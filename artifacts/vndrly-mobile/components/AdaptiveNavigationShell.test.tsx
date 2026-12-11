import React from "react";
import { Text } from "react-native";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AppNavigationItem } from "@/lib/app-navigation";
import AdaptiveNavigationShell from "./AdaptiveNavigationShell";

vi.mock("expo-router", () => ({ usePathname: () => "/gate" }));

vi.mock("@/hooks/use-askv-voice-session", () => ({
  useAskVVoiceSession: () => ({ state: "stopped", muted: false, setMuted: vi.fn(), startConversation: vi.fn() }),
}));

vi.mock("@expo/vector-icons", () => ({
  Feather: ({ name, size }: { name: string; size: number }) => (
    <Text testID={`icon-${name}`}>{name}:{size}</Text>
  ),
}));
vi.mock("@/hooks/use-brand", () => ({
  useBrand: () => ({ name: "MidCon Solutions", primary: "#00A8B8" }),
}));
vi.mock("@/hooks/useColors", () => ({
  useColors: () => ({ primary: "#FFB800", mutedForeground: "#a3a3a3" }),
}));
vi.mock("@/components/BrandTitleRow", () => ({
  default: ({ title, subtitle }: { title: string; subtitle?: string }) => (
    <Text>{`${title}${subtitle ? ` — ${subtitle}` : ""}`}</Text>
  ),
}));
vi.mock("@/components/GateWebPage", () => ({ default: ({ path }: { path: string }) => <Text testID="gate-embedded-page">{path}</Text> }));
vi.mock("@/components/LanguageToggle", () => ({
  default: () => <Text testID="language-toggle">EN ES</Text>,
}));
vi.mock("@/components/SidebarHalftoneBackground", () => ({
  default: () => <Text testID="adaptive-sidebar-halftone">Halftone</Text>,
}));
vi.mock("@/components/AskVNavLogo", () => ({
  default: ({ size }: { size: number }) => <Text testID="icon-askv">AskV art:{size}</Text>,
}));
vi.mock("@/components/GateVoiceNavButton", () => ({
  default: ({ onPress, testID }: { onPress: () => void; testID: string }) => (
    <Text onPress={onPress} testID={testID}>
      Voice art
    </Text>
  ),
}));

afterEach(cleanup);

const items: AppNavigationItem[] = [
  {
    key: "gate",
    href: "/gate",
    icon: "truck",
    kind: "standard",
    label: "Gate",
  },
  { key: "askv", href: "/askv", icon: "zap", kind: "askv", label: "AskV" },
  {
    key: "gate-voice",
    href: "/gate",
    icon: "mic",
    kind: "gate-voice",
    label: "Voice",
  },
  {
    key: "gate-history",
    href: "/history",
    icon: "clock",
    kind: "standard",
    label: "History",
  },
  {
    key: "shift-notes",
    href: "/shift-notes",
    icon: "file-text",
    kind: "standard",
    label: "Shift Notes",
  },
  {
    key: "profile",
    href: "/profile",
    icon: "user",
    kind: "standard",
    label: "Profile",
  },
];

describe("AdaptiveNavigationShell", () => {
  it.each([390, 844])("hides navigation at %i without remounting content", width => {
    const view = (hideNavigation: boolean) => <AdaptiveNavigationShell hideNavigation={hideNavigation} activeKey="gate" bottomInset={0} gateVoiceActive={false} items={items} onActivate={() => undefined} onSignOut={() => undefined} width={width}><Text testID="retained-map">Map</Text></AdaptiveNavigationShell>;
    const screen = render(view(false));
    const map = screen.getByTestId("retained-map");
    screen.rerender(view(true));
    expect(screen.queryByTestId("nav-gate")).toBeNull();
    expect(screen.getByTestId("retained-map")).toBe(map);
    screen.rerender(view(false));
    expect(screen.getByTestId("nav-gate")).toBeTruthy();
    expect(screen.getByTestId("retained-map")).toBe(map);
  });
  it("uses bottom navigation below 768 points and keeps Voice centered", () => {
    const onActivate = vi.fn();
    const screen = render(
      <AdaptiveNavigationShell
        activeKey="gate"
        bottomInset={0}
        gateVoiceActive={false}
        items={items}
        onActivate={onActivate}
        onSignOut={() => undefined}
        width={390}
      >
        <Text>Content</Text>
      </AdaptiveNavigationShell>,
    );
    expect(screen.getByTestId("adaptive-bottom-tray")).toBeTruthy();
    expect(screen.queryByTestId("adaptive-sidebar")).toBeNull();
    const tray = screen.getByTestId("adaptive-bottom-tray");
    expect(
      Array.from(tray.querySelectorAll('[data-testid^="nav-"]')).map((node) => node.getAttribute("data-testid")),
    ).toEqual([
      "nav-gate",
      "nav-askv",
      "nav-gate-voice-container",
      "nav-gate-history",
      "nav-shift-notes",
      "nav-profile",
    ]);
    fireEvent.click(screen.getByText("Voice art"));
    expect(onActivate).toHaveBeenCalledWith(items[2]);
  });

  it("uses a persistent sidebar at 768 points and above", () => {
    const screen = render(
      <AdaptiveNavigationShell
        activeKey="gate"
        bottomInset={0}
        gateVoiceActive={false}
        items={items}
        onActivate={() => undefined}
        onSignOut={() => undefined}
        width={1024}
      >
        <Text>Content</Text>
      </AdaptiveNavigationShell>,
    );
    expect(screen.getByTestId("adaptive-sidebar")).toBeTruthy();
    expect(screen.queryByTestId("adaptive-bottom-tray")).toBeNull();
    expect(screen.getByTestId("adaptive-navigation-content")).toBeTruthy();
    expect(screen.getByTestId("sidebar-chrome-gate")).toBeTruthy();
    expect(screen.getByTestId("sidebar-active-chrome-gate")).toBeTruthy();
    expect(screen.getByTestId("sidebar-idle-chrome-gate")).toBeTruthy();
  });

  it("uses website-scale icons and embeds Gate notifications on iPad", () => {
    const onOpenNotifications = vi.fn();
    const onSignOut = vi.fn();
    const screen = render(
      <AdaptiveNavigationShell
        activeKey="gate"
        bottomInset={0}
        gateVoiceActive={false}
        items={items}
        notificationCount={3}
        onActivate={() => undefined}
        onOpenNotifications={onOpenNotifications}
        onSignOut={onSignOut}
        profileSettingsLabel="Profile & Settings"
        signOutLabel="Sign Out"
        userName="Gate Keeper"
        width={1024}
      >
        <Text>Content</Text>
      </AdaptiveNavigationShell>,
    );

    expect(screen.getByTestId("icon-truck").textContent).toBe("truck:16");
    expect(getComputedStyle(screen.getByTestId("icon-truck").parentElement!).minWidth).toBe("24px");
    expect(screen.getAllByTestId("icon-askv").map(node => node.textContent)).toEqual(["AskV art:20"]);
    expect(screen.getByText("MidCon Solutions — Gate Keeper")).toBeTruthy();
    expect(screen.queryByTestId("language-toggle")).toBeNull();
    expect(screen.getByText("Profile")).toBeTruthy();
    expect(screen.queryByTestId("sidebar-footer")).toBeNull();
    expect(screen.queryByTestId("sidebar-notifications")).toBeNull();
    expect(screen.queryByTestId("gate-embedded-page")).toBeNull();
    expect(screen.queryByTestId("notification-bell")).toBeNull();
    fireEvent.click(screen.getByTestId("nav-sign-out"));
    expect(onOpenNotifications).not.toHaveBeenCalled();
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it("does not add the new sidebar controls to the iPhone tray", () => {
    const screen = render(
      <AdaptiveNavigationShell
        activeKey="gate"
        bottomInset={0}
        gateVoiceActive={false}
        items={items}
        onActivate={() => undefined}
        onSignOut={() => undefined}
        width={390}
      >
        <Text>Content</Text>
      </AdaptiveNavigationShell>,
    );

    expect(screen.queryByTestId("language-toggle")).toBeNull();
    expect(screen.queryByTestId("sidebar-notifications")).toBeNull();
    expect(screen.queryByTestId("nav-sign-out")).toBeNull();
    expect(screen.getByTestId("icon-truck").textContent).toBe("truck:26");
    const compactIcon = getComputedStyle(screen.getByTestId("icon-truck").parentElement!);
    expect(compactIcon.minWidth).toBe("34px");
    expect(compactIcon.minHeight).toBe("30px");
  });
});


it("places the section dropdown inside navigation pane and outside page content",()=>{
 const view=render(<AdaptiveNavigationShell activeKey="gate" bottomInset={0} gateVoiceActive={false} items={items} onActivate={()=>{}} onSignOut={()=>{}} width={1024} headerSwitcher={<Text testID="test-dropdown">Section dropdown</Text>}><Text testID="page-content">Page</Text></AdaptiveNavigationShell>);
 const dropdown=view.getByTestId('test-dropdown');
 expect(view.getByTestId('adaptive-sidebar').contains(dropdown)).toBe(true);
 expect(view.getByTestId('navigation-pane-header').contains(dropdown)).toBe(true);
 expect(view.getByTestId('adaptive-navigation-content').contains(dropdown)).toBe(false);
});


it.each([false,true])('renders every supplied portal entry without replacing or mixing the list (Work Hub=%s)', inlineProfile=>{
 const portalItems:AppNavigationItem[]=inlineProfile ? [
  {key:'work-hub',href:'/work-hub',label:'Work Hub Dashboard',icon:'briefcase',kind:'standard'},
  {key:'profile',href:'/work-hub/profile',label:'Profile',icon:'user',kind:'standard'},
  {key:'calendar',href:'/work-hub/calendar',label:'Calendar',icon:'calendar',kind:'standard'},
  {key:'chat',href:'/work-hub/chat',label:'Communications',icon:'message-square',kind:'standard'},
  {key:'managedCrews',href:'/work-hub/managed-crews',label:'Tasks & Crews',icon:'users',kind:'standard'},
  {key:'assets',href:'/work-hub/assets',label:'Inventory',icon:'package',kind:'standard'},
  {key:'files',href:'/work-hub/files',label:'File Library',icon:'folder',kind:'standard'},
  {key:'askv',href:'/work-hub/askv',label:'AskV',icon:'zap',kind:'standard'},
  {key:'search',href:'/work-hub/search',label:'Search',icon:'search',kind:'standard'},
 ] : [
  {key:'vendor-dashboard',href:'/vendor-dashboard',label:'Vendor Dashboard',icon:'settings',kind:'standard'},
  {key:'reports',href:'/vendor-admin?section=reports',label:'Reports',icon:'book-open',kind:'standard'},
  {key:'additional-authorized-page',href:'/authorized-page',label:'Additional authorized page',icon:'list',kind:'standard'},
 ];
 const onActivate=vi.fn();
 const view=render(<AdaptiveNavigationShell inlineProfile={inlineProfile} activeKey={portalItems[0].key} bottomInset={0} gateVoiceActive={false} items={portalItems} onActivate={onActivate} onSignOut={()=>{}} width={1024}><Text>Page</Text></AdaptiveNavigationShell>);
 const sidebar=view.getByTestId('adaptive-sidebar');
 const actual=Array.from(sidebar.querySelectorAll('[data-testid^="nav-"]')).map(node=>node.getAttribute('data-testid')).filter(id=>id!=='nav-sign-out');
 expect(actual).toEqual(portalItems.map(item=>'nav-'+item.key));
 fireEvent.click(view.getByTestId('nav-'+portalItems.at(-1)!.key));
 expect(onActivate).toHaveBeenCalledWith(portalItems.at(-1));
});
