import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const { reads, network, push } = vi.hoisted(() => ({
  reads: new Map<string, boolean>(),
  network: vi.fn(),
  push: vi.fn(),
}));
const shiftId = "11111111-1111-4111-8111-111111111111";
const offerId = "22222222-2222-4222-8222-222222222222";
const operationId = "33333333-3333-4333-8333-333333333333";
const fingerprint = "a".repeat(64);

vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { id: 1, vendorId: 2 }, activeMembershipId: 3 }) }));
vi.mock("@/hooks/useColors", () => ({ useColors: () => ({ primary: "#00bcd4" }) }));
vi.mock("@/components/gate/GateChrome", () => ({ useGateCopy: () => (en: string) => en }));
vi.mock("@expo/vector-icons", () => ({ Feather: () => null }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
vi.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  randomUUID: () => operationId,
  digestStringAsync: async () => fingerprint,
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/api", () => ({ apiFetch: network }));
vi.mock("@/components/GateWebPage", () => ({ default: ({ path }: { path: string }) => <div>{path}</div> }));
vi.mock("@/components/DismissibleModal", () => ({ default: ({ children }: { children: React.ReactNode }) => <div role="dialog">{children}</div> }));
vi.mock("@/components/ModalDraft", () => ({ ModalPressable: ({ children, accessibilityLabel, accessibilityState, onPress, disabled }: any) =>
  <button aria-label={accessibilityLabel} aria-expanded={accessibilityState?.expanded} aria-pressed={accessibilityState?.selected} onClick={onPress} disabled={disabled}>{children}</button> }));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useQuery: ({ queryKey, enabled }: { queryKey: string[]; enabled: boolean }) => {
    reads.set(queryKey[1], enabled);
    if (!enabled) return { isSuccess: false };
    if (queryKey[1] === "workforce-roster") return {
      isSuccess: true,
      data: { canManageOffers: true, employees: [
        { userId: 5, name: "Alex Field", onShift: true, onCall: "active", assignment: "North gate shift", profileHref: "/field-employees/5", canMessage: true },
        { userId: 6, name: "Sam Field", onShift: null, onCall: "unknown" },
        { userId: 7, name: "Jaime Field", onShift: false, onCall: "inactive" },
      ] },
    };
    if (queryKey[1] === "workforce-gaps") return {
      isSuccess: true,
      data: [{ id: "gap-1", shiftId: "shift-1", shiftTitle: "North gate shift", assignedCount: 1, requiredCount: 2 }],
    };
    if (queryKey[1] === "workforce-incoming") return {
      isSuccess: true,
      data: { offers: [{ id: offerId, status: "pending", shiftId, shiftVersion: 2,
        shiftTitle: "Evening shift", startsAt: "2026-11-30T18:00:00Z", endsAt: "2026-12-01T02:00:00Z" }] },
    };
    return { isPending: true };
  },
}));

import HomeWorkforce from "./HomeWorkforce";

it("shows the full Workforce card and incoming shift offers on Admin", async () => {
  render(<HomeWorkforce admin />);
  expect(screen.getByRole("heading", { name: "Workforce" })).toBeTruthy();
  expect(reads.get("workforce-incoming")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "My Shift Offers" }));
  expect(screen.getByText("Evening shift")).toBeTruthy();
  await vi.waitFor(() => expect(screen.getByRole("button", { name: "Accept" })).toHaveProperty("disabled", false));
  expect(screen.getByRole("button", { name: "Decline" })).toHaveProperty("disabled", false);
  network.mockResolvedValueOnce({ receipt: null }).mockResolvedValueOnce({
    operationId, actorUserId: 1, shiftId, offerId, workerUserId: 1, status: "accepted", previousVersion: 2,
    resultingVersion: 3, assignmentRecorded: true, commandFingerprint: fingerprint, recordedAt: "2026-12-01T00:00:00Z",
  });
  fireEvent.click(screen.getByRole("button", { name: "Accept" }));
  expect(await screen.findByText("Offer accepted. Assignment saved.")).toBeTruthy();
  const base = `/api/work-hub/shifts/${shiftId}/offers`;
  expect(network).toHaveBeenNthCalledWith(1, `${base}/operations/${operationId}`, expect.any(Object));
  expect(network).toHaveBeenNthCalledWith(2, `${base}/${offerId}/respond`, expect.objectContaining({
    method: "POST", body: JSON.stringify({ operationId, expectedVersion: 2, decision: "accepted" }),
  }));
});

afterEach(() => {
  cleanup();
  reads.clear();
  network.mockReset();
  push.mockReset();
});

it("expands Shifts rows into lists without collapsing the card", () => {
  render(<HomeWorkforce />);
  expect(screen.queryByRole("button", { name: "Shifts" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Coverage Gaps" }));
  expect(screen.getByText("North gate shift")).toBeTruthy();
  expect(reads.get("workforce-candidates")).toBe(false);
  expect(reads.get("workforce-offers")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "North gate shift" }));
  expect(reads.get("workforce-candidates")).toBe(true);
  expect(reads.get("workforce-offers")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Coverage Gaps" }));
  expect(screen.queryByText("1 / 2 assigned")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "On Shift Now" }));
  expect(screen.getByText("Alex Field")).toBeTruthy();
});

it("keeps unknown status separate and opens the selected employee's work profile", () => {
  render(<HomeWorkforce />);
  expect(screen.getByText("1 on call · 1 unavailable")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "On Shift Now" }));
  fireEvent.click(screen.getByRole("button", { name: "Unknown · 1" }));
  expect(screen.queryByText("Alex Field")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Sam Field" }));
  expect(screen.getByText("Employee work profile")).toBeTruthy();
  expect(screen.getByText("Shift · Unknown")).toBeTruthy();
  expect(screen.getByText("On Call · Unknown")).toBeTruthy();
});

it("renders the pending shell without starting a roster or coverage request", () => {
  render(<HomeWorkforce enabled={false} />);
  expect(screen.getByText("Shifts")).toBeTruthy();
  expect(reads.get("workforce-roster")).toBe(false);
  expect(reads.get("workforce-gaps")).toBe(false);
});

it("opens the full employee profile on demand", async () => {
  render(<HomeWorkforce />);
  fireEvent.click(screen.getByRole("button", { name: "On Shift Now" }));
  fireEvent.click(screen.getByRole("button", { name: "Alex Field" }));
  fireEvent.click(screen.getByRole("button", { name: "Open employee profile" }));
  expect(await screen.findByText("/field-employees/5")).toBeTruthy();
});

it("opens one chat with the selected employee and carries the authenticated account scope", async () => {
  network.mockResolvedValueOnce({ channel: { id: "chat-1" } });
  render(<HomeWorkforce />);
  fireEvent.click(screen.getByRole("button", { name: "On Shift Now" }));
  fireEvent.click(screen.getByRole("button", { name: "Alex Field" }));
  const message = screen.getByRole("button", { name: "Message employee" });
  fireEvent.click(message);
  fireEvent.click(message);
  expect(network).toHaveBeenCalledExactlyOnceWith("/api/work-hub/chats", {
    method: "POST",
    headers: { "X-VNDRLY-Actor-User": "1", "X-VNDRLY-Vendor": "2", "X-VNDRLY-Membership": "3" },
    body: JSON.stringify({ recipientUserId: 5 }),
  });
  await vi.waitFor(() => expect(push).toHaveBeenCalledExactlyOnceWith({
    pathname: "/work-hub/[module]", params: { module: "chat", channel: "chat-1" },
  }));
});
