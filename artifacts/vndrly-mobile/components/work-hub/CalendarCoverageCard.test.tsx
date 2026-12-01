import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import CalendarCoverageCard from "./CalendarCoverageCard";

const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/api", () => ({ apiFetch: mocks.request }));
vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { id: 11, role: "vendor", vendorId: 5 }, activeMembershipId: 7 }) }));
vi.mock("@/hooks/use-brand", () => ({ useBrand: () => ({}) }));
vi.mock("@/hooks/useColors", () => ({ useColors: () => ({ primary: "#08b5d5" }) }));
vi.mock("@expo/vector-icons", () => ({ Feather: () => null }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "12345678-1234-4234-8234-123456789abc" }));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
vi.mock("@/components/AuthedImage", () => ({ default: () => null }));
vi.mock("@/components/DismissibleModal", () => ({ default: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/components/GateSelectField", () => ({
  default: ({ label, value, options, onChange, disabled }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (value: string) => void; disabled: boolean }) =>
    <select aria-label={label} value={value} disabled={disabled} onChange={event => onChange(event.target.value)}>
      {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>,
}));
vi.mock("@/components/TogglePillButton", () => ({
  default: ({ children, disabled, onPress }: { children: React.ReactNode; disabled?: boolean; onPress: () => void }) =>
    <button type="button" disabled={disabled} onClick={onPress}>{children}</button>,
}));

const shift = { id: "shift-1", version: 4, title: "Day", pattern: "Main Gate Day", date: "2099-10-25", weekday: 0,
  starts: "06:00", ends: "18:00", startsAt: "2099-10-25T11:00:00Z", endsAt: "2099-10-25T23:00:00Z",
  timezone: "America/Chicago", required: 1, assignees: [] };

afterEach(() => { cleanup(); mocks.request.mockReset(); });

it("renders coverage counts, opens the native assignment form, and preserves the operation ID on retry", async () => {
  const writes: object[] = [];
  mocks.request.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path.includes("/coverage-resolution")) {
      writes.push(JSON.parse(String(init?.body)));
      if (writes.length === 1) throw new Error("Save not confirmed.");
      return {};
    }
    if (path.includes("/coverage-facts")) return { workers: [], unavailable: [], requests: [], urgentShiftIds: [], readOnly: false };
    if (path.includes("/coverage-candidates")) return { people: [{ id: 12, name: "Test Gatekeeper", pickupExtraShifts: false }] };
    if (path.includes("/schedule")) return { shifts: [shift], people: [], busy: [], readOnly: false };
    return { sites: [{ id: 9, name: "Test Site" }] };
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><CalendarCoverageCard width={420} compact onHeight={() => {}} /></QueryClientProvider>);
  expect(screen.getByRole("heading", { name: "Coverage Gaps" })).toBeTruthy();
  expect(screen.queryByText(/Loading coverage/)).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "New / Unassigned Recurring Shifts 1 total" }));
  fireEvent.click(screen.getByRole("button", { name: "Main Gate Day" }));
  expect(screen.getByRole("dialog", { name: "(Re)Assign Coverage" })).toBeTruthy();
  await screen.findByRole("option", { name: "Test Gatekeeper" });
  fireEvent.change(screen.getByRole("combobox", { name: "Coverage replacement gatekeeper" }), { target: { value: "12" } });
  const dialog = screen.getByRole("dialog");
  fireEvent.click(Array.from(dialog.querySelectorAll("button")).find(button => button.textContent === "(Re)Assign")!);
  fireEvent.click(await screen.findByRole("button", { name: "Retry (Re)Assign" }));
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[1]).toEqual(writes[0]);
  expect(writes[0]).toMatchObject({ owner: { type: "vendor", id: 5 }, payload: { shiftId: "shift-1", expectedVersion: 4, replacementUserId: 12, kind: "temporary" } });
  await screen.findByText("Assigned — awaiting gatekeeper acknowledgment.");
  client.clear();
});
