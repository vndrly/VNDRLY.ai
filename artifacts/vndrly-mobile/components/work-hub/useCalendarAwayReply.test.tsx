import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useCalendarAwayReply } from "./useCalendarAwayReply";

const mocks = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("@/lib/api", () => ({ apiFetch: mocks.request }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "fc7e6a13-435b-45b4-a397-91f88fa58103" }));
vi.mock("expo-secure-store", () => ({}));

afterEach(() => { window.sessionStorage.clear(); mocks.request.mockReset(); });

it("requires approval and checks the saved receipt before retrying", async () => {
  const channel = "1bf238c1-370f-4320-9b4b-2fd400aeeaad";
  const owner = { type: "vendor", id: 5 } as const;
  let receipt: Record<string, unknown> | null = null;
  const writes: unknown[] = [];
  mocks.request.mockImplementation(async (path: string, init: RequestInit) => {
    if (path.endsWith("/channels")) return { channels: [{ id: channel, name: "Team" }], truncated: false, source: "joined_writable_channels" };
    if (path.includes("/operations/")) return { receipt };
    if (!init.method) return { rule: receipt?.rule ?? null, version: receipt ? 1 : 0, providerDeliveryVerified: false };
    const command = JSON.parse(String(init.body));
    writes.push(command);
    receipt = { operationId: command.operationId, fingerprint: "a".repeat(64), status: "configured", savedAt: command.startsAt, providerDeliveryVerified: false,
      rule: { id: "6a63d0bd-8fa8-42bd-bb9f-abf9a9a1daba", version: 1, userId: 11, owner, status: "active",
        startsAt: command.startsAt, endsAt: command.endsAt, replyText: command.replyText, channelIds: command.channelIds,
        configuredAt: command.startsAt, updatedAt: command.startsAt } };
    throw Error("Connection interrupted after save");
  });
  const { result } = renderHook(() => useCalendarAwayReply(11, 7, owner, false));
  await waitFor(() => expect(result.current.channels).toHaveLength(1));
  act(() => { result.current.setText("I’m out of the office today."); result.current.toggle(channel); });
  act(() => result.current.save());
  expect(writes).toHaveLength(0);
  act(() => result.current.setApproved(true));
  act(() => result.current.save());
  await waitFor(() => expect(result.current.notice).toMatch(/result is unverified/));
  expect(writes).toHaveLength(1);
  expect(result.current.pending).toEqual(writes[0]);
  act(() => result.current.retry());
  await waitFor(() => expect(result.current.notice).toBe("The exact request was saved. Replies depend on current conversation access; delivery is not verified."));
  expect(writes).toHaveLength(1);
  expect(result.current.pending).toBeUndefined();
});
