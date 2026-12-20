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
  HTMLElement.prototype.scrollIntoView = vi.fn();
  render(<QueryClientProvider client={new QueryClient()}><Assets /></QueryClientProvider>);
  fireEvent.keyDown(await screen.findByRole("combobox", {name:"Tracked equipment"}), {key:"ArrowDown"});
  const option=await screen.findByRole("option", {name:"Radio kit"});
  fireEvent.click(option);
  const record = document.querySelector("details.equipment-record") as HTMLDetailsElement;
  record.open = true;
  fireEvent(record, new Event("toggle"));
  expect(await screen.findByText(/User Seven/)).toBeTruthy();
  expect(screen.getByText(/Booth rack/)).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Equipment" })).toBeNull();
  expect(screen.getByRole("heading", { name: "Equipment map" })).toBeTruthy();
  expect(screen.queryByText("Custody administration", { exact: true })).toBeNull();
});
