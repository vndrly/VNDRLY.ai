vi.mock("./StartConversationButton", () => ({ default: () => null }));
vi.mock("@/lib/native-document-picker",()=>({getDocumentAsync:vi.fn()}));
vi.mock("expo-file-system",()=>({File:class {},Paths:{cache:'fixture-cache',document:'fixture-document'}}));
vi.mock("./NativeFileLibrary",()=>({default:()=> <div>Embedded file library</div>}));
vi.mock("@/app/(tabs)/profile",()=>({WorkHubProfileCard:()=> <div data-testid="comms-profile-panel">Profile & Settings panel</div>}));
vi.mock("./FullscreenAssistant", () => ({ default: ({ children, title }: any) => <div>{title}{children}</div> }));
vi.mock("@/components/work-hub/NativeAutoflows", () => ({ default: () => <div data-testid="autoflows-workspace">Workspace</div> }));
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { apiFetch } from "@/lib/api";
import NativeWorkHubToday from "./NativeWorkHubToday";
import NativeWorkHubCommunications from "./NativeWorkHubCommunications";
import {CommunicationsOverview} from "./NativeCommunicationsWorkspace";
import CommunicationsPage from "@/app/work-hub/chat";

const navigation = vi.hoisted(() => ({ params: {} as Record<string, string>, push: vi.fn(), fullscreen: vi.fn(), width: 1024, height: 768, phone: false }));
vi.mock("../../../vndrly/src/lib/communications-device",()=>({isIPhoneCommunications:()=>navigation.phone}));
afterEach(cleanup);
afterEach(() => { navigation.width = 1024; navigation.height = 768; navigation.phone = false; });
vi.mock("./CommunicationsEmailPanel",()=>({default:()=> <div>Email folders</div>}));
vi.mock("./CommunicationsMeetingsPanel",()=>({default:()=> <div>Native meetings</div>}));
vi.mock("@/components/WorkHubCalls",()=>({default:()=> <div>Native calls</div>}));
vi.mock("@/app/notifications",()=>({default:()=> <div>Native notifications</div>}));
vi.mock("react-native", async importOriginal => ({
  ...await importOriginal<typeof import("react-native")>(),
  useWindowDimensions: () => ({ width: navigation.width, height: navigation.height, scale: 1, fontScale: 1 }),
}));
vi.mock("expo-router", () => ({ router: { push: navigation.push }, useLocalSearchParams: () => navigation.params }));
vi.mock("@/components/GateWebPage", () => ({ default: () => <iframe title="Communications workspace" /> }));
vi.mock("@/components/gate/GateHeaderActions", () => ({ useGateHeaderActions: () => ({ setMapFullscreen: navigation.fullscreen }) }));
vi.mock("@/components/InPageHeader", () => ({ default: ({ title, right }: { title: string; right: React.ReactNode }) => <header data-testid="in-page-header"><h1>{title}</h1>{right}</header> }));
vi.mock("@/components/AskVPttButton", () => ({ default: () => <div data-testid="askv-ptt" /> }));
vi.mock("@/components/ProfileMiniCardButton", () => ({ default: ({ children, onPress }: React.PropsWithChildren<{ onPress: () => void }>) => <button onClick={onPress}>{children}</button> }));
vi.mock("./FormCampaignList", () => ({ default: () => <div>Saved polls</div> }));
vi.mock("./FormCampaignProgress", () => ({ default: () => null }));
vi.mock("./FormCampaignResponse", () => ({ default: () => null }));
vi.mock("@/components/WorkHubConversation", () => ({
  default: ({ channel, onClose, backLabel }: { channel: { name: string }; onClose: () => void; backLabel?: string }) => <div>
    {backLabel && <button onClick={onClose}>{backLabel}</button>}{channel.name} messages
  </div>,
}));
vi.mock("@/lib/ios-page-layout", () => ({ iosPageLayout: true }));

vi.mock("@/hooks/useColors", () => ({ useColors: () => ({ primary: "#00bcd4" }) }));
vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({
    user: { id: 1, role: "vendor", vendorId: 3 },
    activeMembershipId: 2,
    activeMembership: { role: "member" },
  }),
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }) }));
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
vi.mock("react-native-svg", () => ({ default: () => null, Circle: () => null, Path: () => null, Rect: () => null, Line: () => null, Polyline: () => null, Polygon: () => null, Ellipse: () => null }));
vi.mock("@/components/ModalDraft", () => ({
  ModalPressable: ({ children, accessibilityLabel, onPress }: React.PropsWithChildren<{ accessibilityLabel: string; onPress?: () => void }>) =>
    <button aria-label={accessibilityLabel} onClick={onPress}>{children}</button>,
  ModalTextInput: ({ accessibilityLabel, value, onChangeText }: { accessibilityLabel: string; value: string; onChangeText: (value: string) => void }) =>
    <input aria-label={accessibilityLabel} value={value} onChange={event => onChangeText(event.target.value)} />,
}));
vi.mock("./ProviderLogo", () => ({ default: () => null }));

it("shares authenticated summaries and preserves scoped counts and deep links", async () => {
  const api = vi.mocked(apiFetch);
  const responses: Record<string, unknown> = {
    "/api/company-operations": { categories: ["gate", "field"] },
    "/api/work-hub/home": {
      tasks: [
        { id: 11, title: "Open task", status: "open", dueAt: "2099-01-01T12:00:00Z" },
        { id: 12, title: "Completed task", status: "completed" },
      ],
      meetings: [{ meeting: { title: "Standup" }, occurrence: { id: "standup", status: "scheduled", startsAt: "2099-01-01T09:00:00Z" } }],
      announcements: [{ announcement: { id: 7, title: "Urgent advisory", urgency: "urgent" } }],
    },
    "/api/notifications?limit=100": { items: [
      { id: 1, title: "Open task notice", type: "task", link: "/work-hub/tasks?task=11" },
      { id: 2, title: "Safety notice", type: "safety_stop_work", link: "/safety/10" },
      { id: 3, title: "Unread notice", type: "other" },
    ] },
    "/api/work-hub/home?workOrder=assigned": { tasks: [{ id: 11, title: "Open task", status: "open" }] },
    "/api/field/open-tickets?assignedToMe=1": [{ id: 31, ticketNumber: "Ticket 31", status: "in_progress" }],
    "/api/gate-change-over/sites": { sites: [{ id: 4, name: "North gate" }] },
    "/api/safety/events?limit=50": { data: [{ id: 10, title: "Active safety event", status: "open" }] },
    "/api/work-hub/channels?limit=100": [
      { id: "group channel", name: "Group", contextKind: "chat", contextId: "group:site" },
      { id: "direct", name: "Direct", contextKind: "chat" },
    ],
    "/api/work-hub/calls": [{ id: 1, callerName: "Caller" }],
    "/api/work-hub/voicemail": [{ id: 2, senderName: "Voicemail" }],
    "/api/work-hub/form-campaigns": { campaigns: [] },
    "/api/work-hub/connectors/accounts": { accounts: [{ id: "mail account", label: "Inbox account", provider: "gmail", status: "connected" }] },
    "/api/work-hub/connectors/accounts/mail%20account/inbox-summary": { total: 4 },
  };
  api.mockImplementation(async path => {
    if (!(path in responses)) throw new Error(`Unexpected source ${path}`);
    return responses[path];
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onNavigate = vi.fn();
  render(<QueryClientProvider client={client}>
    <NativeWorkHubToday onNavigate={onNavigate} />
    <NativeWorkHubCommunications onNavigate={onNavigate} />
  </QueryClientProvider>);

  expect(await screen.findByRole("button", { name: "Calendar 2 items" })).toBeTruthy();
  expect(await screen.findByRole("button", { name: "Needs Attention 4 items" })).toBeTruthy();
  expect(await screen.findByRole("button", { name: "Calls 2" })).toBeTruthy();
  expect(await screen.findByRole("button", { name: "Notifications 3" })).toBeTruthy();
  fireEvent.click(await screen.findByRole("button", { name: "My Work 3 items" }));
  fireEvent.click(screen.getByRole("button", { name: "North gate" }));
  expect(onNavigate).toHaveBeenLastCalledWith("/gate/change-over?siteId=4");
  fireEvent.click(await screen.findByRole("button", { name: "Channels 1" }));
  fireEvent.click(screen.getByRole("button", { name: "Group" }));
  expect(onNavigate).toHaveBeenLastCalledWith("/work-hub/chat?view=channels&channel=group%20channel");
  fireEvent.click(await screen.findByRole("button", { name: "Emails 4" }));
  fireEvent.click(screen.getByRole("button", { name: "Inbox account" }));
  expect(onNavigate).toHaveBeenLastCalledWith("/work-hub/chat?view=connected&accountId=mail%20account");
  await waitFor(() => expect(api.mock.calls.map(([path]) => path).sort()).toEqual(Object.keys(responses).sort()));
});

it("renders the iOS Communications page with pending and failed sources while other data fills in", async () => {
  vi.mocked(apiFetch).mockImplementation(path => {
    if (path === "/api/work-hub/form-campaigns") return Promise.reject(new Error("Polls unavailable"));
    if (path === "/api/work-hub/calls") return Promise.resolve([{ id: 1, callerName: "Caller" }]);
    if (path === "/api/work-hub/voicemail") return Promise.resolve([]);
    return new Promise(() => {});
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(<QueryClientProvider client={client}><CommunicationsPage /></QueryClientProvider>);

  expect(screen.getByTestId("ios-communications-overview")).toBeTruthy();
  expect(screen.getByTestId("autoflows-workspace")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Channels" })).toBeTruthy();
  expect(screen.queryByTitle("Communications workspace")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Calls & Voicemail" }));
  expect(screen.getByText("Native calls")).toBeTruthy();

  navigation.params = { view: "calls" };
  try {
    view.rerender(<QueryClientProvider client={client}><CommunicationsPage /></QueryClientProvider>);
    expect(screen.getByText("Native calls")).toBeTruthy();
  } finally {
    navigation.params = {};
  }
});

it("shows seven overview totals and overlays unread badges independently", async () => {
  const responses: Record<string, unknown> = {
    "/api/work-hub/home": { meetings: [] },
    "/api/work-hub/calendar?kind=meetings&start=1970-01-01T00:00:00.000Z&end=2100-01-01T00:00:00.000Z": {
      meetings: [{ item: { meeting: { title: "Invited meeting" }, occurrence: { id: "meeting" } } }],
    },
    "/api/work-hub/channels?limit=100": [
      { id: "channel", contextKind: "crew", unreadCount: 2 },
      { id: "chat", contextKind: "chat", unreadCount: 3 },
    ],
    "/api/work-hub/calls": [{ id: "missed", incoming: true, status: "missed" }, { id: "outgoing", incoming: false, status: "missed" }],
    "/api/work-hub/voicemail": [{ id: "mail", readAt: null }],
    "/api/notifications?limit=100": [{ id: 1, title: "Unread", isRead: false }, { id: 2, title: "Read", isRead: true }],
    "/api/work-hub/form-campaigns": { campaigns: [{
      campaignId: "2b4cc8ad-928d-4fba-a387-86ac3a3bd6fe", title: "Poll", kind: "poll", canManage: false,
      instanceId: "2b4cc8ad-928d-4fba-a387-86ac3a3bd6ff", state: { status: "published" },
    }] },
    "/api/work-hub/connectors/accounts": { accounts: [{ id: "inbox", label: "Inbox", provider: "gmail", status: "connected" }] },
    "/api/work-hub/connectors/accounts/inbox/inbox-summary": { total: 130, unread: 101 },
  };
  vi.mocked(apiFetch).mockImplementation(async path => responses[path]);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><NativeWorkHubCommunications overviewCounters onNavigate={vi.fn()} /></QueryClientProvider>);

  await waitFor(() => {
    for (const label of ["Polls 1", "Channels 1", "Chats 1", "Calls 3", "Meetings 1", "Notifications 2", "Emails 130"]) {
      expect(screen.getByRole("button", { name: label })).toBeTruthy();
    }
  });
  for (const [row, unread] of Object.entries({ polls: "1", channels: "2", chats: "3", calls: "2", notifications: "1", emails: "99+" })) {
    expect(screen.getByTestId(`communications-unread-${row}`).textContent).toBe(unread);
  }
  expect(screen.queryByTestId("communications-unread-meetings")).toBeNull();
});

it("keeps the same Communications card through fullscreen and returns to Workspace", () => {
 vi.mocked(apiFetch).mockImplementation(() => new Promise(() => {}));
 const client = new QueryClient({defaultOptions:{queries:{retry:false}}});
 render(<QueryClientProvider client={client}><CommunicationsPage /></QueryClientProvider>);
 const card=screen.getByTestId("work-hub-native-communications");
 expect(screen.getByTestId("autoflows-workspace")).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:"Expand Communications to full screen"}));
 expect(navigation.fullscreen).toHaveBeenLastCalledWith(true,true);
 expect(screen.getByTestId("work-hub-native-communications")).toBe(card);
 expect(getComputedStyle(card).borderTopWidth).toBe("0px");
 expect(screen.queryByTestId("in-page-header")).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Exit full screen"}));
 expect(navigation.fullscreen).toHaveBeenLastCalledWith(false);
 expect(screen.getByTestId("in-page-header")).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:"Calls & Voicemail"}));
 expect(screen.getByText("Native calls")).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:"Workspace"}));
 expect(screen.getByTestId("autoflows-workspace")).toBeTruthy();
});

it("opens the existing Polls deep link inside Communications and returns to Workspace", async () => {
 navigation.push.mockClear();navigation.params={view:"polls"};
 vi.mocked(apiFetch).mockImplementation(()=>new Promise(()=>{}));
 const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
 try {
 render(<QueryClientProvider client={client}><CommunicationsPage/></QueryClientProvider>);
 const card=screen.getByTestId("work-hub-native-communications");
 expect(card.contains(await screen.findByTestId("communications-polls-panel"))).toBe(true);
 fireEvent.click(screen.getByRole("button",{name:"Workspace"}));
 expect(screen.queryByTestId("communications-polls-panel")).toBeNull();
 expect(screen.getByTestId("autoflows-workspace")).toBeTruthy();
 expect(navigation.push).not.toHaveBeenCalled();
 } finally {navigation.params={};}
});

it("shows one native chat pane in both iPhone orientations", async () => {
  navigation.phone = true;
  navigation.width = 390;
  navigation.height = 844;
  vi.mocked(apiFetch).mockImplementation(path => path === "/api/work-hub/channels?limit=100" ? Promise.resolve([
    { id: "chat-1", contextKind: "chat", name: "Crew lead chat" },
    { id: "chat-2", contextKind: "chat", name: "Dispatch chat" },
  ]) : new Promise(() => {}));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const page = <QueryClientProvider client={client}><CommunicationsPage /></QueryClientProvider>;
  const { rerender } = render(page);
  fireEvent.click(screen.getByRole("button", { name: "Chats" }));
  fireEvent.click(await screen.findByRole("button", { name: "Crew lead chat" }));
  expect(screen.queryByRole("button", { name: "Dispatch chat" })).toBeNull();
  expect(screen.getByText("Crew lead chat messages")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Back to chats" }));
  expect(screen.queryByText("Crew lead chat messages")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Dispatch chat" }));
  expect(screen.getByText("Dispatch chat messages")).toBeTruthy();

  navigation.width = 844;
  navigation.height = 390;
  rerender(<QueryClientProvider client={client}><CommunicationsPage /></QueryClientProvider>);
  expect(screen.queryByRole("button", { name: "Crew lead chat" })).toBeNull();
  expect(screen.getByText("Dispatch chat messages")).toBeTruthy();
});

it.each([
  { name: "Channels", category: "channels", entry: "Safety channel" },
  { name: "Chats", category: "chats", entry: "Crew lead chat" },
])("opens $name and its conversations inside the master card", async ({ name, category, entry }) => {
  navigation.push.mockClear();
  vi.mocked(apiFetch).mockImplementation(path => path === "/api/work-hub/channels?limit=100" ? Promise.resolve([
    { id: "channel", contextKind: "crew", name: "Safety channel" },
    { id: "chat", contextKind: "chat", name: "Crew lead chat" },
  ]) : new Promise(() => {}));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><CommunicationsPage /></QueryClientProvider>);
  const card = screen.getByTestId("work-hub-native-communications");

  fireEvent.click(screen.getByRole("button", { name }));
  expect(card.contains(await screen.findByTestId(`communications-${category}-panel`))).toBe(true);
  expect(screen.queryByRole("button", { name: "Polls …" })).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: entry }));
  expect(screen.getByText(`${entry} messages`)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Workspace" }));
  fireEvent.click(screen.getByRole("button", { name }));
  expect(card.contains(await screen.findByTestId(`communications-${category}-panel`))).toBe(true);
  expect(navigation.push).not.toHaveBeenCalled();
});

it("opens Profile & Settings inside Comms and returns without leaving the dashboard",async()=>{
 navigation.push.mockClear();
 vi.mocked(apiFetch).mockImplementation(()=>new Promise(()=>{}));
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><CommunicationsOverview inline/></QueryClientProvider>);
 fireEvent.click(screen.getByRole("button",{name:"Profile & Settings"}));
 expect(await screen.findByTestId("comms-profile-panel")).toBeTruthy();
 expect(navigation.push).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole("button",{name:"Profile & Settings"}));
 expect(screen.queryByTestId("comms-profile-panel")).toBeNull();
});
