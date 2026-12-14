import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CollaborationWorkspace, PeoplePicker, displayMentionText, conversationCategory, conversationUnreadTotals } from "./collaboration";
import { WorkHubHome as ActivityWorkspace } from "./home";
import { HotlistNotificationDetails } from "./hotlist-notification";
import { NotificationTree } from "./notification-tree";
import { hotlistApi } from "@/lib/hotlist-api";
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
  it("shares desktop tools and keeps the native draft synchronized without a review step", async () => {
    window.history.replaceState(null, "", "/work-hub/conversation-bridge?channel=c1");
    let receive: ((event: MessageEvent) => void) | undefined;
    const postMessage = vi.fn();
    const desktop = { postMessage, addEventListener: (_type: string, listener: typeof receive) => { receive = listener; }, removeEventListener: vi.fn() };
    Object.defineProperty(window, "chrome", { configurable: true, value: { webview: desktop } });
    const view = render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CollaborationWorkspace chat conversationEmbedded /></QueryClientProvider>);
    try {
      await screen.findByText("Original message");
      expect(postMessage).toHaveBeenCalledWith({ type: "conversation-ready", channel: "c1" });
      expect(postMessage).toHaveBeenCalledWith({ type: "conversation-title-changed", channel: "c1", name: "Operations" });
      const { act } = await import("@testing-library/react");
      act(() => receive?.(new MessageEvent("message", { data: { type: "conversation-draft", channel: "other", body: "Wrong scope" } })));
      expect((screen.getByRole("textbox", { name: "Message" }) as HTMLTextAreaElement).value).not.toBe("Wrong scope");
      act(() => receive?.(new MessageEvent("message", { data: { type: "conversation-draft", channel: "c1", body: "Native draft" } })));
      expect((screen.getByRole("textbox", { name: "Message" }) as HTMLTextAreaElement).value).toBe("Native draft");
      fireEvent.change(screen.getByRole("textbox", { name: "Message" }), { target: { value: "Updated native draft" } });
      expect(postMessage).toHaveBeenCalledWith({ type: "conversation-draft-changed", channel: "c1", body: "Updated native draft" });
      for (const name of ["History", "Files", "Notes", "Receipts"]) expect(screen.getByRole("tab", { name })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Add attachment" })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Submit" }));
      await waitFor(() => expect(postMessage).toHaveBeenCalledWith({ type: "conversation-draft-changed", channel: "c1", body: "" }));
    } finally { view.unmount(); Reflect.deleteProperty(window, "chrome"); }
  });
  it.each([
    ["read timeout", Object.assign(new Error("VNDRLY did not respond in time. Refresh to read the latest records."), { name: "RequestTimeoutError" }), null],
    ["other failure", new Error("Could not load channels."), "Could not load channels."],
  ])("renders the conversation status row appropriately for a %s", async (_kind, error, expected) => {
    const previousRequest = mocks.request.getMockImplementation()!;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await mocks.request.withImplementation((path: string, init?: RequestInit) => {
      if (path === "/channels?limit=100") return Promise.reject(error);
      return previousRequest(path, init);
    }, async () => {
      render(<QueryClientProvider client={client}><CollaborationWorkspace chat /></QueryClientProvider>);
      const chooser = screen.getByRole("region", { name: "Conversation chooser" });
      const channelQuery = ["work-hub", "/channels?limit=100", mocks.user.userId, mocks.user.activeMembershipId];
      await waitFor(() => {
        expect(client.getQueryState(channelQuery)?.error).toBe(error);
        const statusRow = chooser.querySelector('.hub-conversation-chooser-scroll > [role="alert"]');
        expect(statusRow?.textContent ?? null).toBe(expected);
      });
    });
  });
  it("links a ticket comment notification directly to its ticket and comment", async () => {
    mocks.listNotifications.mockResolvedValue([{
      id: 14, userId: 7, type: "comment_added", category: "comments", title: "Jordan Reyes commented on tracking #0042",
      body: "The shift log is attached.", link: "/tickets/42#comment-81", isRead: false, createdAt: "2026-12-01T18:00:00Z",
    }]);
    mount();
    fireEvent.click(await screen.findByRole("button", { name: /^Jordan Reyes commented on tracking #0042:/ }));
    const detail = screen.getByRole("dialog", { name: "Jordan Reyes commented on tracking #0042" });
    expect(within(detail).getByRole("link", { name: "Ticket #0042" }).getAttribute("href")).toBe("/tickets/42#comment-81");
  });
  it("opens Notifications in the full panel and returns Home", async () => {
    mocks.listNotifications.mockResolvedValue([{ id: 7, userId: 7, type: "ticket_assigned", category: "tickets", title: "Assigned inspection", body: "Inspect Pump 14", isRead: false, createdAt: "2026-10-27T05:00:00.000Z" }]);
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
    expect(screen.getByRole("region", { name: "Notifications panel" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Assigned inspection: Inspect Pump 14" }));
    expect(screen.getByRole("dialog", { name: "Assigned inspection" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: "Collapse conversation controls" }));
    expect(screen.getByRole("region", { name: "Notifications panel" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Expand conversation controls" }));
    fireEvent.click(screen.getByRole("button", { name: "Home" }));
    expect(screen.getByRole("region", { name: "Conversation chooser" })).toBeTruthy();
  });
  it("shows the meeting date in the row and its attendees when expanded", async () => {
    const previousRequest = mocks.request.getMockImplementation()!;
    const startsAt = "2020-11-20T14:03:00.000Z";
    await mocks.request.withImplementation((path: string, init?: RequestInit) => {
      if (path.startsWith("/calendar?kind=meetings")) return Promise.resolve({ meetings: [{
        item: { meeting: { title: "Safety briefing" }, occurrence: { id: "m1", startsAt, status: "ended", mandatoryAttendance: true } },
        attendees: ["Alex Rivera", "Jordan Lee"],
      }] });
      return previousRequest(path, init);
    }, async () => {
      mount();
      const row = await screen.findByText("Past", { selector: "summary > span" });
      const summary = row.closest("summary")!;
      const detail = summary.closest("details")!;
      expect(summary.querySelector("time")?.dateTime).toBe(startsAt);
      expect(within(summary).getByRole("img", { name: "Mandatory attendance" })).toBeTruthy();
      expect(detail.open).toBe(false);
      fireEvent.click(summary);
      expect(detail.open).toBe(true);
      expect(within(detail).getAllByRole("listitem").map(item => item.textContent)).toEqual(["Alex Rivera", "Jordan Lee"]);
      fireEvent.click(summary);
      expect(detail.open).toBe(false);
    });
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
  it("uses the notification list badge count, including demo rows and archived exclusions", () => {
    expect(conversationUnreadTotals([], [], [], Date.now(), { calls: 7, notifications: 9 }))
      .toMatchObject({ Notifications: 9, total: 16 });
    expect(conversationUnreadTotals([], [], [{ isRead: false }], Date.now(), { notifications: 0 }))
      .toMatchObject({ Notifications: 0, total: 0 });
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
  it("loads saved drafts, shows thread activity time and sends a reply with its thread root", async () => {
    const previousRequest = mocks.request.getMockImplementation()!;
    const threadUpdatedAt = "2026-09-10T12:00:00Z";
    mocks.request.mockImplementation(async (path: string, init?: RequestInit) => {
      const result = await previousRequest(path, init);
      return path === "/channels/c1/messages" && !init
        ? result.map((message: Record<string, unknown>) => ({ ...message, threadUpdatedAt }))
        : result;
    });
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
    const threadTime = screen.getByText(/^Updated /);
    expect(threadTime.getAttribute("datetime")).toBe(threadUpdatedAt);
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
    expect(screen.queryByLabelText("Search Work Hub")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show Work Hub search" }));
    expect(chooser.contains(screen.getByLabelText("Search Work Hub"))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Hide Work Hub search" }));
    expect(screen.queryByLabelText("Search Work Hub")).toBeNull();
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
  it("shows collapsible notification categories with total counters and two-line rows", async () => {
    mocks.listNotifications.mockResolvedValue([
      { id: 7, userId: 7, type: "ticket_assigned", category: "tickets", dedupeKey: null, title: "Assigned inspection", body: "Inspect Pump 14 before noon.", link: "/tickets/14", isRead: false, createdAt: "2026-10-27T05:00:00.000Z" },
      { id: 8, userId: 7, type: "safety_event_update", category: "safety", dedupeKey: null, title: "Safety review updated", body: "Supervisor notes are available.", link: "/safety/events/8", isRead: true, createdAt: "2026-10-27T04:00:00.000Z" },
      { id: 9, userId: 7, type: "ticket_assigned", category: "tickets", title: "Newer ticket", body: null, isRead: true, createdAt: "2026-10-27T06:00:00.000Z" },
    ]);
    mountSelected();
    await screen.findByText("Original message");
    fireEvent.click(screen.getByRole("button", { name: "Home" }));

    const tree = await screen.findByRole("group", { name: "Notifications" });fireEvent.click(tree.querySelector("summary")!);
    fireEvent.click(tree.querySelector("summary")!);
    await waitFor(() => expect(tree.querySelector("details[aria-label='Tickets notifications']")).toBeTruthy());
    expect(tree.querySelector("details[aria-label='Safety Incidents notifications']")).toBeTruthy();
    expect(screen.getByLabelText("2 Tickets notifications, 1 unread").textContent).toBe("2");
    expect(screen.getByLabelText("1 Safety Incidents notification, 0 unread").textContent).toBe("1");
    expect(within(tree).getByLabelText("Total notifications").textContent).toBe("3");
    expect(tree.querySelector<HTMLTimeElement>("details[aria-label='Tickets notifications'] time")?.dateTime).toBe("2026-10-27T06:00:00.000Z");
    const inspection = screen.getByRole("button", { name: "Assigned inspection: Inspect Pump 14 before noon." });
    const newerTicket = screen.getByRole("button", { name: /^Newer ticket:/ });
    expect(inspection.querySelector("time")?.dateTime).toBe("2026-10-27T05:00:00.000Z");
    expect(newerTicket.querySelector("time")?.dateTime).toBe("2026-10-27T06:00:00.000Z");
  });
  it.each(["overview", "toolbar"])("opens all notification categories with zero results in the %s", async surface => {
    mocks.listNotifications.mockResolvedValue([]);
    mountSelected();
    await screen.findByText("Original message");
    fireEvent.click(screen.getByRole("button", { name: surface === "overview" ? "Home" : "Notifications" }));
    const tree = await screen.findByRole("group", { name: "Notifications" });
    if (surface === "overview") fireEvent.click(tree.querySelector("summary")!);
    const categories = [...tree.querySelectorAll<HTMLDetailsElement>("details.hub-notification-category")];
    expect(categories).toHaveLength(8);
    expect(within(tree).getByLabelText("Total notifications").textContent).toBe(surface === "toolbar" ? "(0)" : "0");
    for (const category of categories) {
      expect(category.querySelector("summary > span:last-child")?.textContent).toBe("0");
      expect(category.querySelector("summary time")).toBeNull();
      expect(category.open).toBe(false);
      fireEvent.click(category.querySelector("summary")!);
      expect(category.open).toBe(true);
      await within(category).findByText("Nothing here.");
    }
  });
  it.each([null, "/square-logo.png"])("uses the square Hotlist company logo when available (%s)", async (partnerLogoSquareUrl) => {
    const list = vi.spyOn(hotlistApi, "list").mockResolvedValue({
      jobs: [{
        id: 32, partnerId: 4, partnerName: "Mesa Field Energy", partnerLogoUrl: "/wide-logo.png", partnerLogoSquareUrl,
        title: "Monitor the site", description: null, locationAddress: "Midland, TX", latitude: null, longitude: null,
        deadline: null, estimatedDurationDays: null, status: "open", createdAt: "2026-10-27T05:00:00.000Z",
      }],
    });
    try {
      const client = new QueryClient();
      const { container } = render(
        <QueryClientProvider client={client}>
          <HotlistNotificationDetails
            notification={{
              id: 1, userId: 7, category: "hotlist", type: "hotlist_match", dedupeKey: null, title: "New opportunity",
              body: null, link: "/?hotlistJob=32", isRead: false, createdAt: "2026-10-27T05:00:00.000Z",
            }}
            vendorId={1}
            preview={false}
            actions={{ markRead: null, close: null }}
            error={null}
          />
        </QueryClientProvider>,
      );
      await screen.findByText("Mesa Field Energy");
      const company = container.querySelector(".hub-hotlist-company")!;
      expect(company.querySelector("img")?.getAttribute("src") ?? null).toBe(partnerLogoSquareUrl);
      expect(Boolean(company.querySelector("svg"))).toBe(!partnerLogoSquareUrl);
    } finally {
      list.mockRestore();
    }
  });
  it("shows labeled sample notifications on the regular local Communications route", async () => {
    vi.stubEnv("MODE", "development");
    mocks.listNotifications.mockResolvedValue([{
      id: 7, userId: 7, type: "ticket_assigned", category: "tickets", title: "Assigned inspection",
      body: "Inspect Pump 14", isRead: false, createdAt: "2026-12-01T18:00:00Z",
    }]);
    try {
      mount();
      const sample = await screen.findByRole("button", { name: /^Training renewal due: Sample/ });
      const real = await screen.findByRole("button", { name: "Assigned inspection: Inspect Pump 14" });
      expect(screen.getByLabelText("Total notifications").textContent).toBe("11");
      for (const title of [
        "Crew assignment updated",
        "New ticket comment",
        "Visitor checked in",
        "Scheduled maintenance",
        "Safety incident reported",
      ]) {
        fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${title}: Sample`) }));
        const detail = screen.getByRole("dialog", { name: title });
        const actions = within(detail).getByRole("group", { name: title === "Safety incident reported" ? "Incident report actions" : "Notification actions" });
        expect(within(actions).getAllByRole("button").map(button => button.textContent)).toEqual(
          title === "New ticket comment" ? ["Mark read", "Reply", "Archive", "Close"] : title === "Safety incident reported" ? ["Mark as read", "Clear incident report", "Close"] : ["Mark read", "Close"],
        );
        if (title === "New ticket comment") {
          expect(detail.classList.contains("hub-notification-detail-full-panel")).toBe(true);
          expect(within(detail).getByRole("link", { name: "Ticket DEMO-H2S-014" }).getAttribute("href")).toBe("/tickets/demo-h2s-014");
          expect(within(detail).getByText("AFE DEMO-AFE-204")).toBeTruthy();
        }
        if (title === "Visitor checked in") {
          expect(detail.classList.contains("hub-notification-detail-full-panel")).toBe(true);
          expect(within(detail).getByRole("link", { name: "DEMO-VISIT-0418" }).getAttribute("href")).toBe("/visits/demo-visit-0418");
          expect(within(detail).getByText("Morgan Ellis")).toBeTruthy();
          expect(within(detail).getByText("Casey Lane")).toBeTruthy();
          const photos = within(detail).getByRole("group", { name: "Visit photos" });
          expect(Array.from(photos.querySelectorAll("button"), button => button.textContent)).toEqual(["Entrance photo", "Tag photo", "Exit photo"]);
          expect(detail.querySelector("img")).toBeNull();
          fireEvent.click(within(photos).getByRole("button", { name: "Tag photo" }));
          const photo = within(screen.getByRole("dialog", { name: "Tag photo" }));
          expect(photo.getByRole("img", { name: "Demo tag photo" }).getAttribute("src")).toBe("/demo/visit-tag.png");
          fireEvent.click(photo.getByRole("button", { name: "Close" }));
          expect(screen.getByRole("dialog", { name: "Visitor checked in" })).toBe(detail);
        }
        expect(detail.querySelector("footer")).toBeNull();
        fireEvent.click(within(actions).getByRole("button", { name: "Close" }));
      }
      fireEvent.click(sample);
      fireEvent.click(within(screen.getByRole("dialog", { name: "Training renewal due" })).getByRole("button", { name: "Mark read" }));
      expect(mocks.markNotificationRead).not.toHaveBeenCalled();
      fireEvent.click(real);
      fireEvent.click(within(screen.getByRole("dialog", { name: "Assigned inspection" })).getByRole("button", { name: "Mark read" }));
      await waitFor(() => expect(mocks.markNotificationRead).toHaveBeenCalledWith(7));
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it("replies to and archives the sample ticket comment inside Communications", async () => {
    window.history.replaceState(null, "", "/work-hub/chat?notificationPreview=1");
    mount();
    fireEvent.click(await screen.findByRole("button", { name: /^New ticket comment:/ }));
    const detail = within(screen.getByRole("dialog", { name: "New ticket comment" }));
    fireEvent.click(detail.getByRole("button", { name: "Reply" }));
    fireEvent.change(detail.getByLabelText("Reply to ticket comment"), { target: { value: "The monitoring hours are confirmed." } });
    fireEvent.click(detail.getByRole("button", { name: "Send reply" }));
    expect(await detail.findByText("Sample reply saved")).toBeTruthy();
    fireEvent.click(detail.getByRole("button", { name: "Archive" }));
    expect(screen.queryByRole("button", { name: /^New ticket comment:/ })).toBeNull();
  });
  it("keeps the local notification preview and its read state in the Communications overview", async () => {
    window.history.replaceState(null, "", "/work-hub/chat?notificationPreview=1");
    mount();

    expect((await screen.findByRole("group", { name: "Notifications" })).hasAttribute("open")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
    const panel = screen.getByRole("region", { name: "Notifications panel" });
    expect(within(panel).getByLabelText("Total notifications").textContent).toBe("(10)");
    expect(within(panel).getByLabelText("9 unread notifications")).toBeTruthy();
    expect(within(panel).getByRole("button", { name: /^Training renewal due:/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Home" }));
    const tree = await screen.findByRole("group", { name: "Notifications" });
    expect(within(tree).getByLabelText("Total notifications").textContent).toBe("10");
    fireEvent.click(within(tree).getByRole("button", { name: /^Training renewal due:/ }));
    const complianceDetail = screen.getByRole("dialog", { name: "Training renewal due" });
    expect(complianceDetail.classList.contains("hub-notification-detail-full-panel")).toBe(true);
    const complianceActions = within(complianceDetail).getByRole("group", { name: "Notification actions" });
    expect(within(complianceActions).getAllByRole("button").map((button) => button.textContent)).toEqual(["Mark read", "Update", "Add photo", "Close"]);
    expect(complianceDetail.querySelector("footer")).toBeNull();
    fireEvent.click(within(complianceActions).getByRole("button", { name: "Close" }));
    const hotlist = within(tree).getByRole("link", { name: "Open Hotlist" });
    expect(hotlist.getAttribute("href")).toBe("/#hotlist");
    expect(hotlist.querySelector("svg")).toBeTruthy();
    fireEvent.click(within(tree).getByRole("button", { name: /New Hotlist opportunity/ }));
    const opportunity = screen.getByRole("dialog", { name: "New Hotlist opportunity" });
    expect(within(opportunity).getByText("Mesa Field Energy")).toBeTruthy();
    expect(within(opportunity).getByText("H2S services")).toBeTruthy();
    expect(within(opportunity).getByText("32 mi away · 75 mi radius")).toBeTruthy();
    expect(within(opportunity).getByRole("img", { name: "Street map around the job location" }).getAttribute("src")).toMatch(/^https:\/\//);
    expect(within(opportunity).getByRole("link", { name: "Apple Maps" }).getAttribute("href")).toContain("daddr=31.991%2C-102.082");
    expect(within(opportunity).getByRole("link", { name: "Google Maps" }).getAttribute("href")).toContain("destination=31.991%2C-102.082");
    expect(opportunity.querySelector("header > time")?.getAttribute("datetime")).toBeTruthy();
    expect(opportunity.querySelector("footer")).toBeNull();
    const actionGroup = within(opportunity).getByRole("group", { name: "Hotlist actions" });
    const actions = within(actionGroup).getAllByRole("button");
    const map = within(opportunity).getByRole("img", { name: "Street map around the job location" });
    expect(map.compareDocumentPosition(actionGroup) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(actions.map(action => action.textContent)).toEqual(["Mark read", "Make a bid", "Close"]);
    fireEvent.click(actions[1]);
    const bid = screen.getByRole("dialog", { name: /Preview bid/ });
    expect((within(bid).getByTestId("button-submit-bid") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(bid).getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    const ticketTitle = "Ticket DEMO-H2S-014 · H2S service ticket completed";
    const ticket = within(tree).getByRole("button", { name: `${ticketTitle}: Sample · Partner approved · Ready for billing · $5,344.00` });
    const rowTotal = within(ticket).getByText("$5,344.00");
    expect(rowTotal.getAttribute("data-paid")).toBe("false");
    fireEvent.click(ticket);
    const ticketDetail = screen.getByRole("dialog", { name: ticketTitle });
    expect(ticketDetail.classList.contains("hub-notification-detail-full-panel")).toBe(true);
    const factSheet = within(ticketDetail).getByRole("region", { name: "Sample field fact sheet" });
    expect(within(factSheet).getByText("DEMO-AFE-204")).toBeTruthy();
    expect(within(factSheet).getByText("Approved for billing")).toBeTruthy();
    const ticketActions = within(within(ticketDetail).getByRole("group", { name: "Ticket actions" })).getAllByRole("button");
    expect(ticketActions.map((action) => action.textContent)).toEqual(["Mark read", "Nudge", "Mark as paid", "Cancel unpaid", "Close"]);
    fireEvent.click(ticketActions[1]);
    const nudge = within(ticketDetail).getByTestId("ticket-nudge-panel");
    expect(within(nudge).getByTestId("input-nudge-message")).toBeTruthy();
    expect((within(nudge).getByTestId("button-nudge-up") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(ticketActions[1]);
    const billingTable = within(factSheet).getByRole("table", { name: "Sample billing breakdown" });
    const billedTotal = within(billingTable).getByRole("cell", { name: "$5,344.00" });
    expect(billedTotal.getAttribute("data-paid")).toBe("false");
    expect(billingTable.querySelector("tfoot time")).toBeNull();
    const paymentTime = Date.now();
    fireEvent.click(ticketActions[2]);
    expect(billedTotal.getAttribute("data-paid")).toBe("true");
    expect(rowTotal.getAttribute("data-paid")).toBe("true");
    const paymentTimeLabel = billingTable.querySelector<HTMLTimeElement>("tfoot td:nth-child(2) time")!;
    expect(paymentTimeLabel.getAttribute("data-paid")).toBe("true");
    const timestamp = Date.parse(paymentTimeLabel.dateTime);
    expect(timestamp).toBeGreaterThanOrEqual(paymentTime);
    expect(timestamp).toBeLessThanOrEqual(Date.now());
    expect(within(ticketDetail).queryByRole("button", { name: "Mark as paid" })).toBeNull();
    expect(within(ticketDetail).queryByRole("button", { name: "Cancel unpaid" })).toBeNull();
    fireEvent.click(ticketActions[0]);

    expect(within(tree).getByLabelText("2 Tickets notifications, 0 unread")).toBeTruthy();
    expect(ticket.getAttribute("data-read")).toBe("true");
    expect(mocks.markNotificationRead).not.toHaveBeenCalled();
    fireEvent.click(hotlist);
    expect(window.location.pathname).toBe("/");
    expect(window.location.hash).toBe("#hotlist");
  });
  it("updates the sample credential with photo proof and shows it pending office verification", async () => {
    window.history.replaceState(null, "", "/work-hub/chat?notificationPreview=1");
    mount();
    const notice = await screen.findByRole("button", { name: /^Training renewal due:/ });
    fireEvent.click(notice);
    const detail = screen.getByRole("dialog", { name: "Training renewal due" });
    const training = within(detail).getByRole("region", { name: "VNDRLY/U training option" });
    expect(within(training).getByRole("link").getAttribute("href")).toBe("/work-hub/bundle/VUC001");
    expect(within(training).getByRole("button", { name: "Enroll in VNDRLY/U" })).toBeTruthy();
    fireEvent.click(within(detail).getByRole("button", { name: "Update" }));
    const submit = within(detail).getByRole("button", { name: "Submit for verification" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(within(detail).getByLabelText("Credential number"), { target: { value: "DEMO-PEC-105" } });
    fireEvent.change(within(detail).getByLabelText("Expiration date"), { target: { value: "2027-12-08" } });
    fireEvent.click(within(detail).getByRole("button", { name: "Add photo" }));
    fireEvent.click(within(detail).getByRole("button", { name: "Certificate" }));
    expect(within(detail).getByLabelText("Certificate photo")).toBeTruthy();
    fireEvent.click(within(detail).getByRole("button", { name: "Vertical card" }));
    expect(within(detail).getByLabelText("Back photo (optional)")).toBeTruthy();
    fireEvent.click(within(detail).getByRole("button", { name: "Horizontal card" }));
    fireEvent.change(within(detail).getByLabelText("Front photo"), {
      target: { files: [new File(["sample front"], "pec-front.jpg", { type: "image/jpeg" })] },
    });
    fireEvent.change(within(detail).getByLabelText("Back photo (optional)"), {
      target: { files: [new File(["sample back"], "pec-back.jpg", { type: "image/jpeg" })] },
    });
    fireEvent.click(submit);
    expect((await within(detail).findByRole("status")).textContent).toBe("Pending office verification");
    fireEvent.click(within(detail).getByRole("button", { name: "Close" }));
    fireEvent.click(notice);
    const reopened = screen.getByRole("dialog", { name: "Training renewal due" });
    expect(within(reopened).getByText("DEMO-PEC-105")).toBeTruthy();
    expect(within(reopened).getByText("2027-12-08")).toBeTruthy();
    expect(within(reopened).getByText("pec-front.jpg · pec-back.jpg")).toBeTruthy();
  });
  it.each([
    ["admin", "Enroll in VNDRLY/U", "Sample training assigned"],
    ["member", "Request VNDRLY/U", "Sample request pending office approval"],
  ])("uses the active company role on the sample training card (%s)", async (role, label, result) => {
    mocks.user = {
      userId: 7, role: "vendor", vendorId: 1, partnerId: null, activeMembershipId: 11,
      availableMemberships: [{ id: 11, role }, { id: 12, role: "admin" }],
    };
    window.history.replaceState(null, "", "/work-hub/chat?notificationPreview=1");
    mount();
    fireEvent.click(await screen.findByRole("button", { name: /^Training renewal due:/ }));
    const training = within(screen.getByRole("region", { name: "VNDRLY/U training option" }));
    expect(training.getAllByRole("button")).toHaveLength(1);
    fireEvent.click(training.getByRole("button", { name: label }));
    expect(training.getByText(result)).toBeTruthy();
    expect(mocks.request.mock.calls.some(([path]) => path.startsWith("/catalog/training/"))).toBe(false);
  });
  it("saves a linked employee credential renewal with private photo evidence", async () => {
    mocks.user = { ...mocks.user, role: "field_employee" };
    mocks.listNotifications.mockResolvedValue([{
      id: 10, userId: 7, type: "cert_expiring", category: "compliance", title: "Certification expires in 60 days",
      body: "H2S certificate expires soon.", link: "/profile?section=compliance&credentialId=31",
      isRead: false, createdAt: "2026-12-01T18:00:00Z",
    }]);
    let credential = {
      id: 31, employeeId: 12, name: "H2S certificate", certNumber: "H2S-041", issuer: "Example Training",
      issuedDate: "2025-12-08", expirationDate: "2026-12-08", vendorVerifiedAt: "2025-12-09T12:00:00Z",
    };
    const postUpdate = vi.fn();
    const fetcher = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const path = new URL(input instanceof Request ? input.url : String(input), window.location.origin).pathname;
      if (path === "/api/field/me") return Response.json({ employeeId: 12 });
      if (path === "/api/field-employees/12/certifications") return Response.json([credential]);
      if (path === "/api/storage/uploads/request-url") return Response.json({ uploadURL: "/signed-renewal", objectPath: "/objects/renewal.jpg" });
      if (path === "/signed-renewal") return new Response(null, { status: 204 });
      if (path === "/api/storage/uploads/finalize") {
        expect(JSON.parse(String(init?.body))).toMatchObject({ visibility: "private" });
        return Response.json({});
      }
      if (path === "/api/field-employees/12/certifications/31" && init?.method === "PATCH") {
        const patch = JSON.parse(String(init.body));
        postUpdate(patch);
        credential = { ...credential, ...patch, vendorVerifiedAt: null };
        return Response.json(credential);
      }
      return Response.json([]);
    });
    try {
      render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <NotificationTree />
      </QueryClientProvider>);
      fireEvent.click(await screen.findByRole("button", { name: /^Certification expires in 60 days:/ }));
      const detail = screen.getByRole("dialog", { name: "Certification expires in 60 days" });
      expect(await within(detail).findByRole("heading", { name: "H2S certificate" })).toBeTruthy();
      fireEvent.click(within(detail).getByRole("button", { name: "Add photo" }));
      fireEvent.click(within(detail).getByRole("button", { name: "Certificate" }));
      fireEvent.change(within(detail).getByLabelText("Certificate photo"), {
        target: { files: [new File(["sample photo"], "h2s-card.jpg", { type: "image/jpeg" })] },
      });
      fireEvent.change(within(detail).getByLabelText("Expiration date"), { target: { value: "2027-12-08" } });
      fireEvent.click(within(detail).getByRole("button", { name: "Submit for verification" }));
      expect((await within(detail).findByText("Pending office verification")).textContent).toBe("Pending office verification");
      expect(postUpdate).toHaveBeenCalledWith({
        certNumber: "H2S-041", issuer: "Example Training", issuedDate: "2025-12-08", expirationDate: "2027-12-08",
        documentPath: "/objects/renewal.jpg", documentUrl: "/api/storage/objects/renewal.jpg",
      });
    } finally {
      fetcher.mockRestore();
    }
  });
  it("shows the approved service ticket fact sheet and allows archival after payment", async () => {
    window.history.replaceState(null, "", "/work-hub/chat?notificationPreview=1");
    mount();
    const tickets = await screen.findByRole("group", { name: "Tickets notifications" });
    fireEvent.click(within(tickets).getByRole("button", { name: /^Service ticket approved:/ }));
    const detail = screen.getByRole("dialog", { name: "Service ticket approved" });
    const factSheet = within(detail).getByRole("region", { name: "Sample field fact sheet" });
    for (const value of ["DEMO-H2S-014", "DEMO-AFE-204", "Mesa Field, Pad 12", "H2S monitoring and standby", "$5,344.00"]) {
      expect(within(factSheet).getByText(value)).toBeTruthy();
    }
    expect(factSheet.querySelector("time")?.dateTime).toBeTruthy();
    const charges = within(factSheet).getByRole("table", { name: "Sample billing breakdown" });
    expect(within(charges).getByRole("rowheader", { name: "Technician labor" })).toBeTruthy();
    expect(within(charges).getByRole("rowheader", { name: "Monitoring equipment" })).toBeTruthy();
    const actions = within(detail).getAllByRole("button");
    expect(actions.map((action) => action.textContent)).toEqual(["Mark as read", "Close"]);
    fireEvent.click(actions[0]);
    expect(detail).toBe(screen.getByRole("dialog", { name: "Service ticket approved" }));
    const approvalRow = within(tickets).getByRole("button", { name: /^Service ticket approved:/ });
    expect(approvalRow.getAttribute("data-read")).toBe("true");
    fireEvent.click(actions[1]);
    expect(screen.queryByRole("dialog", { name: "Service ticket approved" })).toBeNull();

    fireEvent.click(within(tickets).getByRole("button", { name: /DEMO-H2S-014.*completed/ }));
    const completed = screen.getByRole("dialog", { name: /DEMO-H2S-014.*completed/ });
    fireEvent.click(within(completed).getByRole("button", { name: "Mark as paid" }));
    const paidAt = completed.querySelector<HTMLTimeElement>("tfoot time")?.dateTime;
    expect(paidAt).toBeTruthy();
    fireEvent.click(within(completed).getByRole("button", { name: "Close" }));

    fireEvent.click(approvalRow);
    const paidApproval = screen.getByRole("dialog", { name: "Service ticket approved" });
    expect(paidApproval.querySelector("time[data-paid=true]")?.getAttribute("datetime")).toBe(paidAt);
    fireEvent.click(within(paidApproval).getByRole("button", { name: "Archive" }));
    expect(screen.queryByRole("dialog", { name: "Service ticket approved" })).toBeNull();
    expect(within(tickets).queryByRole("button", { name: /^Service ticket approved:/ })).toBeNull();
    expect(within(tickets).queryByRole("button", { name: /DEMO-H2S-014.*completed/ })).toBeNull();
  });
  it("cancels an unpaid sample ticket notification while retaining its fact sheet", async () => {
    window.history.replaceState(null, "", "/work-hub/chat?notificationPreview=1");
    mount();
    const tickets = await screen.findByRole("group", { name: "Tickets notifications" });
    fireEvent.click(within(tickets).getByRole("button", { name: /DEMO-H2S-014.*Ready for billing/ }));
    const detail = screen.getByRole("dialog", { name: /DEMO-H2S-014/ });
    const cancel = within(detail).getByRole("button", { name: "Cancel unpaid" });
    fireEvent.click(cancel);
    fireEvent.click(within(detail).getByRole("button", { name: "Keep ticket active" }));
    expect(within(detail).getByRole("button", { name: "Mark as paid" })).toBeTruthy();
    fireEvent.click(cancel);
    fireEvent.click(within(detail).getByRole("button", { name: "Confirm cancellation" }));

    expect(within(detail).queryByRole("button", { name: "Mark as paid" })).toBeNull();
    expect(within(detail).queryByRole("button", { name: "Nudge" })).toBeNull();
    const factSheet = within(detail).getByRole("region", { name: "Sample field fact sheet" });
    expect(within(factSheet).getByRole("cell", { name: "$5,344.00" })).toBeTruthy();
    const cancelledAt = factSheet.querySelector("tfoot td:nth-child(2) time[data-cancelled=true]") as HTMLTimeElement;
    const history = within(detail).getByRole("region", { name: "Ticket history" });
    expect(history.querySelector("time")?.dateTime).toBe(cancelledAt.dateTime);
    fireEvent.click(within(detail).getByRole("button", { name: "Close" }));
    fireEvent.click(within(tickets).getByRole("button", { name: /DEMO-H2S-014.*Cancelled unpaid/ }));
    expect(screen.getByRole("region", { name: "Ticket history" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(within(tickets).getByRole("button", { name: /^Service ticket approved: Sample · Cancelled unpaid/ }));
    const approval = screen.getByRole("dialog", { name: "Service ticket approved" });
    expect(approval.querySelector("time[data-cancelled=true]")?.getAttribute("datetime")).toBe(cancelledAt.dateTime);
    fireEvent.click(within(approval).getByRole("button", { name: "Archive" }));
    expect(within(tickets).queryByRole("button", { name: /Cancelled unpaid/ })).toBeNull();
    expect(mocks.markNotificationRead).not.toHaveBeenCalled();
  });
  it("previews amending and resubmitting a kickback notification without leaving the ticket panel", async () => {
    window.history.replaceState(null, "", "/work-hub/chat?notificationPreview=1");
    mount();

    const kickbacks = await screen.findByRole("group", { name: "Kickbacks notifications" });
    const notice = within(kickbacks).getByRole("button", { name: /DEMO-H2S-015.*kicked back/ });
    expect(notice.querySelector(".hub-kickback-title")).toBeTruthy();
    fireEvent.click(notice);

    const ticket = screen.getByRole("dialog", { name: /DEMO-H2S-015.*kicked back/ });
    const resubmit = within(ticket).getByRole("button", { name: "Resubmit sample" }) as HTMLButtonElement;
    const actions = within(ticket).getByRole("group", { name: "Ticket actions" });
    expect(within(actions).getAllByRole("button")).toEqual([
      within(ticket).getByRole("button", { name: "Mark read" }),
      resubmit,
      within(ticket).getByRole("button", { name: "Mark as paid" }),
      within(ticket).getByRole("button", { name: "Cancel unpaid" }),
      within(ticket).getByRole("button", { name: "Close" }),
    ]);
    expect(resubmit.disabled).toBe(true);
    expect(within(ticket).getByRole("cell", { name: "$5,344.00" })).toBeTruthy();
    fireEvent.click(within(ticket).getByRole("button", { name: "Edit AFE number DEMO-AFE-204" }));
    fireEvent.change(within(ticket).getByRole("textbox", { name: "AFE number" }), { target: { value: "DEMO-AFE-205" } });
    const laborRow = within(ticket).getByRole("rowheader", { name: "Technician labor" }).closest("tr")!;
    expect(within(ticket).getByText("2 technicians · 48 labor hours").closest("button")).toBeNull();
    const laborTrigger = within(laborRow).getByRole("button", { name: /^Edit crew labor:/ });
    fireEvent.click(laborTrigger);
    const laborEditor = within(ticket).getByRole("group", { name: "Crew labor editor" });
    expect(laborEditor.closest("tr")).toBe(laborRow);
    expect(within(laborEditor).getByRole("heading", { name: "Crew labor" })).toBeTruthy();
    const hours = within(laborEditor).getByRole("spinbutton", { name: "Hours per technician" });
    expect((hours as HTMLInputElement).value).toBe("24");
    fireEvent.change(hours, { target: { value: "15" } });
    expect(within(ticket).getByRole("cell", { name: "$3,634.00" })).toBeTruthy();
    fireEvent.change(within(laborEditor).getByRole("textbox", { name: "Labor hourly rate (USD)" }), { target: { value: "90" } });
    fireEvent.click(within(ticket).getByRole("button", { name: /^Edit Monitoring equipment:/ }));
    expect(within(ticket).queryByRole("group", { name: "Crew labor editor" })).toBeNull();
    const equipmentEditor = within(ticket).getByRole("group", { name: "Equipment rentals editor" });
    expect(equipmentEditor.closest("tr")).toBe(within(ticket).getByRole("rowheader", { name: "Monitoring equipment" }).closest("tr"));
    fireEvent.click(laborTrigger);
    expect(within(ticket).queryByRole("group", { name: "Equipment rentals editor" })).toBeNull();
    const reopenedLabor = within(ticket).getByRole("group", { name: "Crew labor editor" });
    expect((within(reopenedLabor).getByRole("spinbutton", { name: "Hours per technician" }) as HTMLInputElement).value).toBe("15");
    fireEvent.click(within(reopenedLabor).getByRole("button", { name: "Done" }));
    expect(within(ticket).queryByRole("spinbutton", { name: "Equipment hours" })).toBeNull();
    for (const [charge, quantityLabel, quantity, rateLabel, rate] of [
      ["Monitoring equipment", "Equipment hours", "12", "Equipment hourly rate (USD)", "30"],
      ["Mileage", "Billable miles", "60", "Mileage rate (USD)", "1"],
      ["Per diem", "Per diem quantity", "3", "Per diem rate (USD)", "70"],
    ]) {
      fireEvent.click(within(ticket).getByRole("button", { name: new RegExp(`^Edit ${charge}:`) }));
      const editor = within(ticket).getByRole("group", { name: charge === "Monitoring equipment" ? "Equipment rentals editor" : `${charge} editor` });
      const rateInput = within(editor).getByRole("textbox", { name: rateLabel });
      if (charge === "Monitoring equipment") {
        expect((rateInput as HTMLInputElement).value).toBe("25.00");
        fireEvent.change(rateInput, { target: { value: "50000.00" } });
        expect((rateInput as HTMLInputElement).value).toBe("50000.00");
        expect(within(ticket).getByRole("cell", { name: "$1,200,000.00" })).toBeTruthy();
        const pieces = within(editor).getByRole("spinbutton", { name: "Pieces of equipment" });
        fireEvent.change(pieces, { target: { value: "3" } });
        expect(within(ticket).getByRole("cell", { name: "$3,600,000.00" })).toBeTruthy();
        fireEvent.change(pieces, { target: { value: "1" } });
      }
      fireEvent.change(within(editor).getByRole("spinbutton", { name: quantityLabel }), { target: { value: quantity } });
      fireEvent.change(rateInput, { target: { value: rate } });
      fireEvent.click(within(editor).getByRole("button", { name: "Done" }));
    }
    expect(within(ticket).getByRole("cell", { name: "$3,330.00" })).toBeTruthy();
    expect(within(ticket).queryByRole("button", { name: "Edit equipment rentals" })).toBeNull();
    fireEvent.click(within(ticket).getByRole("button", { name: /^Edit Monitoring equipment:/ }));
    const rentals = within(ticket).getByRole("group", { name: "Equipment rentals editor" });
    expect(within(rentals).getByRole("heading", { name: "Equipment rental" }).parentElement?.querySelector("svg")).toBeTruthy();
    const equipmentPicker = within(rentals).getByRole("combobox", { name: "Equipment rental" });
    expect(within(equipmentPicker).getByRole("option", { name: "Cranes and rigging" })).toBeTruthy();
    expect(within(equipmentPicker).getAllByRole("option").at(-1)?.textContent).toBe("Other");
    for (const [index, name] of ["Generator", "Air compressor", "Light tower", "Portable pump"].entries()) {
      const editor = within(ticket).getByRole("group", { name: "Equipment rentals editor" });
      const picker = within(editor).getByRole("combobox", { name: "Equipment rental" });
      if (index === 0) fireEvent.change(picker, { target: { value: "category:Generators and light towers" } });
      else if (index === 1) fireEvent.change(picker, { target: { value: "category:Other" } });
      else fireEvent.click(within(editor).getByRole("button", { name: "Add another" }));
      const rental = within(ticket).getByRole("group", { name: `Rental ${index + 2}` });
      const equipmentName = within(rental).getByRole("textbox", { name: "Equipment name" }) as HTMLInputElement;
      if (index === 0) expect(equipmentName.value).toBe("Generators and light towers");
      if (index === 1) expect(equipmentName.value).toBe("");
      fireEvent.change(equipmentName, { target: { value: name } });
      const pieces = within(rental).getByRole("spinbutton", { name: "Pieces of equipment" }) as HTMLInputElement;
      expect(pieces.value).toBe("");
      fireEvent.change(pieces, { target: { value: "1" } });
      fireEvent.change(within(rental).getByRole("spinbutton", { name: "Rental hours" }), { target: { value: "2" } });
      fireEvent.change(within(rental).getByRole("textbox", { name: "Hourly rate (USD)" }), { target: { value: "10" } });
      expect(within(ticket).getByRole("rowheader", { name })).toBeTruthy();
    }
    fireEvent.click(within(within(ticket).getByRole("group", { name: "Equipment rentals editor" })).getByRole("button", { name: "Done" }));
    expect(within(ticket).getByText("5 pieces of equipment").tagName).toBe("DD");
    expect(within(ticket).getByRole("cell", { name: "$3,410.00" })).toBeTruthy();
    const removeMonitoring = within(ticket).getByRole("button", { name: "Remove Monitoring equipment" });
    expect(removeMonitoring.previousElementSibling?.textContent).toBe("1 × 12 hr × $30.00");
    expect(removeMonitoring.closest("tr")?.children).toHaveLength(3);
    fireEvent.click(removeMonitoring);
    expect(within(ticket).queryByRole("rowheader", { name: "Monitoring equipment" })).toBeNull();
    expect(within(ticket).getByText("4 pieces of equipment").tagName).toBe("DD");
    expect(within(ticket).getByRole("cell", { name: "$3,050.00" })).toBeTruthy();
    fireEvent.submit(resubmit.closest("form")!);

    expect(screen.getByRole("dialog", { name: /DEMO-H2S-015.*resubmitted/ })).toBe(ticket);
    expect(within(ticket).getByText(/changed 48 to 30 labor hours/)).toBeTruthy();
    expect(within(ticket).getByText("Changed AFE from DEMO-AFE-204 to DEMO-AFE-205.")).toBeTruthy();
    expect(within(ticket).getByText("Per diem changed from 2 × $65.00 to 3 × $70.00.")).toBeTruthy();
    expect(within(ticket).getByText("Added Portable pump · 2 hours × $10.00.")).toBeTruthy();
    expect(within(ticket).getByText("Removed Monitoring equipment.")).toBeTruthy();
    expect(within(kickbacks).getByRole("button", { name: /DEMO-H2S-015.*Awaiting partner review/ })).toBeTruthy();
  });
  it.each([
    { action: "Mark as paid", outcome: "Paid in preview", dateAttribute: "data-paid" },
    { action: "Cancel unpaid", outcome: "Cancelled unpaid", dateAttribute: "data-cancelled" },
  ])("finalizes a kickback notification from $action and keeps the fact sheet", async ({ action, outcome, dateAttribute }) => {
    window.history.replaceState(null, "", "/work-hub/chat?notificationPreview=1");
    mount();
    const kickbacks = await screen.findByRole("group", { name: "Kickbacks notifications" });
    fireEvent.click(within(kickbacks).getByRole("button", { name: /DEMO-H2S-015.*kicked back/ }));
    const detail = screen.getByRole("dialog", { name: /DEMO-H2S-015/ });
    fireEvent.click(within(detail).getByRole("button", { name: action }));
    if (action === "Cancel unpaid") fireEvent.click(within(detail).getByRole("button", { name: "Confirm cancellation" }));

    expect(within(detail).queryByRole("button", { name: "Resubmit sample" })).toBeNull();
    expect(within(detail).queryByRole("button", { name: "Mark as paid" })).toBeNull();
    expect(within(detail).queryByRole("button", { name: "Cancel unpaid" })).toBeNull();
    expect(detail.querySelector(`tfoot td:nth-child(2) time[${dateAttribute}=true]`)).toBeTruthy();
    expect(within(detail).getByRole("cell", { name: "$5,344.00" })).toBeTruthy();
    expect(within(kickbacks).queryByRole("button", { name: /DEMO-H2S-015/ })).toBeNull();
    fireEvent.click(within(detail).getByRole("button", { name: "Close" }));
    const tickets = screen.getByRole("group", { name: "Tickets notifications" });
    fireEvent.click(within(tickets).getByRole("button", { name: new RegExp(`DEMO-H2S-015.*${outcome}`) }));
    const finalized = screen.getByRole("dialog", { name: new RegExp(`DEMO-H2S-015.*${outcome}`) });
    fireEvent.click(within(finalized).getByRole("button", { name: "Archive" }));
    expect(within(tickets).queryByRole("button", { name: /DEMO-H2S-015/ })).toBeNull();
  });
  it("itemizes technicians billed at different hourly rates in the kickback notification", async () => {
    window.history.replaceState(null, "", "/work-hub/chat?notificationPreview=1");
    mount();

    const kickbacks = await screen.findByRole("group", { name: "Kickbacks notifications" });
    fireEvent.click(within(kickbacks).getByRole("button", { name: /DEMO-H2S-015.*kicked back/ }));
    const ticket = screen.getByRole("dialog", { name: /DEMO-H2S-015.*kicked back/ });
    fireEvent.click(within(ticket).getByRole("button", { name: /^Edit crew labor:/ }));
    const firstEditor = within(ticket).getByRole("group", { name: "Crew labor editor" });
    fireEvent.change(within(firstEditor).getByRole("spinbutton", { name: "Technicians" }), { target: { value: "1" } });
    fireEvent.click(within(firstEditor).getByRole("button", { name: "Add another" }));

    const secondEditor = within(ticket).getByRole("group", { name: "Crew labor editor" });
    const technicians = within(secondEditor).getByRole("spinbutton", { name: "Technicians" }) as HTMLInputElement;
    const hours = within(secondEditor).getByRole("spinbutton", { name: "Hours per technician" }) as HTMLInputElement;
    const rate = within(secondEditor).getByRole("textbox", { name: "Labor hourly rate (USD)" }) as HTMLInputElement;
    expect([technicians.value, hours.value, rate.value]).toEqual(["", "", ""]);
    fireEvent.change(technicians, { target: { value: "1" } });
    fireEvent.change(hours, { target: { value: "24" } });
    fireEvent.change(rate, { target: { value: "140" } });
    fireEvent.click(within(secondEditor).getByRole("button", { name: "Done" }));

    const [firstRow, secondRow] = within(ticket).getAllByRole("rowheader", { name: /^Technician labor/ }).map((header) => header.closest("tr")!);
    expect(within(firstRow).getByRole("button", { name: /1 tech × 24 hr × \$95\.00/ })).toBeTruthy();
    expect(within(firstRow).getByRole("cell", { name: "$2,280.00" })).toBeTruthy();
    expect(within(secondRow).getByRole("button", { name: /1 tech × 24 hr × \$140\.00/ })).toBeTruthy();
    expect(within(secondRow).getByRole("cell", { name: "$3,360.00" })).toBeTruthy();
    expect(within(ticket).getByText("2 technicians · 48 labor hours")).toBeTruthy();
    expect(within(ticket).getByRole("cell", { name: "$6,424.00" })).toBeTruthy();

    const removeLabor = within(firstRow).getByRole("button", { name: "Remove Technician labor" });
    expect(removeLabor.previousElementSibling?.textContent).toBe("1 tech × 24 hr × $95.00");
    expect(firstRow.children).toHaveLength(3);
    fireEvent.click(removeLabor);
    expect(within(ticket).queryByRole("rowheader", { name: "Technician labor" })).toBeNull();
    expect(within(secondRow).getByRole("cell", { name: "$3,360.00" })).toBeTruthy();
    expect(within(ticket).getByText("1 technician · 24 labor hours")).toBeTruthy();
    expect(within(ticket).getByRole("cell", { name: "$4,144.00" })).toBeTruthy();

    fireEvent.click(within(ticket).getByRole("button", { name: "Resubmit sample" }));
    expect(within(ticket).getByText("Removed Technician labor.")).toBeTruthy();
    expect(within(ticket).getByText(/Added Technician labor 2.*24 hours × \$140\.00/)).toBeTruthy();
    expect(within(ticket).getByRole("cell", { name: "$4,144.00" })).toBeTruthy();
  });
  it("itemizes mileage with separate distances and rates in the kickback notification", async () => {
    window.history.replaceState(null, "", "/work-hub/chat?notificationPreview=1");
    mount();
    const kickbacks = await screen.findByRole("group", { name: "Kickbacks notifications" });
    fireEvent.click(within(kickbacks).getByRole("button", { name: /DEMO-H2S-015.*kicked back/ }));
    const ticket = screen.getByRole("dialog", { name: /DEMO-H2S-015.*kicked back/ });
    fireEvent.click(within(ticket).getByRole("button", { name: /^Edit Mileage:/ }));
    fireEvent.click(within(within(ticket).getByRole("group", { name: "Mileage editor" })).getByRole("button", { name: "Add another" }));
    const editor = within(ticket).getByRole("group", { name: "Mileage editor" });
    const miles = within(editor).getByRole("spinbutton", { name: "Billable miles" }) as HTMLInputElement;
    const rate = within(editor).getByRole("textbox", { name: "Mileage rate (USD)" }) as HTMLInputElement;
    expect([miles.value, rate.value]).toEqual(["", ""]);
    fireEvent.change(miles, { target: { value: "36" } });
    fireEvent.change(rate, { target: { value: "0.72" } });
    fireEvent.click(within(editor).getByRole("button", { name: "Done" }));

    const first = within(ticket).getByRole("rowheader", { name: "Mileage" }).closest("tr")!;
    const second = within(ticket).getByRole("rowheader", { name: "Mileage 2" }).closest("tr")!;
    expect(within(first).getByRole("button", { name: "Edit Mileage: 72 miles × $0.75" })).toBeTruthy();
    const secondTrigger = within(second).getByRole("button", { name: "Edit Mileage 2: 36 miles × $0.72" });
    expect(within(second).getByRole("cell", { name: "$25.92" })).toBeTruthy();
    expect(within(ticket).getByRole("cell", { name: "$5,369.92" })).toBeTruthy();
    fireEvent.click(secondTrigger);
    expect(within(second).getByRole("group", { name: "Mileage editor" })).toBeTruthy();
    fireEvent.click(within(first).getByRole("button", { name: "Remove Mileage" }));
    expect(within(second).getByRole("cell", { name: "$25.92" })).toBeTruthy();
    expect(within(ticket).getByRole("cell", { name: "$5,315.92" })).toBeTruthy();
    fireEvent.click(within(within(second).getByRole("group", { name: "Mileage editor" })).getByRole("button", { name: "Done" }));
    fireEvent.click(within(ticket).getByRole("button", { name: "Resubmit sample" }));
    expect(within(ticket).getByText("Added Mileage 2 · 36 miles × $0.72.")).toBeTruthy();
  });
  it("edits or removes mileage and itemizes per diem rates in the kickback notification", async () => {
    window.history.replaceState(null, "", "/work-hub/chat?notificationPreview=1");
    mount();

    const kickbacks = await screen.findByRole("group", { name: "Kickbacks notifications" });
    fireEvent.click(within(kickbacks).getByRole("button", { name: /DEMO-H2S-015.*kicked back/ }));
    const ticket = screen.getByRole("dialog", { name: /DEMO-H2S-015.*kicked back/ });
    fireEvent.click(within(ticket).getByRole("button", { name: /^Edit Mileage:/ }));
    const mileage = within(ticket).getByRole("group", { name: "Mileage editor" });
    expect(mileage.closest("tr")).toBe(within(ticket).getByRole("rowheader", { name: "Mileage" }).closest("tr"));
    fireEvent.change(within(mileage).getByRole("textbox", { name: "Mileage rate (USD)" }), { target: { value: "0.65" } });
    expect(within(ticket).getByRole("cell", { name: "$46.80" })).toBeTruthy();

    fireEvent.click(within(ticket).getByRole("button", { name: /^Edit Per diem:/ }));
    expect(within(ticket).queryByRole("group", { name: "Mileage editor" })).toBeNull();
    const perDiem = within(ticket).getByRole("group", { name: "Per diem editor" });
    expect(perDiem.closest("tr")).toBe(within(ticket).getByRole("rowheader", { name: "Per diem" }).closest("tr"));
    fireEvent.change(within(perDiem).getByRole("spinbutton", { name: "Per diem quantity" }), { target: { value: "1" } });
    fireEvent.change(within(perDiem).getByRole("textbox", { name: "Per diem rate (USD)" }), { target: { value: "140" } });
    fireEvent.click(within(perDiem).getByRole("button", { name: "Add another" }));
    const nextPerDiem = within(ticket).getByRole("group", { name: "Per diem editor" });
    const nextRate = within(nextPerDiem).getByRole("textbox", { name: "Per diem rate (USD)" }) as HTMLInputElement;
    expect(nextRate.value).toBe("");
    fireEvent.change(within(nextPerDiem).getByRole("spinbutton", { name: "Per diem quantity" }), { target: { value: "1" } });
    fireEvent.change(nextRate, { target: { value: "250" } });
    fireEvent.click(within(nextPerDiem).getByRole("button", { name: "Done" }));

    const removeMileage = within(ticket).getByRole("button", { name: "Remove Mileage" });
    expect(removeMileage.previousElementSibling?.textContent).toBe("72 miles × $0.65");
    fireEvent.click(removeMileage);
    expect(within(ticket).queryByRole("rowheader", { name: "Mileage" })).toBeNull();
    expect(within(ticket).getByRole("cell", { name: "$140.00" })).toBeTruthy();
    expect(within(ticket).getByRole("cell", { name: "$250.00" })).toBeTruthy();
    expect(within(ticket).getByRole("cell", { name: "$5,550.00" })).toBeTruthy();

    const removePerDiem = within(ticket).getByRole("button", { name: "Remove Per diem 2" });
    expect(removePerDiem.previousElementSibling?.textContent).toBe("1 technicians × $250.00");
    fireEvent.click(removePerDiem);
    expect(within(ticket).queryByRole("rowheader", { name: "Per diem 2" })).toBeNull();
    expect(within(ticket).getByRole("cell", { name: "$5,300.00" })).toBeTruthy();
    fireEvent.click(within(ticket).getByRole("button", { name: "Remove Per diem" }));
    expect(within(ticket).queryByRole("rowheader", { name: "Per diem" })).toBeNull();
    expect(within(ticket).getByRole("button", { name: "Add per diem" })).toBeTruthy();
    expect(within(ticket).getByRole("cell", { name: "$5,160.00" })).toBeTruthy();

    fireEvent.click(within(ticket).getByRole("button", { name: "Resubmit sample" }));
    expect(within(ticket).getByText("Removed Mileage.")).toBeTruthy();
    expect(within(ticket).getByText("Removed Per diem.")).toBeTruthy();
  });
  it("opens a notification above its tree and closes that layer with Close or Mark read", async () => {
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

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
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
  it("searches Work Hub without filtering away conversations and preserves favorites", async () => {
    mountSelected();
    await screen.findByText("Original message");
    fireEvent.click(screen.getByRole("button", { name: "Home" }));
    await screen.findByText("Dispatch");
    fireEvent.click(screen.getByRole("button", { name: "Show Work Hub search" }));
    fireEvent.change(screen.getByLabelText("Search Work Hub"), { target: { value: "Operations" } });
    expect(screen.getByText("Dispatch")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Submit search" })).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Favorite Operations"));
    expect(mocks.save).toHaveBeenCalledWith({ favorites: ["c1"] });
  });
  it("shares direct chat favorites with Calls and shows the latest activity date", async () => {
    const lastMessageAt = "2026-11-20T14:03:00.000Z";
    const previousRequest = mocks.request.getMockImplementation()!;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    await mocks.request.withImplementation(async (path: string, init?: RequestInit) => {
      if (path === "/channels?limit=100") return [
        { id: "direct", name: "Alex", contextKind: "chat", directContactUserId: 8, lastMessageAt, unreadCount: 1 },
        { id: "group", name: "Dispatch channel", contextKind: "organization", lastMessageAt },
      ];
      if (path === "/calls/settings") return { available: true, speedDial: init?.method === "PUT" ? [] : [8] };
      return previousRequest(path, init);
    }, async () => {
      render(<QueryClientProvider client={client}><CollaborationWorkspace chat /></QueryClientProvider>);
      const directStar = await screen.findByRole("button", { name: "Unfavorite Alex" });
      expect(directStar.getAttribute("aria-pressed")).toBe("true");
      expect(directStar.parentElement?.querySelector("time")?.dateTime).toBe(lastMessageAt);
      expect(screen.getByRole("button", { name: "Favorite Dispatch channel" }).getAttribute("aria-pressed")).toBe("false");
      fireEvent.click(directStar);
      await screen.findByRole("button", { name: "Favorite Alex" });
      expect(mocks.request).toHaveBeenCalledWith("/calls/settings", expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({ speedDialContact: { id: 8, saved: false } }),
      }));
      expect(client.getQueryData(["work-hub", "call-settings", 7])).toMatchObject({ speedDial: [] });
      expect(mocks.save).not.toHaveBeenCalled();
    });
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
    fireEvent.click(screen.getByRole("button", { name: "Show Work Hub search" }));
    expect(screen.getByLabelText("Search Work Hub").closest("form")?.className).toContain("hub-home-search");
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

  it("creates and opens a Group in the embedded employee card without a page heading", async () => {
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

    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CollaborationWorkspace groupsEmbedded /></QueryClientProvider>);
    expect(screen.getByRole("heading", { name: "Manage Groups" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Groups" })).toBeNull();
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
    expect(manager.classList.contains("hub-branded-card")).toBe(true);
    fireEvent.click(await screen.findByRole("button", { name: "Edit Gate Crew" }));

    expect(await screen.findByRole("heading", { name: "Edit Gate Crew" })).toBeTruthy();
    expect(screen.getByLabelText("Group name").className).toContain("hub-branded-field");
    expect((await screen.findByLabelText("Role for Bill Crew")).className).toContain("hub-branded-field");
    expect(screen.getByRole("button", { name: "Remove Bill Crew" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Archive group" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Delete group" })).toBeTruthy();
  });});

describe("Work Hub home chrome", () => {
  it("hosts the original Communications workspace before Tasks with search in its menu", async () => {
    window.history.replaceState(null, "", "/work-hub");
    mocks.request.mockImplementation(async (path: string) => path.startsWith("/home") ? { announcements: [], tasks: [], shifts: [], meetings: [] } : []);
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ActivityWorkspace /></QueryClientProvider>);
    expect(screen.getByRole("heading", { name: "Workhub Dashboard" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Today" })).toBeNull();
    const communications = screen.getByRole("region", { name: "Communications" });
    const extras = screen.getByRole("region", { name: "Tasks" });
    expect(communications.compareDocumentPosition(extras) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Work Hub snapshot" })).toBeNull();
    expect(within(communications).getByRole("region", { name: "Conversation chooser" })).toBeTruthy();
    expect(within(communications).queryByRole("searchbox", { name: "Search Work Hub" })).toBeNull();
    expect(within(communications).getByRole("button", { name: "Show Work Hub search" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Latest activity" })).toBeNull();
    expect(screen.queryByRole("search", { name: "Search activity" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Needs Attention/ })).toBeNull();
  });
});

describe("Work Hub activity attention surface", () => {
  it("refreshes attention data when the Work Hub event stream changes", async () => {
    window.history.replaceState(null, "", "/work-hub");
    class FakeEventSource {
      static current: FakeEventSource | null = null;
      private listeners = new Map<string, EventListener>();
      constructor() { FakeEventSource.current = this; }
      addEventListener(type: string, listener: EventListener) { this.listeners.set(type, listener); }
      emit(type: string) { this.listeners.get(type)?.(new MessageEvent(type)); }
      close() {}
    }
    vi.stubGlobal("EventSource", FakeEventSource);
    let channelReads = 0;
    mocks.request.mockImplementation(async (path: string) => { if (path === "/repository/progress") return { certifications: [] }; if (path === "/repository/safety-summary") return { score: 0, maximum: 110, bonus: 0, incomplete: true }; if (path.startsWith("/channels?")) { channelReads += 1; return []; } return []; });
    const view = render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ActivityWorkspace /></QueryClientProvider>);
    await waitFor(() => expect(channelReads).toBeGreaterThan(0));
    const initialReads = channelReads;
    FakeEventSource.current?.emit("message");
    await waitFor(() => expect(channelReads).toBeGreaterThan(initialReads));
    view.unmount();
    vi.unstubAllGlobals();
  });
});
