import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { it, expect, vi } from "vitest";
import { Assets } from "./assets";
import { equipmentFixture } from "../equipment/fixture.test-data";

vi.mock("@/hooks/use-auth", () => ({ useAuth: () => ({ user: { userId: 7, vendorId: 1, role: "vendor" } }) }));
vi.mock("../equipment/client", () => ({
  equipmentPhoto: (path: string) => path,
  equipmentRequest: async () => ({ equipment: [{ ...equipmentFixture, name: "Radio kit", currentHolderDisplayName: "User Seven", location: { latitude: 31, longitude: -102, observedAt: "2026-12-01T00:00:00Z", source: "manual", freshness: "fresh", label: "Booth rack" } }], capabilities: { canManage: true } }),
}));

it("shows custody and location in Equipment without a duplicate administration card", async () => {
  render(<QueryClientProvider client={new QueryClient()}><Assets /></QueryClientProvider>);
  expect(await screen.findByText("Radio kit")).toBeTruthy();
  const record = screen.getByText("Radio kit").closest("details")!;
  record.open = true;
  fireEvent(record, new Event("toggle"));
  expect(await screen.findByText(/User Seven/)).toBeTruthy();
  expect(screen.getByText(/Booth rack/)).toBeTruthy();
  expect(screen.getAllByRole("heading", { name: "Equipment" })).toHaveLength(1);
  expect(screen.queryByText("Custody administration", { exact: true })).toBeNull();
});
