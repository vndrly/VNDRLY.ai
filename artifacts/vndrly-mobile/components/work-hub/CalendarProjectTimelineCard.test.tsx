import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import CalendarProjectTimelineCard from "./CalendarProjectTimelineCard";

const { apiFetch, operationId } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  operationId: "12345678-1234-4234-8234-123456789abc",
}));
vi.mock("@/lib/api", () => ({ apiFetch }));
vi.mock("@/lib/auth", () => ({ captureAuthScope: () => ({ generation: 1 }) }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({
  user: { id: 11, role: "vendor", vendorId: 5, vendorRole: "office" }, activeMembershipId: 7,
}) }));
vi.mock("@/hooks/useColors", () => ({ useColors: () => ({ primary: "#08b5d5" }) }));
vi.mock("@expo/vector-icons", () => ({ Feather: () => null }));
vi.mock("@react-native-community/datetimepicker", () => ({ default: () => null }));
vi.mock("expo-crypto", () => ({ randomUUID: () => operationId }));
vi.mock("@/components/DismissibleModal", () => ({
  default: ({ children, onRequestClose }: { children: React.ReactNode; onRequestClose: () => void }) =>
    <div role="dialog">{children}<button onClick={onRequestClose}>Close</button></div>,
}));

afterEach(() => { cleanup(); apiFetch.mockReset(); });

it("loads Calendar from the API and opens milestone details and creation in React Native", async () => {
  const start = new Date().toISOString();
  const end = new Date(Date.now() + 86_400_000).toISOString();
  const milestone = {
    id: "synthetic-milestone", title: "Review plans", startsAt: start, endsAt: end, calendarType: "project",
    projectName: "Sample project", milestoneStatus: "in_progress", percentComplete: 35, instructions: "Approve plans",
  };
  apiFetch.mockImplementation(async (_path, init?: RequestInit) =>
    init?.method === "POST" ? {} : { shifts: [{ item: milestone }] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onCreated = vi.fn();
  render(<QueryClientProvider client={client}>
    <CalendarProjectTimelineCard width={480} onHeight={vi.fn()} onCreated={onCreated}
      context={{ start, end, filters: { search: "", site: "all", kind: "all", status: "all" } }} />
  </QueryClientProvider>);
  fireEvent.click(await screen.findByRole("button", { name: "Preview Review plans" }));
  expect(screen.getByRole("dialog").textContent).toContain("Approve plans");
  expect(screen.getByRole("dialog").textContent).toContain("35%");
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(apiFetch).toHaveBeenCalledWith(`/api/work-hub/calendar?start=${start}&end=${end}`, expect.anything(), { generation: 1 });

  fireEvent.click(screen.getByRole("button", { name: "Create Project" }));
  for (const [label, value] of [
    ["Title", "Approve plans"], ["Project name", "Sample project"], ["Starts", "2099-02-02 08:00"], ["Ends", "2099-02-02 17:00"],
  ]) {
    fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
  }
  fireEvent.click(screen.getByRole("button", { name: "Create project milestone" }));
  await waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
  const write = apiFetch.mock.calls.find(([path]) => path === "/api/work-hub/shifts");
  expect(write?.[2]).toEqual({ generation: 1 });
  expect(JSON.parse(String(write?.[1].body))).toMatchObject({
    operationId, owner: { type: "vendor", id: 5 }, context: { kind: "organization", id: 5 },
    expectedVersion: null, payloadVersion: 1,
    payload: {
      title: "Approve plans", projectName: "Sample project", calendarType: "project", open: false,
      startsAt: new Date("2099-02-02T08:00").toISOString(), endsAt: new Date("2099-02-02T17:00").toISOString(),
    },
  });
  client.clear();
});
