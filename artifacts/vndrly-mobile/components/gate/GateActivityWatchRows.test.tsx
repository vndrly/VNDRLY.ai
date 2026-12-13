import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GateActivityWatchRows } from "./GateDashboardWatchCard";

vi.mock("expo-crypto", () => ({
  randomUUID: () => "00000000-0000-4000-8000-000000000001",
}));
const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/change-over-api", () => ({ changeOverRequest: request }));
vi.mock("@/lib/api", () => ({ apiFetch: vi.fn(async () => []) }));
vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({
    user: { id: 1, vendorId: 4, activeMembershipId: 2 },
    activeMembershipId: 2,
  }),
}));
vi.mock("@/hooks/useColors", () => ({
  useColors: () => ({ primary: "#00a6b2" }),
}));
vi.mock("@/hooks/use-gate-staffing-alerts", () => ({
  useGateStaffingAlerts: () => ({
    loaded: true,
    alerts: [],
    notificationsPaused: true,
  }),
}));
vi.mock("./GateDashboardAssumeWatchFlow", () => ({ default: () => null }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));
vi.mock("@/lib/credential-documents", () => ({openCredentialDocument:vi.fn()}));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
afterEach(() => {
  cleanup();
  request.mockReset();
});

function mountRows(malformedNotes = false) {
  request.mockImplementation(async (path: string, body?: unknown) => {
    if (path === "/watches")
      return {
        watches: [
          {
            userId: 9,
            name: "Current watcher",
            stationId: "gate",
            siteName: "North site",
            gateName: "Main gate",
            startedAt: "2026-12-12T08:00:00Z",
            watchId: "watch-9",
            canManage: true,
          },
        ],
      };
    if (path.startsWith("/coverage-map"))
      return {
        staff: [
          {
            userId: 10,
            name: "Available operator",
            assignment: "North site",
            onCall: true,
            fresh: false,
            location: null,
            phone: "555-0100",
          },
        ],
        duties: [],
      };
    if (path === "/watch-timeline") return { sites: [] };
    if (path.endsWith("/notes/recent"))
      return malformedNotes ? { rows: [] } : {
        notes: [
          {
            id: "note-1",
            authorName: "Prior watcher",
            createdAt: "2026-12-12T08:00:00Z",
            text: "Prior watch note",
            photoPaths: [],
            watchId: "watch-8",
          },
        ],
      };
    if (path.endsWith("/watch/standers"))
      return {
        operators: [
          {
            userId: 10,
            membershipId: 22,
            name: "Available operator",
            companyName: "Company",
          },
        ],
      };
    if (path.endsWith("/watch/admin") && body)
      return { action: "assign", workerName: "Available operator" };
    throw Error(`Unexpected fixture request: ${path}`);
  });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <GateActivityWatchRows stationId="gate" />
    </QueryClientProvider>,
  );
}

it("loads actual watch and on-call people, opens saved notes, and assigns through the existing command", async () => {
  mountRows();
  fireEvent.click(screen.getByRole("button", { name: "On watch" }));
  expect((await screen.findAllByText("Current watcher"))[0]).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "On Call" }));
  expect(await screen.findByText("555-0100")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Read shift notes" }));
  expect(await screen.findByText("Prior watcher")).toBeTruthy();
  const controls = screen.getByLabelText(
    "Manage Current watcher's watch at North site",
  );
  fireEvent.click(within(controls).getByRole("button", { name: "Assign" }));
  fireEvent.click(
    await screen.findByRole("button", { name: "Assign to Available operator" }),
  );
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(
      "/gate/watch/admin",
      expect.objectContaining({
        expectedShiftId: "watch-9",
        targetMembershipId: 22,
        action: "assign",
        operationId: expect.any(String),
      }),
    ),
  );
});

it("does not resend an uncertain assignment when the operation receipt is missing", async () => {
  mountRows();
  const base = request.getMockImplementation()!;
  request.mockImplementation(async (path: string, body?: unknown) => {
    if (path.endsWith("/watch/admin")) throw Error("Lost response");
    if (path.includes("/watch/admin-operations/")) return {};
    return base(path, body);
  });
  fireEvent.click(screen.getByRole("button", { name: "On watch" }));
  await screen.findAllByText("Current watcher");
  const controls = screen.getByLabelText(
    "Manage Current watcher's watch at North site",
  );
  fireEvent.click(within(controls).getByRole("button", { name: "Assign" }));
  fireEvent.click(
    await screen.findByRole("button", { name: "Assign to Available operator" }),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Check assignment" }),
  );
  await screen.findByText("The assignment result is still unknown.");
  expect(
    request.mock.calls.filter(([path]) => path.endsWith("/watch/admin")),
  ).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Check assignment" })).toBeTruthy();
});
it("keeps activity controls mounted when the note response is incomplete", async () => {
  mountRows(true);
  fireEvent.click(screen.getByRole("button", {name:"Read shift notes"}));
  expect(await screen.findByText("Shift notes could not be loaded. Try again.")).toBeTruthy();
  expect(screen.getByRole("button", {name:"On watch"})).toBeTruthy();
});

it("keeps On watch first and collapsed, followed by shift notes and On Call, with a plain watch name", async () => {
  mountRows();
  await screen.findAllByText("Current watcher");
  const labels=screen.getAllByRole("button").map(button=>button.getAttribute("aria-label"));
  expect(labels.indexOf("On watch")).toBeLessThan(labels.indexOf("Read shift notes"));
  expect(labels.indexOf("Read shift notes")).toBeLessThan(labels.indexOf("On Call"));
  expect(screen.queryByRole("button",{name:"Current watcher"})).toBeNull();
  expect(screen.queryByLabelText("Manage Current watcher's watch at North site")).toBeNull();
});
