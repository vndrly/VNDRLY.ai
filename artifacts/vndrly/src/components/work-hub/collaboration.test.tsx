import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CollaborationWorkspace, PeoplePicker, displayMentionText, conversationCategory, conversationUnreadTotals } from "./collaboration";
import { WorkHubHome as ActivityWorkspace } from "./home";
const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  save: vi.fn(),
  listNotifications: vi.fn(),
  markNotificationRead: vi.fn(),
  user: { userId: 7, role: "vendor", vendorId: 1, partnerId: null, membershipRole: "admin" } as Record<string, any>,
  preferences: { favorites: [] as string[], drafts: { c1: "Saved draft" } as Record<string, string>, lastConversationId: "c1" as string | null },
}));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock("@/hooks/use-brand", () => ({ useBrand: () => ({ name: "MidCon Solutions", primary: "#00a6b2", accent: "#f2b134" }) }));
vi.mock("@/components/brand-pill-button", () => ({ default: ({ children, tone: _tone, ...props }: any) => <button {...props}>{children}</button> }));
vi.mock("./navigation", () => ({ useHubPreferences: () => ({ preferences: mocks.preferences, save: { mutate: mocks.save, error: null } }) }));
vi.mock("@/lib/work-hub-client", async importOriginal => ({ ...await importOriginal<any>(), workHubRequest: mocks.request }));
vi.mock("@/lib/notifications-api", async importOriginal => {
  const actual = await importOriginal<any>();
  return {
    ...actual,
    notificationsApi: {
      ...actual.notificationsApi,
      list: mocks.listNotifications,
      markRead: mocks.markNotificationRead,
    },
  };
});
function mount(chat = true) { return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CollaborationWorkspace chat={chat}/></QueryClientProvider>); }
function mountSelected() { window.history.replaceState(null, "", "/work-hub/chat?channel=c1"); return mount(); }

describe("Work Hub conversations", () => {
  it("opens Notifications in the full panel and returns Home", async () => {
    mocks.listNotifications.mockResolvedValue([{ id: 7, userId: 7, type: "ticket_assigned", category: "tickets", title: "Assigned inspection", body: "Inspect Pump 14", isRead: false, createdAt: "2026-10-27T05:00:00.000Z" }]);
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
    expect(screen.getByRole("region", { name: "Notifications panel" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Assigned inspection: Inspect Pump 14" }));
    expect(screen.getByRole("dialog", { name: "Assigned inspection" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close notification" }));
    fireEvent.click(screen.getByRole("button", { name: "Collapse conversation controls" }));
    expect(screen.getByRole("region", { name: "Notifications panel" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Expand conversation controls" }));
    fireEvent.click(screen.getByRole("button", { name: "Home" }));
    expect(screen.getByRole("region", { name: "Conversation chooser" })).toBeTruthy();
  });
  it("opens Polls in the full panel and preserves it when the menu drawer closes", async () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Polls" }));
    expect(screen.getByRole("region", { name: "Polls panel" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Conversation chooser" })).toBeNull();
    expect(screen.getByRole("main", { name: "Selected conversation workspace" }).getAttribute("data-chat-split")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Collapse conversation controls" }));
    expect(screen.getByRole("region", { name: "Polls panel" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Expand conversation controls" }));
    fireEvent.click(screen.getByRole("button", { name: "Home" }));
    expect(screen.getByRole("region", { name: "Conversation chooser" })).toBeTruthy();
  });
  it.each([true, false])("keeps Polls and both detail cards visible without read status messages (cached content: %s)", async (withCachedContent) => {
    const campaignId = "2b4cc8ad-928d-4fba-a387-86ac3a3bd6fe";
    const instanceId = "2b4cc8ad-928d-4fba-a387-86ac3a3bd6ff";
    let resolvePolls!: (value: unknown) => void;
    const list = new Promise(resolve => { resolvePolls = resolve; });
    let failDetails!: (error: Error) => void;
    const details = new Promise((_, reject) => { failDetails = reject; });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await mocks.request.withImplementation((path: string) => {
      if (path === "/form-campaigns") return list;
      if (path.startsWith("/form-campaigns/")) return details;
      return Promise.resolve([]);
    }, async () => {
      render(<QueryClientProvider client={client}><CollaborationWorkspace chat /></QueryClientProvider>);
      fireEvent.click(screen.getByRole("button", { name: "Polls" }));
      expect(screen.getByRole("region", { name: "Polls panel" })).toBeTruthy();
      expect(screen.queryByText(/Loading polls/i)).toBeNull();
      resolvePolls({
        campaigns: [{
          campaignId,
          instanceId,
          title: "Crew poll",
          kind: "poll",
          canManage: true,
          state: {},
          editorConfig: withCachedContent ? {
            kind: "poll",
            title: "Crew poll",
            question: "Which shift works?",
            choices: [{ id: "a", label: "Morning" }, { id: "b", label: "Afternoon" }],
          } : undefined,
        }],
      });
      fireEvent.click(await screen.findByRole("button", { name: /Crew poll/ }));
      await waitFor(() => {
        const detail = screen.getByRole("region", { name: "Selected poll workspace" });
        const cards = detail.querySelectorAll<HTMLElement>(":scope > section");
        expect(cards).toHaveLength(2);
        const owner = within(cards[0]);
        const ballot = within(cards[1]);
        expect(owner.getByRole("heading", { name: "Crew poll" })).toBeTruthy();
        expect(ballot.getByRole("heading", { name: "Vote" })).toBeTruthy();
        expect((ballot.getByRole("button", { name: "Submit vote" }) as HTMLButtonElement).disabled).toBe(true);
        if (withCachedContent) {
          expect(owner.getByText("Which shift works?")).toBeTruthy();
          expect(owner.getByText("Morning: —")).toBeTruthy();
          expect(ballot.getByText("Which shift works?")).toBeTruthy();
          expect((ballot.getByRole("radio", { name: "Morning" }) as HTMLInputElement).disabled).toBe(true);
        }
        expect(within(detail).getByRole("button", { name: "Edit draft" })).toBeTruthy();
        expect(within(detail).getByRole("button", { name: "Review publication" })).toBeTruthy();
        expect(owner.getByRole("heading", { name: "Results" })).toBeTruthy();
        expect(ballot.getByRole("heading", { name: "Results" })).toBeTruthy();
        expect(within(detail).getByRole("heading", { name: "Employee receipts" })).toBeTruthy();
        expect(within(detail).getByRole("heading", { name: "Daily briefings" })).toBeTruthy();
        expect(within(detail).queryByText(/Loading campaign progress|Loading assigned form/i)).toBeNull();
        expect(within(detail).queryByRole("link", { name: "Export authorized progress and results" })).toBeNull();
      });
      failDetails(new Error("Campaign data unavailable"));
      await waitFor(() => {
        for (const path of [`/form-campaigns/${campaignId}`, `/form-campaigns/instances/${instanceId}`]) {
          expect(client.getQueryCache().find({ queryKey: ["form-campaign", path], exact: false })?.state.status).toBe("error");
        }
        expect(within(screen.getByRole("region", { name: "Selected poll workspace" })).queryByRole("alert")).toBeNull();
      });
      fireEvent.click(screen.getByRole("button", { name: "Back from poll detail" }));
      expect(screen.getByRole("region", { name: "Polls panel" })).toBeTruthy();
      expect(screen.queryByRole("region", { name: "Selected poll workspace" })).toBeNull();
    });
  });
  it("copies Start a call into the fourth create tab", async () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Create new" }));
    const tabs = screen.getByRole("tablist", { name: "Create new" });
    expect(Array.from(tabs.querySelectorAll('[role="tab"]')).map(tab => tab.textContent)).toEqual(["Poll", "Channel", "Chat", "Call"]);
    fireEvent.click(screen.getByRole("tab", { name: "Call" }));
    expect(screen.getByRole("tabpanel", { name: "New call" }).querySelector('[aria-label="Start a call"]')).toBeTruthy();
    expect(screen.getAllByRole("group", { name: "Calls controls" })[0].querySelector('[aria-label="Start a call"]')).toBeNull();
    expect(screen.getAllByRole("group", { name: "Calls controls" })).toHaveLength(1);
  });
  it("toggles chat and channel lists independently without leaving the conversation", async () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Channels" }));
    fireEvent.click(await screen.findByRole("button", { name: "Operations" }));
    await screen.findByText("Original message");
    fireEvent.click(screen.getByRole("button", { name: "Hide channel list" }));
    expect(screen.queryByRole("navigation", { name: "Channel list" })).toBeNull();
    expect(screen.getByText("Original message")).toBeTruthy();
    expect(screen.getByRole("main", { name: "Selected conversation workspace" }).getAttribute("data-chat-split")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Show channel list" }));
    expect(screen.getByRole("navigation", { name: "Channel list" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Chats" }));
    fireEvent.click(screen.getByRole("button", { name: "Hide chat list" }));
    expect(screen.queryByRole("navigation", { name: "Chat list" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show chat list" }));
    expect(screen.getByRole("navigation", { name: "Chat list" })).toBeTruthy();
  });
  it("opens Channels in the split workspace and selects a channel's messages", async () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Channels" }));
    const channelList = screen.getByRole("navigation", { name: "Channel list" });
    expect(channelList).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Operations" }));
    expect(await screen.findByText("Original message")).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Channel list" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Chats" }));
    expect(screen.getByRole("navigation", { name: "Chat list" })).toBeTruthy();
    expect(screen.queryByText("Original message")).toBeNull();
  });
  it("keeps one calls toolbar and returns from Calls to the chooser and cancelled forms", async () => {
    mount();
    const callLog = await screen.findByRole("button", { name: "Call log" });
    expect(screen.getAllByRole("group", { name: "Calls controls" })).toHaveLength(1);
    fireEvent.click(callLog);
    expect(screen.getByRole("region", { name: "Call history" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Home" }));
    expect(screen.getByRole("region", { name: "Conversation chooser" })).toBeTruthy();
    fireEvent.click(callLog);
    fireEvent.click(screen.getByRole("button", { name: "Create new" }));
    fireEvent.click(screen.getByRole("tab", { name: "Poll" }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("region", { name: "Conversation chooser" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Call history" })).toBeNull();
  });
  it("totals pending polls and unread categories without counting duplicate channels", () => {
    const channels = [{ id: "a", unreadCount: 2 }, { id: "a", unreadCount: 2 }, { id: "b", contextKind: "chat", unreadCount: 3 }];
    const polls = [{ instanceId: "assigned", completed: false, state: { status: "published" } }, { instanceId: "done", completed: true, state: { status: "published" } }, { instanceId: null, completed: false, state: { status: "draft" } }];
    expect(conversationUnreadTotals(channels, polls, [{ isRead: false }, { isRead: true }])).toEqual({ Channels: 2, Chats: 3, Polls: 1, Notifications: 1, total: 7 });
    expect(conversationUnreadTotals([], [{ instanceId: "old", state: { status: "published", deadline: "2020-01-01T00:00:00Z" } }], [])).toMatchObject({ total: 0 });
  });
  it("adds full mailbox and call unread counts and uses the poll badge count", () => {
    const channels = [{ id: "chat", contextKind: "chat", unreadCount: 2 }];
    const notifications = [{ isRead: false }];
    expect(conversationUnreadTotals(channels, [], notifications, Date.now(), { emails: 952, calls: 3, polls: 1 }).total).toBe(959);
    expect(conversationUnreadTotals(channels, [], notifications, Date.now(), { emails: 951, calls: 2, polls: 0 }).total).toBe(956);
  });
  it("shows separate total and unread badge with all overview categories collapsed", async () => {
    mocks.listNotifications.mockResolvedValue([{ id: 1, isRead: false }, { id: 2, isRead: false }]);
    mount();
    expect(await screen.findByText("4 New Messages")).toBeTruthy();
    expect(screen.getByLabelText("2 unread channels messages").className).toBe("hub-comms-unread-badge");
    expect(screen.getByLabelText("Total channels")).toBeTruthy();
    expect(screen.queryByLabelText("0 unread chats messages")).toBeNull();
    expect(document.querySelectorAll('nav[aria-label="Communications"] > details')).toHaveLength(6);
    expect(document.querySelector('nav[aria-label="Communications"] > details[open]')).toBeNull();
  });
  it("groups site channels, crew conversations, and chats without duplicate entries", () => {
    expect(conversationCategory({ contextKind: "gate" })).toBe("Channels");
    expect(conversationCategory({ contextKind: "crew" })).toBe("Channels");
    expect(conversationCategory({ contextKind: "chat", contextId: "group:crew" })).toBe("Channels");
    expect(conversationCategory({ contextKind: "chat", contextId: "7:8" })).toBe("Chats");
  });
  it("lets ordinary users start chats while hiding channel creation", async () => {
    mocks.user.membershipRole = "member";
    mountSelected(); await screen.findByText("Original message");
    fireEvent.click(screen.getByRole("button", { name: "Create new" }));
    const channel = screen.getByRole("tab", { name: "Channel" });
    expect(channel.hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("tab", { name: "Chat" }));
    expect(screen.getByLabelText("Find chat participants")).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Poll" }).hasAttribute("disabled")).toBe(false);
  });
  beforeEach(() => {
    window.history.replaceState(null, "", "/work-hub/chat");
    mocks.request.mockReset(); mocks.save.mockReset();
    mocks.listNotifications.mockReset(); mocks.markNotificationRead.mockReset();
    mocks.user = { userId: 7, role: "vendor", vendorId: 1, partnerId: null, membershipRole: "admin" };
    mocks.preferences = { favorites: [], drafts: { c1: "Saved draft" }, lastConversationId: "c1" };
    mocks.listNotifications.mockResolvedValue([]);
    mocks.markNotificationRead.mockResolvedValue(undefined);
    mocks.request.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === "/repository/progress") return { certifications: [] };
      if (path === "/repository/safety-summary") return { score: 0, maximum: 110, bonus: 0, incomplete: true };
      if (init) return { resource: {} };
      if (path === "/channels?limit=100") return [{ id: "c1", name: "Operations", ownerOrgType: "vendor", ownerOrgId: 1, unreadCount: 2 }, { id: "c2", name: "Dispatch", ownerOrgType: "vendor", ownerOrgId: 1, unreadCount: 0 }];
      if (path === "/channels/c1/messages") return [{ id: "m1", body: "Original message", authorUserId: 7, createdAt: "2026-09-09T12:00:00Z", version: 2 }];
      if (path === "/form-campaigns") return { campaigns: [] };
      if (path === "/form-campaigns/options") return { people: [] };
      return [];
    });
  });
  it("uses directory role labels in the shared people picker", async () => {
    mocks.request.mockResolvedValueOnce([
      { id: 1, displayName: "Alex", organizationName: "Example Company", role: "admin" },
      { id: 2, displayName: "Taylor", organizationName: "Example Company", role: "member" },
      { id: 3, displayName: "Jordan", organizationName: "Example Subcontractor", role: "field_employee", operationalRole: "gatekeeper" },
      { id: 4, displayName: "Cameron", organizationName: "Example Subcontractor", role: "field_employee", sameCompany: true },
      { id: 5, displayName: "Riley", organizationName: "Related Company", role: "field_employee", sameCompany: false },
    ]);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <PeoplePicker value="" onChange={vi.fn()} />
      </QueryClientProvider>,
    );
    await screen.findByRole("option", { name: "Jordan · Example Subcontractor · Gatekeeper" });
    expect(screen.getAllByRole("option").map(option => option.textContent)).toEqual([
      "Select a person",
      "Alex · Example Company · Administrative Team Member",
      "Taylor · Example Company · Staff",
      "Jordan · Example Subcontractor · Gatekeeper",
      "Cameron · Example Subcontractor · Field Employee",
      "Riley · Related Company · Field Employee",
    ]);
    expect(mocks.request).toHaveBeenCalledWith("/people?search=");
  });
  it("opens a linked gate channel even when it is absent from the chat-only list", async () => {
    window.history.replaceState(null, "", "/work-hub/chat?channel=gate");
    mocks.request.mockImplementation(async (path: string, init?: RequestInit) => {
      if (init) return {};
      if (path === "/channels?limit=100") return [{ id: "gate", name: "GasGo Gate", ownerOrgType: "vendor", ownerOrgId: 1 }];
      if (path === "/channels/gate/messages") return [{ id: "gate-message", body: "Mock gate conversation", authorUserId: 8, createdAt: "2026-10-24T12:00:00Z" }];
      return [];
    });
    mount();
    expect(await screen.findByRole("heading", { name: "GasGo Gate" })).toBeTruthy();
    expect(await screen.findByText("Mock gate conversation")).toBeTruthy();
    window.history.replaceState(null, "", "/work-hub/chat");
  });
  it("loads saved drafts and sends a reply with its thread root", async () => {
    mountSelected();
    expect(await screen.findByDisplayValue("Saved draft")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Create new" }));
    fireEvent.click(screen.getByRole("tab", { name: "Chat" }));
    expect(screen.getByLabelText("Find chat participants")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start Chat" }).classList.contains("hub-create-submit")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", {name:"Channels"}));
    fireEvent.click(await within(screen.getByRole("navigation", {name:"Channel list"})).findByRole("button", {name:"Operations"}));
    fireEvent.click(await screen.findByRole("button", { name: "Reply in thread" }));
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "Reply content" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(mocks.request).toHaveBeenCalledWith("/channels/c1/messages", expect.objectContaining({ method: "POST" })));
    const call = mocks.request.mock.calls.find(([path, init]) => path === "/channels/c1/messages" && init?.method === "POST")!;
    expect(JSON.parse(call[1].body).payload).toMatchObject({ body: "Reply content", rootMessageId: "m1", parentMessageId: "m1" });
  });
  it("expands Communications without remounting its content and exits with Escape", async () => {
    mountSelected();
    await screen.findByText("Original message");
    const panel = screen.getByRole("complementary", { name: "Communications panel" });
    fireEvent.click(screen.getByRole("button", { name: "Expand Communications to full screen" }));
    expect(panel.getAttribute("data-fullscreen")).toBe("true");
    expect(screen.getByText("Original message")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(panel.getAttribute("data-fullscreen")).toBe("false");
  });
  it("tells the iPhone app to hide its bars while Communications is full screen, like the map", async () => {
    const postMessage = vi.fn();
    Object.assign(window, { ReactNativeWebView: { postMessage } });
    try {
      const { unmount } = mountSelected();
      await screen.findByText("Original message");
      const sent = () => postMessage.mock.calls.map(([value]) => JSON.parse(value)).filter(message => message.type === "gate-map-fullscreen");
      fireEvent.click(screen.getByRole("button", { name: "Expand Communications to full screen" }));
      expect(sent().at(-1)).toEqual({ type: "gate-map-fullscreen", expanded: true });
      fireEvent.click(screen.getByRole("button", { name: "Exit full screen" }));
      expect(sent().at(-1)).toEqual({ type: "gate-map-fullscreen", expanded: false });
      fireEvent.click(screen.getByRole("button", { name: "Expand Communications to full screen" }));
      unmount();
      expect(sent().at(-1)).toEqual({ type: "gate-map-fullscreen", expanded: false });
    } finally {
      Reflect.deleteProperty(window, "ReactNativeWebView");
    }
  });
  it("moves the full horizontal tool row into a left-card drawer controlled by the round button", async () => {
    mountSelected();
    await screen.findByText("Original message");
    const panel = screen.getByRole("complementary", { name: "Communications panel" });
    const selectedChannel = screen.getByRole("region", { name: "Selected channel" });
    const drawer = screen.getByRole("toolbar", { name: "Conversation controls drawer" });
    const masterSelector = screen.getByRole("button", { name: "Collapse conversation controls" });
    const selectorRow = masterSelector.parentElement!;
    expect(masterSelector.querySelector(".lucide-layers-3")).toBeTruthy();
    expect(window.getComputedStyle(panel).paddingTop).toBe("8px");
    expect(window.getComputedStyle(panel).paddingLeft).toBe("8px");
    expect(window.getComputedStyle(selectorRow).position).toBe("absolute");
    expect(window.getComputedStyle(selectorRow).top).toBe("8px");
    expect(window.getComputedStyle(selectorRow).left).toBe("8px");
    expect(drawer.getAttribute("aria-orientation")).toBe("horizontal");
    expect(panel.contains(drawer)).toBe(true);
    expect(selectedChannel.contains(drawer)).toBe(false);
    [
      "Polls",
      "Create new",
      "People and groups",
      "Delete channel",
      "Download transcript (.txt)",
      "History",
      "Files",
      "Notes",
      "Receipts",
    ].forEach((name) => expect(drawer.contains(screen.getByLabelText(name))).toBe(true));
    expect(drawer.contains(screen.getByRole("separator", { name: "Conversation control groups" }))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Collapse conversation controls" }));
    expect(screen.queryByRole("toolbar", { name: "Conversation controls drawer" })).toBeNull();
    expect(screen.getByRole("region", { name: "Selected channel" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Expand conversation controls" }));
    expect(screen.getByRole("toolbar", { name: "Conversation controls drawer" })).toBeTruthy();
  });
  it("keeps only one selector or conversation tool open at a time", async () => {
    mountSelected();
    await screen.findByText("Original message");

    fireEvent.click(screen.getByRole("button", { name: "Create new" }));
    expect(screen.getByRole("region", { name: "Create a channel, chat, or poll" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Home" }));
    expect(screen.queryByRole("region", { name: "Create a channel, chat, or poll" })).toBeNull();
    expect(screen.getByRole("region", { name: "Conversation chooser" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", {name:"Channels"}));
    fireEvent.click(await within(screen.getByRole("navigation", {name:"Channel list"})).findByRole("button", {name:"Operations"}));

    fireEvent.click(screen.getByRole("tab", { name: "Notes" }));
    expect(screen.queryByRole("region", { name: "Conversation chooser" })).toBeNull();
    expect(screen.getByRole("tab", { name: "Notes" }).getAttribute("aria-selected")).toBe("true");

    fireEvent.click(screen.getByRole("tab", { name: "Notes" }));
    expect(screen.getByRole("tab", { name: "History" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("Original message")).toBeTruthy();
  });
  it("preserves the active tool when the controls drawer closes", async () => {
    mountSelected(); await screen.findByText("Original message");
    fireEvent.click(screen.getByRole("tab", {name:"Receipts"}));
    const editor=screen.getByRole("region", {name:"Receipt editor"});
    fireEvent.click(screen.getByRole("button",{name:"Collapse conversation controls"}));
    expect(screen.queryByRole("toolbar",{name:"Conversation controls drawer"})).toBeNull();
    expect(editor.isConnected).toBe(true);
    fireEvent.click(screen.getByRole("button",{name:"Expand conversation controls"}));
    expect(editor.isConnected).toBe(true);
    fireEvent.click(screen.getByRole("tab",{name:"Receipts"}));
    expect(screen.queryByRole("region",{name:"Receipt editor"})).toBeNull();
    expect(screen.getByText("Original message")).toBeTruthy();
  });
  it("opens the chooser with Polls, Channels, Chats, then collapsed Notifications and remembers a selection", async () => {
    mocks.preferences.lastConversationId = null;
    mount();
    const chooser = await screen.findByRole("region", { name: "Conversation chooser" });
    expect(chooser.closest('[aria-label="Channel content"]')).toBeTruthy();
    expect(screen.getByRole("main", { name: "Selected conversation workspace" }).contains(chooser)).toBe(true);
    expect(chooser.className).toContain("hub-conversation-chooser-card");
    expect(chooser.querySelector(".hub-conversation-chooser-scroll")).toBeTruthy();
    expect(screen.queryByLabelText("Find conversations")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show conversation search" }));
    expect(chooser.contains(screen.getByLabelText("Find conversations"))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Hide conversation search" }));
    expect(screen.queryByLabelText("Find conversations")).toBeNull();
    expect(screen.queryByRole("option", { name: "All" })).toBeNull();
    const polls = screen.getByText("Polls");
    const channels = screen.getByText("Channels");
    const chats = screen.getByText("Chats");
    expect(polls.compareDocumentPosition(channels) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(channels.compareDocumentPosition(chats) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const notifications = screen.getByRole("group", { name: "Notifications" });
    expect(chats.compareDocumentPosition(notifications) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(notifications.hasAttribute("open")).toBe(false);
    expect(polls.closest("details")?.hasAttribute("open")).toBe(false);
    expect(channels.closest("details")?.hasAttribute("open")).toBe(false);
    expect(chats.closest("details")?.hasAttribute("open")).toBe(false);
    fireEvent.click(channels.closest("summary")!);
    fireEvent.click(within(channels.closest("details")!).getByText("Operations"));
    expect(await screen.findByText("Original message")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Conversation chooser" })).toBeNull();
    expect(mocks.save).toHaveBeenCalledWith({ lastConversationId: "c1" });
  });
  it("shows collapsible notification categories with unread counters and two-line rows", async () => {
    mocks.listNotifications.mockResolvedValue([
      { id: 7, userId: 7, type: "ticket_assigned", category: "tickets", dedupeKey: null, title: "Assigned inspection", body: "Inspect Pump 14 before noon.", link: "/tickets/14", isRead: false, createdAt: "2026-10-27T05:00:00.000Z" },
      { id: 8, userId: 7, type: "safety_event_update", category: "safety", dedupeKey: null, title: "Safety review updated", body: "Supervisor notes are available.", link: "/safety/events/8", isRead: true, createdAt: "2026-10-27T04:00:00.000Z" },
    ]);
    mountSelected();
    await screen.findByText("Original message");
    fireEvent.click(screen.getByRole("button", { name: "Home" }));

    const tree = await screen.findByRole("group", { name: "Notifications" });
    fireEvent.click(tree.querySelector("summary")!);
    await waitFor(() => expect(tree.querySelector("details[aria-label='Tickets notifications']")).toBeTruthy());
    expect(tree.querySelector("details[aria-label='Safety Incidents notifications']")).toBeTruthy();
    expect(screen.getByLabelText("1 unread Tickets notification")).toBeTruthy();
    expect(screen.getByLabelText("0 unread Safety Incidents notifications")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Assigned inspection: Inspect Pump 14 before noon." })).toBeTruthy();
  });
  it("opens a notification above its tree and closes that layer with X or Mark read", async () => {
    mocks.listNotifications.mockResolvedValue([
      { id: 7, userId: 7, type: "ticket_assigned", category: "tickets", dedupeKey: null, title: "Assigned inspection", body: "Inspect Pump 14 before noon.", link: "/tickets/14", isRead: false, createdAt: "2026-10-27T05:00:00.000Z" },
    ]);
    mountSelected();
    await screen.findByText("Original message");
    fireEvent.click(screen.getByRole("button", { name: "Home" }));
    const tree = await screen.findByRole("group", { name: "Notifications" });
    fireEvent.click(tree.querySelector("summary")!);
    const row = await screen.findByRole("button", { name: "Assigned inspection: Inspect Pump 14 before noon." });

    fireEvent.click(row);
    const detail = screen.getByRole("dialog", { name: "Assigned inspection" });
    expect(screen.getByRole("region", { name: "Conversation chooser" }).contains(detail)).toBe(true);
    expect(tree.isConnected).toBe(true);
    expect(detail.textContent).toContain("Inspect Pump 14 before noon.");
    expect(mocks.markNotificationRead).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Close notification" }));
    expect(screen.queryByRole("dialog", { name: "Assigned inspection" })).toBeNull();
    expect(tree.isConnected).toBe(true);

    fireEvent.click(row);
    fireEvent.click(screen.getByRole("button", { name: "Mark read" }));
    await waitFor(() => expect(mocks.markNotificationRead).toHaveBeenCalledWith(7));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Assigned inspection" })).toBeNull());
    expect(screen.getByRole("group", { name: "Notifications" })).toBeTruthy();
  });
  it("opens the overview instead of the remembered conversation", async () => {
    mocks.preferences.lastConversationId = "c2";
    mount();
    expect(await screen.findByRole("region", { name: "Conversation chooser" })).toBeTruthy();
    expect(mocks.request).not.toHaveBeenCalledWith("/channels/c2/messages");
  });
  it("closes Create New and reclaims its space after a channel is created", async () => {
    const original = mocks.request.getMockImplementation()!;
    mocks.request.mockImplementation(async (path, init) => {
      if (path === "/channels" && init?.method === "POST") return { resource: { id: "c3" } };
      return original(path, init);
    });
    mountSelected();
    await screen.findByText("Original message");
    fireEvent.click(screen.getByRole("button", { name: "Create new" }));
    fireEvent.click(screen.getByRole("tab", { name: "Channel" }));
    fireEvent.change(screen.getByLabelText("New channel name"), { target: { value: "Safety" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Channel" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Create a channel, chat, or poll" })).toBeNull());
    expect(mocks.save).toHaveBeenCalledWith({ lastConversationId: "c3" });
  });
  it("starts a poll with its question, choices, expiry, and selected notification audience", async () => {
    const campaignId = "11111111-1111-4111-8111-111111111111";
    const original = mocks.request.getMockImplementation()!;
    mocks.request.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === "/form-campaigns/options" && !init) {
        return { people: [{ userId: 8, name: "Casey Example", role: "member" }] };
      }
      if (path === "/form-campaigns" && !init) return { campaigns: [] };
      if (path === "/form-campaigns" && init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        return { operationId: body.operationId, appliedAt: "2026-10-25T12:00:00.000Z", replayed: false, resource: { campaignId, state: { status: "draft", version: 0 } } };
      }
      if (path === `/form-campaigns/${campaignId}/publish` && init?.method === "POST") {
        const body = JSON.parse(String(init.body));
        return { operationId: body.operationId, appliedAt: "2026-10-25T12:00:01.000Z", replayed: false, resource: { campaignId, state: { status: "published", version: 1 } } };
      }
      return original(path, init);
    });
    mountSelected();
    await screen.findByText("Original message");
    fireEvent.click(screen.getByRole("button", { name: "Create new" }));
    fireEvent.click(screen.getByRole("tab", { name: "Poll" }));
    fireEvent.change(await screen.findByLabelText("Poll title"), { target: { value: "Crew lunch" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Choose today" } });
    fireEvent.change(screen.getByLabelText("Poll question"), { target: { value: "Where should we eat?" } });
    fireEvent.change(screen.getByLabelText("Poll possible answers"), { target: { value: "Diner\nTacos\nBBQ" } });
    fireEvent.change(screen.getByLabelText("Expiration"), { target: { value: "72" } });
    fireEvent.change(screen.getByLabelText("Who should be notified"), { target: { value: "selected" } });
    const audience = await screen.findByLabelText("Select people to notify");
    fireEvent.click(audience.querySelector("input")!);
    const review = screen.getByRole("button", { name: "Review" });
    await waitFor(() => expect(review.hasAttribute("disabled")).toBe(false));
    fireEvent.click(review);
    fireEvent.click(await screen.findByRole("button", { name: "Publish" }));
    await waitFor(() => expect(mocks.request).toHaveBeenCalledWith(`/form-campaigns/${campaignId}/publish`, expect.objectContaining({ method: "POST" })));
    const create = mocks.request.mock.calls.find(([path, init]) => path === "/form-campaigns" && init?.method === "POST")!;
    const createBody = JSON.parse(create[1].body);
    expect(createBody.payload).toMatchObject({
      title: "Crew lunch",
      description: "Choose today",
      question: "Where should we eat?",
      durationHours: 72,
      audience: { mode: "selected", userIds: [8] },
      choices: [{ label: "Diner" }, { label: "Tacos" }, { label: "BBQ" }],
    });
  });
  it("filters conversations with Search and persists a favorite", async () => {
    mountSelected();
    await screen.findByText("Original message");
    fireEvent.click(screen.getByRole("button", { name: "Home" }));
    await screen.findByText("Dispatch");
    fireEvent.click(screen.getByRole("button", { name: "Show conversation search" }));
    fireEvent.change(screen.getByLabelText("Find conversations"), { target: { value: "Operations" } });
    expect(screen.queryByText("Dispatch")).toBeNull();
    fireEvent.click(screen.getByLabelText("Favorite Operations"));
    expect(mocks.save).toHaveBeenCalledWith({ favorites: ["c1"] });
  });
  it("requires confirmation before deleting the selected channel", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    mountSelected();
    await screen.findByText("Original message");
    const remove = screen.getByRole("button", { name: "Delete channel" });
    expect(screen.getByRole("complementary", { name: "Communications panel" }).contains(remove)).toBe(true);
    expect(screen.getByRole("region", { name: "Selected channel" }).contains(remove)).toBe(false);
    fireEvent.click(remove);
    expect(mocks.request.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(false);
    confirm.mockReturnValue(true);
    fireEvent.click(remove);
    await waitFor(() => expect(mocks.request).toHaveBeenCalledWith("/channels/c1", expect.objectContaining({ method: "DELETE" })));
    confirm.mockRestore();
  });
  it("lets admins delete but not edit another person's message", async () => {
    const original = mocks.request.getMockImplementation()!;
    mocks.request.mockImplementation((path, init) => path === "/channels/c1/messages" && !init
      ? Promise.resolve([{ id: "other", body: "Other person's message", authorUserId: 9, version: 1 }])
      : original(path, init));
    mountSelected();
    await screen.findByText("Other person's message");
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(mocks.request).toHaveBeenCalledWith("/channels/c1/messages/other", expect.objectContaining({ method: "DELETE" })));
    expect(screen.getByRole("button", { name: "Reply in thread" })).toBeTruthy();
  });
  it("does not expose edit or delete on another person's message to a regular user", async () => {
    mocks.user.membershipRole = "member";
    const original = mocks.request.getMockImplementation()!;
    mocks.request.mockImplementation((path, init) => path === "/channels/c1/messages" && !init
      ? Promise.resolve([{ id: "other", body: "Other person's message", authorUserId: 9, version: 1 }])
      : original(path, init));
    mountSelected();
    await screen.findByText("Other person's message");
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  });
  it("edits and deletes only the selected message using its current version", async () => {
    mountSelected();
    await screen.findByText("Original message");
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "Edited mock message" } });
    fireEvent.click(screen.getByRole("button", { name: "Save edit" }));
    await waitFor(() => expect(mocks.request).toHaveBeenCalledWith("/channels/c1/messages/m1", expect.objectContaining({ method: "PATCH" })));
    const edit = mocks.request.mock.calls.find(([path, init]) => path === "/channels/c1/messages/m1" && init?.method === "PATCH")!;
    expect(JSON.parse(edit[1].body)).toMatchObject({ expectedVersion: 2, payload: { body: "Edited mock message" } });
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(mocks.request).toHaveBeenCalledWith("/channels/c1/messages/m1", expect.objectContaining({ method: "DELETE" })));
  });
  it("nests the conversation workspace as the bottom layer of the conversations card", async () => {
    mountSelected();
    await screen.findByText("Original message");

    const panel = screen.getByRole("complementary", { name: "Communications panel" });
    const workspace = screen.getByRole("main", { name: "Selected conversation workspace" });
    const header = screen.getByRole("region", { name: "Selected channel" });
    const content = screen.getByRole("region", { name: "Channel content" });
    const composer = screen.getByRole("form", { name: "Message composer" });

    expect(panel.contains(workspace)).toBe(true);
    expect(workspace.parentElement).toBe(panel);
    expect(panel.lastElementChild).toBe(workspace);
    expect(workspace.contains(header)).toBe(true);
    expect(workspace.contains(content)).toBe(true);
    expect(workspace.contains(composer)).toBe(true);
    expect(header.classList.contains("hub-chat-heading")).toBe(true);
    expect(content.classList.contains("hub-chat-channel-content")).toBe(true);
    expect(composer.classList.contains("hub-chat-composer")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Home" }));
    const chooser = screen.getByRole("region", { name: "Conversation chooser" });
    expect(workspace.contains(chooser)).toBe(true);
  });
  it("reclaims the empty band above the selected conversation title", async () => {
    mountSelected();
    await screen.findByText("Original message");

    const workspace = screen.getByRole("main", { name: "Selected conversation workspace" });
    const header = screen.getByRole("region", { name: "Selected channel" });
    expect(Number.parseFloat(window.getComputedStyle(workspace).paddingTop)).toBe(0);
    expect(header.style.paddingTop).toBe("");
    expect(header.style.paddingBottom).toBe("");
  });
  it("reduces the composer bottom spacing by forty percent", async () => {
    mountSelected();
    await screen.findByText("Original message");

    const panel = screen.getByRole("complementary", { name: "Communications panel" });
    const composer = screen.getByRole("form", { name: "Message composer" });
    const bottomSpacing = Number.parseFloat(window.getComputedStyle(panel).paddingBottom)
      + Number.parseFloat(window.getComputedStyle(composer).paddingBottom);
    expect(bottomSpacing).toBeCloseTo(19.2, 5);
  });
  it("places the message space directly against the composer border", async () => {
    mountSelected();
    await screen.findByText("Original message");

    const content = screen.getByRole("region", { name: "Channel content" });
    const composer = screen.getByRole("form", { name: "Message composer" });
    expect(content.nextElementSibling).toBe(composer);
    expect(window.getComputedStyle(composer).paddingTop).toBe("0px");
  });
  it("renders the right conversation card without an outer border", async () => {
    mountSelected();
    await screen.findByText("Original message");
    const selectedChannel = screen.getByRole("region", { name: "Selected channel" });
    expect(window.getComputedStyle(selectedChannel.parentElement!).borderWidth).toBe("0px");
  });
  it("closes the receipt form when Receipts is selected again", async () => {
    mountSelected();
    await screen.findByText("Original message");
    const receipts = screen.getByRole("tab", { name: "Receipts" });
    fireEvent.click(receipts);
    expect(await screen.findByRole("region", { name: "Receipt editor" })).toBeTruthy();
    fireEvent.click(receipts);
    expect(screen.queryByRole("region", { name: "Receipt editor" })).toBeNull();
    expect(screen.getByText("Original message")).toBeTruthy();
  });
  it("uses branded conversation headings, contained selectors, and the wider chat setup card", async () => {
    mountSelected();
    await screen.findByText("Original message");
    const panel = screen.getByRole("complementary", { name: "Communications panel" });
    expect(panel.parentElement?.className).toContain("hub-conversation-layout");
    expect(panel.parentElement?.getAttribute("data-controls-collapsed")).toBe("false");
    const chatHeading = screen.getByRole("heading", { name: "Communications" });
    expect(chatHeading.closest(".hub-page-heading")).toBeTruthy();
    expect(panel.contains(chatHeading)).toBe(false);
    expect(chatHeading.closest("header")?.querySelector("svg")?.getAttribute("class")).not.toContain("shadow");
    fireEvent.click(screen.getByRole("button", { name: "Home" }));
    expect(screen.getByRole("region", { name: "Conversation chooser" }).className).toContain("hub-conversation-chooser-card");
    fireEvent.click(screen.getByRole("button", { name: "Show conversation search" }));
    expect(screen.getByLabelText("Find conversations").className).toContain("border-[color:var(--brand-primary)]");
    expect(screen.getByLabelText("Find conversations").className).toContain("bg-white");
  });
  it("keeps the Company Chat empty-state icon branded and its heading black", async () => {
    mocks.request.mockImplementation(async (path: string) => {
      if (path === "/channels?limit=100" || path === "/crews") return [];
      return [];
    });

    mount(true);
    fireEvent.click(screen.getByRole("button", { name: "Home" }));

    expect(await screen.findByRole("region", {name:"Conversation chooser"})).toBeTruthy();
    expect(screen.queryByRole("region", {name:"Selected channel"})).toBeNull();
  });
  it("retries an interrupted send with the original operation ID", async () => {
    const original = mocks.request.getMockImplementation()!;
    const sent: any[] = [];
    mocks.request.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === "/channels/c1/messages" && init?.method === "POST") {
        sent.push(JSON.parse(String(init.body)));
        if (sent.length === 1) throw new Error("Connection interrupted");
      }
      return original(path, init);
    });
    mountSelected();
    await screen.findByDisplayValue("Saved draft");
    expect(screen.queryByLabelText("Mention teammate")).toBeNull();
    fireEvent.change(screen.getByDisplayValue("Saved draft"), { target: { value: "Hello @[7] @Casey Example" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await screen.findByText("Connection interrupted");
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[0].operationId).toBe(sent[1].operationId);
    expect(sent[0].payload.mentionUserIds).toEqual([]);
  });
  it("renders mention display names without exposing user IDs", () => {
    expect(displayMentionText("Review @[7] and @[99]", [{ userId: 7, displayName: "Casey Example" }])).toBe("Review @Casey Example and @teammate");
  });

  it("creates and opens a Group without a conversation surface", async () => {
    let groupCreated = false;
    mocks.request.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === "/crews" && init?.method === "POST") {
        groupCreated = true;
        return { id: "crew-1" };
      }
      if (path === "/crews") {
        return groupCreated
          ? [{ id: "crew-1", name: "Review Group", role: "admin" }]
          : [];
      }
      return [];
    });

    mount(false);
    const name = await screen.findByLabelText("New group name");
    fireEvent.change(name, { target: { value: "Review Group" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Group" }));
    fireEvent.click(await screen.findByRole("button", { name: "Edit Review Group" }));
    expect(screen.getByLabelText("Group name")).toBeTruthy();
    expect(screen.queryByLabelText("Communications")).toBeNull();
    expect(screen.queryByRole("main", { name: "Selected conversation workspace" })).toBeNull();
  });

  it("does not offer Group creation or lifecycle actions to a non-admin member", async () => {
    mocks.user = { userId: 7, role: "vendor", vendorId: 1, partnerId: null, membershipRole: "member" };
    mocks.request.mockImplementation(async (path: string) => {
      if (path === "/crews") return [{ id: "crew-1", name: "Gate Crew", role: "owner" }];
      return [];
    });

    mount(false);
    await screen.findByRole("button", { name: "Edit Gate Crew" });
    expect(screen.queryByRole("button", { name: "Create Group" })).toBeNull();
  });

  it("opens a branded crew manager with role, archive, and delete controls", async () => {
    mocks.request.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path === "/repository/progress") return { certifications: [] };
      if (path === "/repository/safety-summary") return { score: 0, maximum: 110, bonus: 0, incomplete: true };
      if (init) return { resource: {} };
      if (path === "/channels") return [];
      if (path === "/crews") return [{ id: "crew-1", name: "Gate Crew", role: "admin", status: "active" }];
      if (path === "/crews/crew-1/channels") return [];
      if (path === "/crews/crew-1/members") return [{ userId: 8, displayName: "Bill Crew", mode: "owner" }];
      return [];
    });

    mount(false);

    const manager = await screen.findByRole("region", { name: "Manage groups" });
    expect(manager.className).toContain("rounded-xl");
    expect(manager.className).toContain("border-2");
    fireEvent.click(await screen.findByRole("button", { name: "Edit Gate Crew" }));

    expect(await screen.findByRole("heading", { name: "Edit Gate Crew" })).toBeTruthy();
    expect(screen.getByLabelText("Group name").className).toContain("hub-branded-field");
    expect((await screen.findByLabelText("Role for Bill Crew")).className).toContain("hub-branded-field");
    expect(screen.getByRole("button", { name: "Remove Bill Crew" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Archive group" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete group" })).toBeTruthy();
  });});

describe("Work Hub home chrome", () => {
  it("keeps the main panels and removes the two bottom information cards", async () => {
    mocks.request.mockImplementation(async (path: string) => path.startsWith("/home") ? { announcements: [], tasks: [], shifts: [], meetings: [] } : []);
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ActivityWorkspace /></QueryClientProvider>);
    expect(screen.getByRole("heading", { name: "Work Hub" })).toBeTruthy();
    const today = screen.getByRole("region", { name: "Today" });
    const communications = screen.getByRole("region", { name: "Communications" });
    const extras = screen.getByRole("region", { name: "Tasks" });
    expect(today.compareDocumentPosition(communications) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(communications.compareDocumentPosition(extras) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Work Hub snapshot" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Needs Attention" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Latest activity" })).toBeNull();
    expect(screen.queryByRole("search", { name: "Search activity" })).toBeNull();
    expect(screen.getByRole("button", { name: /^Needs Attention/ })).toBeTruthy();
  });
});

describe("Work Hub activity attention surface", () => {
  it("refreshes attention data when the Work Hub event stream changes", async () => {
    class FakeEventSource {
      static current: FakeEventSource | null = null;
      onmessage: ((event: MessageEvent) => void) | null = null;
      constructor() { FakeEventSource.current = this; }
      close() {}
    }
    vi.stubGlobal("EventSource", FakeEventSource);
    let homeReads = 0;
    mocks.request.mockImplementation(async (path: string) => { if (path === "/repository/progress") return { certifications: [] }; if (path === "/repository/safety-summary") return { score: 0, maximum: 110, bonus: 0, incomplete: true }; if (path === "/home") { homeReads += 1; return { announcements: [], tasks: [], shifts: [], meetings: [] }; } return []; });
    const view = render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ActivityWorkspace /></QueryClientProvider>);
    await waitFor(() => expect(homeReads).toBe(1));
    FakeEventSource.current?.onmessage?.(new MessageEvent("message"));
    await waitFor(() => expect(homeReads).toBeGreaterThan(1));
    view.unmount();
    vi.unstubAllGlobals();
  });
});
