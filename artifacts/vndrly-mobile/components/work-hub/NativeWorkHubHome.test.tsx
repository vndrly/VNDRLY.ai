import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { apiFetch } from "@/lib/api";
import NativeWorkHubToday from "./NativeWorkHubToday";
import NativeWorkHubCommunications from "./NativeWorkHubCommunications";

vi.mock("@/hooks/useColors", () => ({ useColors: () => ({ primary: "#00bcd4" }) }));
vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({
    user: { id: 1, role: "vendor", vendorId: 3 },
    activeMembershipId: 2,
    activeMembership: { role: "member" },
  }),
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ i18n: { language: "en" } }) }));
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
vi.mock("react-native-svg", () => ({ default: () => null, Circle: () => null, Path: () => null, Rect: () => null }));
vi.mock("@/components/ModalDraft", () => ({
  ModalPressable: ({ children, accessibilityLabel, onPress }: React.PropsWithChildren<{ accessibilityLabel: string; onPress?: () => void }>) =>
    <button aria-label={accessibilityLabel} onClick={onPress}>{children}</button>,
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
    "/api/work-hub/channels": [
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
