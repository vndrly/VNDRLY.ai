import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import GateActivityStations from "./GateActivityStations";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/change-over-api", () => ({ changeOverRequest: request }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "test-operation" }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ i18n: { language: "en" } }) }));
vi.mock("@/components/ModalDraft", () => ({
  ModalPressable: ({ children, disabled, onPress }: { children: React.ReactNode; disabled?: boolean; onPress: () => void }) =>
    <button disabled={disabled} onClick={onPress}>{children}</button>,
}));
vi.mock("@/components/TogglePillButton", () => ({
  default: ({ children, disabled, onPress }: { children: React.ReactNode; disabled?: boolean; onPress: () => void }) =>
    <button disabled={disabled} onClick={onPress}>{children}</button>,
}));
afterEach(cleanup);

it("allows an administrator to override the receiving gate and close the current watch", async () => {
  request.mockImplementation(async (path: string) => path.endsWith("closure-options")
    ? { watch: { id: "watch", operatorName: "Synthetic operator" }, defaultGateId: "outer", gates: [{ id: "outer", name: "Outer Circle" }, { id: "west", name: "West Gate" }] }
    : { stationId: "inner", active: false, version: 2, endedWatchId: "watch", receivingGate: { id: "west", name: "West Gate" } });
  render(<QueryClientProvider client={new QueryClient()}>
    <GateActivityStations gates={[{ id: "inner", name: "Inner Circle", siteId: 1, active: true, version: 1 }]}
      sites={[{ id: 1, name: "Synthetic site", supervisor: true }]} admin scope="test" />
  </QueryClientProvider>);
  fireEvent.click(screen.getByRole("button", { name: "Close gate" }));
  fireEvent.click(await screen.findByText("Receiving gate (optional) · Outer Circle"));
  fireEvent.click(screen.getByText("West Gate"));
  fireEvent.click(screen.getByRole("button", { name: "Close gate and end watch" }));
  await waitFor(() => expect(screen.getByText("Gate closed. Coverage goes to West Gate.")).toBeTruthy());
  expect(request).toHaveBeenCalledWith("/inner/activity/status", {
    active: false, expectedVersion: 1, operationId: "test-operation", receivingGateId: "west", expectedReceivingGateId: "west", expectedWatchId: "watch",
  });
});
